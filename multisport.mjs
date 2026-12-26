import {createRequire} from 'node:module';
import {URL} from 'node:url';

const require=createRequire(import.meta.url);
const {parse}=require('./vendor/parse5');
const cache=new Map();
const pending=new Map();
const CACHE_TTL=6*60*60*1000;
const USER_AGENT='Sportatlas public sports data collector/1.0';

const sportInfo={
 orienteering:{calendarUrl:'https://oris.ceskyorientak.cz/',label:'Orientační sporty'},
 triathlon:{calendarUrl:'https://cts.triatlon.cz/Race/List',label:'Triatlon'},
 athletics:{calendarUrl:'https://online.atletika.cz/kalendar/',label:'Atletika'},
 biathlon:{calendarUrl:'https://www.biatlon.cz/wp-content/uploads/2026/06/2026-27-Terminovka-CSB-IBU.pdf',resultsUrl:'https://evidence.biatlon.cz/',resultsPage:'https://www.biatlon.cz/domaci/vysledky/biatlon/',label:'Biatlon'}
};

const todayISO=()=>new Date().toISOString().slice(0,10);
const normalizeDate=value=>{
 const v=String(value||'').trim();
 if(/^\d{4}-\d{2}-\d{2}/.test(v))return v.slice(0,10);
 const m=v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
 if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
 return v;
};
const attr=(node,name)=>node?.attrs?.find(a=>a.name===name)?.value||'';
const text=node=>node?.nodeName==='#text'?node.value||'':(node?.childNodes||[]).map(text).join(' ');
const find=(node,p,out=[])=>{if(!node)return out;if(p(node))out.push(node);for(const n of node.childNodes||[])find(n,p,out);return out};

async function fetchText(url,{method='GET',body=null,headers={}}={}){
 const response=await fetch(url,{
  method,body,headers:{
   'User-Agent':USER_AGENT,
   'Accept':'application/json,text/html,application/xml,text/xml;q=0.9,*/*;q=0.8',
   'Accept-Language':'cs-CZ,cs;q=0.9',
   ...headers
  },
  signal:AbortSignal.timeout(20000)
 });
 if(!response.ok)throw Error('Zdroj vrátil HTTP '+response.status);
 return {text:await response.text(),url:response.url};
}

async function orienteeringEvents(){
 const from=todayISO();
 const to=new Date(Date.now()+370*86400000).toISOString().slice(0,10);
 const url=new URL('https://oris.ceskyorientak.cz/API/');
 url.searchParams.set('format','json');
 url.searchParams.set('method','getEventList');
 url.searchParams.set('datefrom',from);
 url.searchParams.set('dateto',to);
 url.searchParams.set('all','1');
 const {text:body}=await fetchText(url.href);
 const payload=JSON.parse(body);
 if(payload.Status&&payload.Status!=='OK')throw Error('ORIS: '+payload.Status);
 const events=Object.values(payload.Data||{}).map(event=>{
  const date=normalizeDate(event.Date);
  const lat=Number(event.GPSLat),lon=Number(event.GPSLon);
  const gps=Number.isFinite(lat)&&Number.isFinite(lon)&&lat!==0&&lon!==0;
  const organizer=event.Org1?.Name||event.Org1?.Abbr||event.Org2?.Name||'';
  const eventSport=event.Sport?.NameCZ||event.Sport?.Name||event.Discipline||'Orientační sporty';
  return {
   id:String(event.ID||''),
   name:String(event.Name||'Orientační závod'),
   date,
   place:String(event.Place||event.City||''),
   city:String(event.City||''),
   organizer:String(organizer),
   discipline:String(eventSport),
   lat:gps?lat:null,
   lon:gps?lon:null,
   url:'https://oris.ceskyorientak.cz/Zavod?id='+encodeURIComponent(event.ID||'')
  };
 }).filter(event=>event.id&&event.date>=from&&event.date<=to);
 events.sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,'cs'));
 return {
  sport:'orienteering',
  calendarUrl:sportInfo.orienteering.calendarUrl,
  source:'ORIS · Český svaz orientačních sportů',
  fetchedAt:new Date().toISOString(),
  events:events.slice(0,30)
 };
}

