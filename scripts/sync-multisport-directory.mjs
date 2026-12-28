import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {parse}=require('../vendor/parse5');

const source='https://iscus.cz/web/sportovni-subjekty/';
const municipalityUrl='https://raw.githubusercontent.com/sth3no/czech-open-data/main/data/obce-cr.csv';
const sports=JSON.parse(await readFile(new URL('../sports.json',import.meta.url),'utf8'));
const targetSports=sports.filter(s=>s.cusSportId);
const normalize=s=>String(s||'').toLowerCase().normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
const attr=(n,k)=>n?.attrs?.find(a=>a.name===k)?.value||'';
const text=n=>n?.nodeName==='#text'?n.value||'':(n?.childNodes||[]).map(text).join(' ');
const find=(n,p,out=[])=>{if(!n)return out;if(p(n))out.push(n);for(const c of n.childNodes||[])find(c,p,out);return out};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

function csvRow(line){
 const out=[];let value='',quoted=false;
 for(let i=0;i<line.length;i++){
  const ch=line[i];
  if(ch==='"'&&quoted&&line[i+1]==='"'){value+='"';i++}
  else if(ch==='"')quoted=!quoted;
  else if(ch===','&&!quoted){out.push(value);value=''}
  else value+=ch;
 }
 out.push(value);return out;
}
function buildMunicipalityIndexes(csv){
 const [header,...lines]=csv.trim().split(/\r?\n/);
 const fields=csvRow(header),index=Object.fromEntries(fields.map((f,i)=>[f,i]));
 const byPostcode=new Map(),byName=new Map();
 for(const line of lines){
  const row=csvRow(line),name=row[index.obec],lat=Number(row[index.lat]),lon=Number(row[index.lon]);
  if(!name||!Number.isFinite(lat)||!Number.isFinite(lon))continue;
  const entry={city:name,coord:[lon,lat]};
  const key=normalize(name);if(key&&!byName.has(key))byName.set(key,entry);
  for(const psc of String(row[index.psc]||'').split(';')){
   if(/^\d{5}$/.test(psc)&&!byPostcode.has(psc))byPostcode.set(psc,entry);
  }
 }
 return {byPostcode,byName};
}
async function fetchText(url,attempts=6){
 let last;
 for(let n=0;n<attempts;n++){
  try{
   const r=await fetch(url,{headers:{
    'User-Agent':'Sportatlas multisport directory/1.0',
    'Accept':'text/html,application/json,text/csv;q=0.9,*/*;q=0.8',
    'Accept-Language':'cs-CZ,cs;q=0.9'
   },signal:AbortSignal.timeout(25000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   return await r.text();
  }catch(e){
   last=e;
   if(n+1<attempts)await sleep(Math.min(12000,1500*Math.pow(2,n)));
  }
 }
 throw last||Error('request failed');
}
function parseClubPage(html,sport){
 const doc=parse(html);
 const rows=find(doc,n=>n.tagName==='tr');
 const clubs=[];
 for(const row of rows){
  const cells=find(row,n=>n.tagName==='td');
  if(cells.length<3)continue;
  const name=text(cells[0]).replace(/\s+/g,' ').trim().replace(/^[„"“]+|[”"]+$/g,'');
  const profile=find(cells[0],n=>n.tagName==='a').map(a=>attr(a,'href')).find(h=>/\/web\/sportovni-subjekty\/\d+/.test(h));
  if(!name||!profile)continue;
  const id=profile.match(/\/(\d+)\/?(?:\?.*)?$/)?.[1];
  if(!id)continue;
  const address=text(cells[1]).replace(/\s+/g,' ').trim();
  const links=find(row,n=>n.tagName==='a').map(a=>attr(a,'href')).filter(Boolean);
  const external=links.find(h=>{
   if(!/^https?:\/\//i.test(h)||/^https?:\/\/(?:www\.)?iscus\.cz\//i.test(h))return false;
   try{
    const host=new URL(h).hostname.toLowerCase().replace(/^www\./,'');
    return !/(^|\.)(facebook|instagram|youtube|youtu|tiktok|x|twitter|linkedin|wikipedia|mapy|google)\./.test(host);
   }catch{return false}
  })||null;
  const psc=address.match(/\b(\d{3})\s?(\d{2})\b/)?.slice(1).join('')||null;
  clubs.push({id:'cus-'+id,cusId:id,name,address,website:external,profileUrl:new URL(profile,'https://iscus.cz').href,
   sport:sport.id,sportLabel:sport.label,psc});
 }
 return clubs;
}
function paginationCount(html){
 const doc=parse(html),links=find(doc,n=>n.tagName==='a');
 let maximum=1;
 for(const a of links){
  const m=attr(a,'href').match(/[?&]page=(\d+)/);
  if(m)maximum=Math.max(maximum,Number(m[1]));
 }
 return maximum;
}
const municipalities=buildMunicipalityIndexes(await fetchText(municipalityUrl));
const firstPages=new Array(targetSports.length);
let firstCursor=0;
await Promise.all(Array.from({length:4},async()=>{
 while(true){
  const index=firstCursor++;
  if(index>=targetSports.length)return;
  const sport=targetSports[index];
  try{
   const url=source+'?is_map_active=0&sport='+encodeURIComponent(sport.cusSportId)+'&page=1';
   const html=await fetchText(url);
   firstPages[index]={sport,html,maxPages:paginationCount(html),clubs:parseClubPage(html,sport),error:null};
  }catch(error){firstPages[index]={sport,html:'',maxPages:0,clubs:[],error:error.message}}
  await sleep(250);
 }
}));

const byId=new Map(),sportCoverage={};
for(const item of firstPages){
 sportCoverage[item.sport.id]={cusSportId:item.sport.cusSportId,pagesExpected:item.maxPages,pagesFetched:item.error?0:1,records:0,error:item.error};
 for(const raw of item.clubs){
  let club=byId.get(raw.id);
  if(!club){
   club={id:raw.id,name:raw.name,sport:raw.sport,sports:[],disciplines:[],city:'',address:raw.address,
    venue:raw.address,website:raw.website||null,profileUrl:raw.profileUrl,source:'ČUS',
    location:null,locationAccuracy:'municipality-centroid'};
   byId.set(raw.id,club);
  }
  if(!club.sports.includes(raw.sport))club.sports.push(raw.sport);
  club.disciplines=[...new Set([...club.disciplines,raw.sportLabel])];
  if(!club.website&&raw.website)club.website=raw.website;
  if(!club.address&&raw.address)club.address=raw.address;
  sportCoverage[raw.sport].records++;
 }
 sportCoverage[item.sport.id].pagesFetched=item.error?0:1;
}

const queue=[];
for(const item of firstPages){
 for(let page=2;page<=Math.min(item.maxPages,250);page++)queue.push({sport:item.sport,page});
}
let cursor=0,successfulPages=0,failedPages=0;
const pageErrors=[];
async function worker(){
 while(true){
  const task=queue[cursor++];if(!task)return;
  try{
   const url=source+'?is_map_active=0&sport='+encodeURIComponent(task.sport.cusSportId)+'&page='+task.page;
   const html=await fetchText(url,4);
   const clubs=parseClubPage(html,task.sport);
   for(const raw of clubs){
    let club=byId.get(raw.id);
    if(!club){
     club={id:raw.id,name:raw.name,sport:raw.sport,sports:[],disciplines:[],city:'',address:raw.address,
      venue:raw.address,website:raw.website||null,profileUrl:raw.profileUrl,source:'ČUS',
      location:null,locationAccuracy:'municipality-centroid'};
     byId.set(raw.id,club);
    }
    if(!club.sports.includes(raw.sport))club.sports.push(raw.sport);
    club.disciplines=[...new Set([...club.disciplines,raw.sportLabel])];
    if(!club.website&&raw.website)club.website=raw.website;
    if(!club.address&&raw.address)club.address=raw.address;
   }
   sportCoverage[task.sport.id].records+=clubs.length;
   sportCoverage[task.sport.id].pagesFetched++;
   successfulPages++;
  }catch(error){
   failedPages++;if(pageErrors.length<30)pageErrors.push({sport:task.sport.id,page:task.page,error:error.message});
  }
  await sleep(120);
 }
}
await Promise.all(Array.from({length:4},()=>worker()));

let located=0;
for(const club of byId.values()){
 const match=String(club.address||'').match(/\b(\d{3})\s?(\d{2})\b/);
 const psc=match?match[1]+match[2]:null;
 // Prefer an explicit locality in the address over a postcode lookup:
 // postcodes can cover several municipalities or be indexed to a neighboring
 // administrative centre (e.g. Mladotice vs. Otice).
 const addressKey=' '+normalize(club.address)+' ';
 const place=[...municipalities.byName.entries()]
  .filter(([name])=>name.length>2&&addressKey.includes(' '+name+' '))
  .sort((a,b)=>b[0].length-a[0].length)[0]?.[1]||
  (psc&&municipalities.byPostcode.get(psc))||null;
 if(place){
  club.city=place.city;
  club.location={coord:place.coord,label:'Orientační poloha sídla · '+place.city,approximate:true,
   source:'https://raw.githubusercontent.com/sth3no/czech-open-data/main/data/obce-cr.csv'};
  located++;
 }else{
  club.city=String(club.address||'').split(',').at(-1)?.trim()||'';
 }
 club.sports=[...new Set(club.sports)];
 club.sport=club.sports[0]||club.sport;
 club.disciplines=[...new Set(club.disciplines)];
}
// Curated exact address override: the CUS record contains the full street address,
// so do not leave this club at the municipality centroid.
const verifiedClubLocations={
 'cus-3701065':{
  coord:[16.6663088518756,49.5673329288756],
  label:'Vanovice 132 · sídlo TJ Sokol Vanovice',
  approximate:false,
  source:'https://regiony.kurzy.cz/vanovice/vanovice-cast/132/',
  coordinateSource:'https://regiony.kurzy.cz/vanovice/vanovice-cast/132/'
 }
};
for(const club of byId.values()){
 const verified=verifiedClubLocations[club.id];
 if(!verified)continue;
 club.location={...verified};
 club.locationAccuracy='exact-address';
 club.city='Vanovice';
 club.address='Vanovice 132, 679 36 Vanovice';
 club.venue=club.address;
}
const output=[...byId.values()].sort((a,b)=>a.name.localeCompare(b.name,'cs'));
if(output.length<100)throw Error('ČUS sync produced too few clubs ('+output.length+'); refusing to write incomplete data.');
for(const [sportId,coverage] of Object.entries(sportCoverage)){
 if(coverage.error)continue;
 if(coverage.pagesFetched<coverage.pagesExpected)throw Error('ČUS paging incomplete for '+sportId+': '+coverage.pagesFetched+'/'+coverage.pagesExpected+' pages. Refusing to write an incomplete directory.');
}
await writeFile(new URL('../multisport-clubs.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
await writeFile(new URL('../multisport-meta.json',import.meta.url),JSON.stringify({
 source:'ČUS – sportovní kluby a tělovýchovné jednoty',
 sourceUrl:'https://iscus.cz/web/sportovni-subjekty/?is_map_active=0',
 fetchedAt:new Date().toISOString(),
 cusFetchedAt:new Date().toISOString(),
 clubs:output.length,located,successfulPages,failedPages,
 coverage:Object.values(sportCoverage),pageErrors
},null,2)+'\n');
console.log(JSON.stringify({clubs:output.length,located,successfulPages,failedPages,coverage:Object.values(sportCoverage),pageErrors},null,2));