async function triathlonEvents(){
 const {text:body,url}=await fetchText('https://cts.triatlon.cz/Race/List');
 const doc=parse(body);
 const rows=find(doc,n=>n.tagName==='tr');
 const events=[];
 for(const row of rows){
  const cells=find(row,n=>n.tagName==='td');
  const links=find(row,n=>n.tagName==='a');
  const link=links.find(a=>/\/Race\/Info\/\d+/i.test(attr(a,'href')));
  if(!link||!cells.length)continue;
  const href=new URL(attr(link,'href'),url).href;
  const title=text(link).replace(/\s+/g,' ').trim()||text(cells[0]).replace(/\s+/g,' ').trim();
  const cellText=cells.map(cell=>text(cell).replace(/\s+/g,' ').trim());
  const date=normalizeDate(cellText.find(v=>/\d{1,2}[./]\d{1,2}[./]\d{4}|\d{4}-\d{2}-\d{2}/.test(v))||'');
  if(!title||!date)continue;
  events.push({id:href.split('/').pop(),name:title,date,place:cellText.slice(1).filter(Boolean).join(' · '),city:'',organizer:'',url:href});
 }
 events.sort((a,b)=>a.date.localeCompare(b.date));
 return {sport:'triathlon',calendarUrl:sportInfo.triathlon.calendarUrl,source:'CTS · Česká triatlonová asociace',fetchedAt:new Date().toISOString(),events:events.filter(e=>e.date>=todayISO()).slice(0,30)};
}

async function athleticsEvents(){
 const {text:body,url}=await fetchText('https://online.atletika.cz/kalendar/');
 const doc=parse(body);
 const anchors=find(doc,n=>n.tagName==='a');
 const events=[];
 for(const a of anchors){
  const href=attr(a,'href');
  if(!href||!/(\/akce\/|\/zavody\/|\/event\/|\/kalendar\/)/i.test(href))continue;
  const parent=a.parentNode;
  const content=text(parent).replace(/\s+/g,' ').trim();
  const date=normalizeDate(content.match(/\d{1,2}[./]\d{1,2}[./]\d{4}|\d{4}-\d{2}-\d{2}/)?.[0]||'');
  const name=text(a).replace(/\s+/g,' ').trim();
  if(!name||!date||date<todayISO())continue;
  events.push({name,date,place:'',organizer:'',url:new URL(href,url).href});
 }
 const unique=[...new Map(events.map(e=>[e.url,e])).values()].sort((a,b)=>a.date.localeCompare(b.date));
 return {sport:'athletics',calendarUrl:sportInfo.athletics.calendarUrl,source:'ČAS · Český atletický svaz',fetchedAt:new Date().toISOString(),events:unique.slice(0,30)};
}

const biathlonSchedule=[
 {id:'csb-2026-12-28-cerc-nmnm',name:'1. CERc',date:'2026-12-28',endDate:'2026-12-30',place:'Nové Město na Moravě'},
 {id:'csb-2027-01-01-cp-nmnm',name:'1. ČP NMNM · volně',date:'2027-01-01',endDate:'2027-01-03',place:'Nové Město na Moravě'},
 {id:'csb-2027-01-08-cp-jablonec',name:'1. ČP Jablonec',date:'2027-01-08',endDate:'2027-01-10',place:'Jablonec nad Nisou'},
 {id:'csb-2027-01-15-cp-harrachov',name:'2. ČP Harrachov · klasicky',date:'2027-01-15',endDate:'2027-01-17',place:'Harrachov'},
 {id:'csb-2027-02-05-cp-letohrad',name:'2. ČP Letohrad',date:'2027-02-05',endDate:'2027-02-07',place:'Letohrad'},
 {id:'csb-2027-02-12-mcr-letohrad',name:'MČR Letohrad · volně',date:'2027-02-12',endDate:'2027-02-14',place:'Letohrad'},
 {id:'csb-2027-02-19-cp-jablonec',name:'3. ČP Jablonec',date:'2027-02-19',endDate:'2027-02-21',place:'Jablonec nad Nisou'},
 {id:'csb-2027-03-05-cp-vrchlabi',name:'3. ČP Vrchlabí · klasicky',date:'2027-03-05',endDate:'2027-03-07',place:'Vrchlabí'},
 {id:'csb-2027-03-11-mcr-nmnm',name:'MČR NMNM · AMČR',date:'2027-03-11',endDate:'2027-03-14',place:'Nové Město na Moravě'}
];
function evidenceFileUrl(file){
 if(!file?.guid||!file?.fileName)return null;
 return 'https://evidence.biatlon.cz/download/'+encodeURIComponent(file.fileName)+'?guid='+encodeURIComponent(file.guid)+'&inline=1';
}
async function evidenceRaceRows(start,rows=100){
 const {text:body}=await fetchText('https://evidence.biatlon.cz/rest/race/list?start='+start+'&rows='+rows,{headers:{Accept:'application/json','x-lang':'cs'}});
 const response=JSON.parse(body);
 if(response.result!=='OK'||!Array.isArray(response.data))throw Error(response.message||'Evidence nevrátila seznam závodů.');
 return response.data;
}
async function biathlonEvents(){
 const fallback=()=>{
  const from=todayISO();
  const events=biathlonSchedule.filter(event=>(event.endDate||event.date)>=from).map(event=>({
   ...event,organizer:'Český svaz biatlonu',url:sportInfo.biathlon.resultsUrl,
   calendarUrl:sportInfo.biathlon.calendarUrl,resultsUrl:sportInfo.biathlon.resultsUrl
  }));
  return {
   sport:'biathlon',calendarUrl:sportInfo.biathlon.calendarUrl,
   resultsUrl:sportInfo.biathlon.resultsUrl,resultsPage:sportInfo.biathlon.resultsPage,
   source:'ČSB · oficiální termínovka (záložní režim)',season:'2026/27',
   fetchedAt:new Date().toISOString(),events
  };
 };
 try{
  const {text:countBody}=await fetchText('https://evidence.biatlon.cz/rest/race/count',{headers:{Accept:'application/json','x-lang':'cs'}});
  const countResponse=JSON.parse(countBody),total=Number(countResponse.data);
  if(countResponse.result!=='OK'||!Number.isFinite(total)||total<=0)throw Error('Evidence nevrátila počet závodů.');
  const pageSize=100,keep=Math.min(total,300),first=Math.max(0,total-keep);
  const starts=[];
  for(let start=first;start<total;start+=pageSize)starts.push(start);
  const pages=await Promise.all(starts.map(start=>evidenceRaceRows(start,pageSize)));
  const today=todayISO(),cutoff=new Date(Date.now()-365*86400000).toISOString().slice(0,10),futureLimit=new Date(Date.now()+370*86400000).toISOString().slice(0,10);
  const rows=[...new Map(pages.flat().map(row=>[row.id,row])).values()]
   .filter(row=>row&&!row.isCancel&&row.eventTitle&&row.eventLocation)
   .filter(row=>(row.eventDateTo||row.dateFrom||'')>=cutoff&&(row.dateFrom||'')<=futureLimit);
  const grouped=new Map();
  for(const row of rows){
   const key=String(row.eventId||row.id)+'|'+String(row.seasonId||'');
   let event=grouped.get(key);
   if(!event){
    event={
     id:'biathlon-'+key,name:row.eventTitle,title:row.eventTitle,
     date:normalizeDate(row.eventDateFrom||row.dateFrom),
     endDate:normalizeDate(row.eventDateTo||row.dateFrom),
     place:row.eventLocation,city:row.eventLocation,
     organizer:row.clubTitle&&row.clubTitle!=='---'?row.clubTitle:'Český svaz biatlonu',
     category:row.categoryTitles||'',seasonId:row.seasonId,
     clubIds:[],clubNames:[],races:[],participants:0,resultsFiles:[],startFiles:[],
     calendarUrl:sportInfo.biathlon.calendarUrl,
     source:'Evidence ČSB · oficiální výsledkový systém'
    };
    grouped.set(key,event);
   }
   if(Number(row.clubId)>0&&!event.clubIds.includes(Number(row.clubId)))event.clubIds.push(Number(row.clubId));
   if(row.clubTitle&&row.clubTitle!=='---'&&!event.clubNames.includes(row.clubTitle))event.clubNames.push(row.clubTitle);
   const resultFiles=(row.files||[]).filter(file=>file.type==='RACE_RESULTS'&&file.raceId===row.id);
   const startFiles=(row.files||[]).filter(file=>file.type==='RACE_START'&&file.raceId===row.id);
   event.races.push({
    id:row.id,raceId:row.raceId,name:row.raceTypeTitle||row.raceTypeAbbr||'Závod',
    date:normalizeDate(row.dateFrom),category:row.categoryTitles||'',
    racersCount:Number(row.racersCount)||0,isResults:!!row.isResults,
    resultsUrl:evidenceFileUrl(resultFiles[0]),startListUrl:evidenceFileUrl(startFiles[0])
   });
   event.participants=Math.max(event.participants,Number(row.racersCount)||0);
   event.resultsFiles.push(...resultFiles.map(file=>({title:file.title||'Výsledky',url:evidenceFileUrl(file),createdAt:file.createdAt})).filter(file=>file.url));
   event.startFiles.push(...startFiles.map(file=>({title:file.title||'Startovní listina',url:evidenceFileUrl(file),createdAt:file.createdAt})).filter(file=>file.url));
   if(normalizeDate(row.eventDateFrom||row.dateFrom)<event.date)event.date=normalizeDate(row.eventDateFrom||row.dateFrom);
   if(normalizeDate(row.eventDateTo||row.dateFrom)>event.endDate)event.endDate=normalizeDate(row.eventDateTo||row.dateFrom);
  }
  const events=[...grouped.values()].map(event=>{
   event.races.sort((a,b)=>a.date.localeCompare(b.date));
   event.resultsFiles=[...new Map(event.resultsFiles.map(file=>[file.url,file])).values()];
   event.startFiles=[...new Map(event.startFiles.map(file=>[file.url,file])).values()];
   event.resultsUrl=event.resultsFiles[0]?.url||null;
   event.startListUrl=event.startFiles[0]?.url||null;
   event.url=String(event.resultsUrl||event.startListUrl||sportInfo.biathlon.resultsUrl);
   event.raceCount=event.races.length;
   return event;
  }).sort((a,b)=>a.date.localeCompare(b.date));
  return {
   sport:'biathlon',calendarUrl:sportInfo.biathlon.calendarUrl,
   resultsUrl:sportInfo.biathlon.resultsUrl,resultsPage:sportInfo.biathlon.resultsPage,
   source:'Evidence ČSB · REST API (závody, startovní listiny a výsledkové PDF)',
   season:'2025/26–2026/27',fetchedAt:new Date().toISOString(),totalRaces:total,events
  };
 }catch(error){
  const data=fallback();
  return {...data,error:'Evidence ČSB: '+error.message};
 }
}

async function unsupported(sportId){
 const info=sportInfo[sportId]||{};
 return {sport:sportId,calendarUrl:info.calendarUrl||null,source:info.label||'Oficiální svaz',fetchedAt:new Date().toISOString(),events:[],note:'Veřejný strukturovaný kalendář tohoto sportu zatím není napojen.'};
}

const providers={
 orienteering:orienteeringEvents,
 biathlon:biathlonEvents,
 triathlon:triathlonEvents,
 athletics:athleticsEvents
};
export async function multisportEventsFor(sportId){
 if(!sportId||typeof sportId!=='string')throw Error('Chybí identifikátor sportu.');
 const cached=cache.get(sportId);
 const ttl=sportId==='biathlon'?10*60*1000:CACHE_TTL;
 if(cached&&Date.now()-cached.at<ttl)return cached.data;
 if(pending.has(sportId))return pending.get(sportId);
 const task=(async()=>{
  const provider=providers[sportId];
  const data=provider?await provider():await unsupported(sportId);
  cache.set(sportId,{at:Date.now(),data});
  return data;
 })().finally(()=>pending.delete(sportId));
 pending.set(sportId,task);
 return task;
}
