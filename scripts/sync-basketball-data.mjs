// [basketball-only] Keep this refresh independent from the larger multisport and OSM sync.
import {readFile,writeFile} from 'node:fs/promises';

const season=process.env.CBF_SEASON||'2026';
const base='https://www.cbf.cz/xml/';
const CUS=JSON.parse(await readFile(new URL('../multisport-clubs.json',import.meta.url),'utf8'));
const OFFICIAL_CLUBS=JSON.parse(await readFile(new URL('../basketball-clubs.json',import.meta.url),'utf8'));
const normalize=value=>String(value||'').toLowerCase().normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ')
 .replace(/\b(z s|zapsany spolek|spolek)\b/g,'').replace(/\s+/g,' ').trim();
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function blocks(source,open,close){return source.split(open).slice(1).map(part=>part.split(close)[0])}
function tag(source,name){
 const open='<'+name+'>',close='</'+name+'>';
 const index=source.indexOf(open);if(index<0)return '';
 const start=index+open.length,end=source.indexOf(close,start);
 return end<0?'':source.slice(start,end).trim();
}
function flags(source){
 return blocks(source,'<flag','/>').map(part=>{
  const marker='name="',start=part.indexOf(marker);
  if(start<0)return '';
  const end=part.indexOf('"',start+marker.length);
  return end<0?'':part.slice(start+marker.length,end);
 }).filter(Boolean);
}
function phaseList(source){
 return blocks(source,'<phase>','</phase>').map(item=>({
  id:tag(item,'id'),name:tag(item,'name'),type:tag(item,'type')
 })).filter(x=>/^\d+$/.test(x.id));
}
function parseDivisions(xml){
 const startYear=Number(String(season).slice(0,4)||2026);
 const targetSeason=startYear+'/'+String(startYear+1).slice(-2);
 const all=blocks(xml,'<div>','</div>').map(div=>{
  const seasonNode=tag(div,'season'),catNode=tag(div,'cat'),leagueNode=tag(div,'league');
  const ph=phaseList(tag(div,'phases'));
  return {
   id:tag(div,'id'),name:tag(div,'name'),
   season:tag(seasonNode,'name').replaceAll(' ','').replaceAll('\t',''),
   category:tag(catNode,'name'),
   league:tag(leagueNode,'name'),
   flags:flags(tag(div,'flags')),
   phases:ph
  };
 }).filter(d=>d.id&&d.name);
 const seasonRows=all.filter(d=>d.season===targetSeason||d.season.startsWith(startYear+'/'));
 console.log(JSON.stringify({
  seasonRequested:season,targetSeason,allDivisions:all.length,
  seasonDivisions:seasonRows.length,
  publicDivisions:seasonRows.filter(d=>d.flags.includes('public')).length,
  publicPhases:seasonRows.filter(d=>d.flags.includes('public')).reduce((n,d)=>n+d.phases.length,0),
  sample:seasonRows.slice(0,5).map(d=>({name:d.name,season:d.season,flags:d.flags,phases:d.phases.length}))
 }));
 return seasonRows;
}
function parseTeams(source,mode){
 const chunks=mode==='schedule'?source.split('<team').slice(1).map(x=>x.split('</team>')[0]):blocks(source,'<team>','</team>');
 return chunks.map(chunk=>{
  const start=chunk.indexOf('guest="');
  const guest=start>=0&&chunk.slice(start+7,start+8)==='1';
  return {id:tag(chunk,'id'),name:tag(chunk,'name'),side:mode==='schedule'?(guest?'away':'home'):null,group:tag(chunk,'group')};
 }).filter(x=>x.name);
}
function pair(source,name){
 const value=tag(source,name);
 return {a:Number(tag(value,'a')||0),b:Number(tag(value,'b')||0)};
}
function parseGames(xml,division,phase){
 return blocks(xml,'<game>','</game>').map(g=>{
  const teams=parseTeams(g,'schedule');
  const home=teams.find(t=>t.side==='home'),away=teams.find(t=>t.side==='away');
  if(!home||!away)return null;
  const result=tag(g,'result'),score=pair(result,'score'),pts=pair(result,'pts');
  const finished=(score.a+score.b)>0||(pts.a+pts.b)>0;
  const date=tag(g,'gdate'),rawTime=tag(g,'gtime');
  const time=/^\d{2}:\d{2}:\d{2}$/.test(rawTime)&&rawTime!=='00:00:00'?rawTime.slice(0,5):null;
  return {
   id:tag(g,'id'),round:Number(tag(g,'round')||0),date,time,
   place:tag(g,'place'),city:tag(g,'city'),
   home:{id:home.id,name:home.name},away:{id:away.id,name:away.name},
   score:finished?[score.a,score.b]:null,
   points:finished?[pts.a,pts.b]:null,
   status:finished?'finished':date>=new Date().toISOString().slice(0,10)?'scheduled':'postponed',
   competition:division.name,phase:phase.name,
   url:'https://www.cbf.cz/xml/sched.php?p='+phase.id
  };
 }).filter(game=>game&&game.date&&game.home?.name&&game.away?.name);
}
function parseTable(xml){
 return blocks(xml,'<team>','</team>').map(row=>({
  position:Number(tag(row,'pos')||0),
  teamId:tag(row,'group')||tag(row,'id'),
  teamName:tag(row,'name'),
  played:Number(tag(row,'gp')||0),
  wins:Number(tag(row,'gw')||0),
  losses:Number(tag(row,'gl')||0),
  points:Number(tag(row,'pt')||0),
  scored:Number(tag(row,'sp')||0),
  conceded:Number(tag(row,'sm')||0)
 })).filter(row=>row.teamName&&row.position>0);
}
async function request(url){
 let last;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const r=await fetch(url,{headers:{
    'User-Agent':'Sportatlas public basketball data sync/1.0',
    'Accept':'application/xml,text/xml,*/*'
   },signal:AbortSignal.timeout(18000)});
   const body=await r.text();
   if(!r.ok)throw Error('HTTP '+r.status);
   if(!body.trim().startsWith('<?xml')&&!body.includes('<games')&&!body.includes('<table'))throw Error('Unexpected XML response');
   return body;
  }catch(error){last=error;if(attempt<2)await sleep(700*(attempt+1))}
 }
 throw last||Error('CBF request failed');
}

const divisionXml=await request(base+'divs.php?s='+encodeURIComponent(season));
const divisions=parseDivisions(divisionXml);
const phases=divisions.filter(d=>d.flags.includes('public')).flatMap(division=>division.phases.map(phase=>({division,phase})));
if(!divisions.length||!phases.length)throw Error('CBF current season has no public phases. divisions='+divisions.length+', phases='+phases.length+'. Check season ID parsing.');
const clubsByName=new Map(),officialClubsByName=new Map();
for(const club of CUS){
 if(!(club.sports||[]).includes('basketball'))continue;
 const key=normalize(club.name);if(!key)continue;
 if(!clubsByName.has(key))clubsByName.set(key,[]);
 clubsByName.get(key).push(club);
}
for(const club of OFFICIAL_CLUBS){
 const key=normalize(club.name);if(!key)continue;
 if(!officialClubsByName.has(key))officialClubsByName.set(key,[]);
 officialClubsByName.get(key).push(club);
}
const competitions={},clubPhases={},errors=[];
let cursor=0,successful=0,failed=0,mappedPhases=0,mappedClubs=new Set();
const basketballCusCount=CUS.filter(club=>(club.sports||[]).includes('basketball')).length;
const basketballCusSample=CUS.filter(club=>(club.sports||[]).includes('basketball')).slice(0,40).map(club=>({id:club.id,name:club.name,city:club.city}));
const cbfTeamSamples=new Set(),matchedSamples=new Set();

async function worker(){
 while(true){
  const task=phases[cursor++];if(!task)return;
  try{
   const scheduleXml=await request(base+'sched.php?p='+encodeURIComponent(task.phase.id));
   const fixtures=parseGames(scheduleXml,task.division,task.phase);
   const tableXml=await request(base+'table.php?p='+encodeURIComponent(task.phase.id));
   const table=parseTable(tableXml);

   // Keep every public CBF phase, even when its teams are not linked to a
   // CUS club yet. The league overview must not depend on club-name matching.
   const teamNames=new Map();
   const candidates=[
    ...fixtures.flatMap(game=>[game.home,game.away]),
    ...table.map(row=>({id:row.teamId,name:row.teamName}))
   ];
   for(const team of candidates){
    if(!team?.id||!team?.name)continue;
    const key=normalize(team.name),matches=clubsByName.get(key)||[],officialMatches=officialClubsByName.get(key)||[];
    const clubMatches=[...(matches.length===1?matches:[]),...(officialMatches.length===1?officialMatches:[])];
    const uniqueMatches=[...new Map(clubMatches.map(club=>[club.id,club])).values()];
    if(uniqueMatches.length){
     teamNames.set(String(team.id),{id:String(team.id),name:team.name,clubs:uniqueMatches});
     matchedSamples.add(team.name);
    }else if(cbfTeamSamples.size<120)cbfTeamSamples.add(team.name);
   }

   const id=String(task.phase.id);
   competitions[id]={
    id,divisionId:task.division.id,division:task.division.name,
    league:task.division.league,category:task.division.category,
    phase:task.phase.name,phaseType:task.phase.type,
    source:'ČBF · oficiální XML export',
    scheduleUrl:base+'sched.php?p='+id,
    tableUrl:base+'table.php?p='+id,
    table,fixtures,
    matchedTeams:[...teamNames.values()].flatMap(t=>t.clubs.map(club=>({clubId:club.id,teamId:t.id,teamName:t.name})))
   };
   for(const team of teamNames.values())for(const club of team.clubs){
    const list=clubPhases[club.id]??[];
    if(!list.includes(id))list.push(id);
    clubPhases[club.id]=list;
    mappedClubs.add(club.id);
   }
   if(teamNames.size)mappedPhases++;
   successful++;
  }catch(error){
   failed++;if(errors.length<40)errors.push({phase:task.phase.id,division:task.division.name,error:error.message});
  }
  await sleep(170);
 }
}
await Promise.all(Array.from({length:5},()=>worker()));
if(mappedPhases<5||mappedClubs.size<5){console.error(JSON.stringify({basketballCusCount,basketballCusSample,cbfTeamSamples:[...cbfTeamSamples],matchedSamples:[...matchedSamples],phases:phases.length,successful,failed},null,2));throw Error('Too few basketball teams were mapped to ČUS clubs; refusing to write incomplete data.')}
if(failed>Math.max(30,phases.length*.25))throw Error('Too many CBF phase downloads failed ('+failed+'/'+phases.length+'); refusing to write an incomplete basketball index.');
for(const [clubId,list] of Object.entries(clubPhases))list.sort((a,b)=>{
 const A=competitions[a],B=competitions[b];
 const score=x=>(x.category==='muži'?0:x.category==='ženy'?1:/U\d+/.test(x.category)?2:3);
 return score(A)-score(B)||A.division.localeCompare(B.division,'cs');
});
const output={
 season:Number(season)+'/'+(Number(season)+1),
 source:'Česká basketbalová federace · oficiální XML export',
 sourceUrl:'https://www.cbf.cz/xml-exporty/p58',
 fetchedAt:new Date().toISOString(),
 summary:{divisions:divisions.length,publicPhases:phases.length,successfulPhases:successful,failedPhases:failed,mappedPhases,clubsMapped:mappedClubs.size,competitions:Object.keys(competitions).length},
 clubPhases,competitions,errors
};
await writeFile(new URL('../basketball-data.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output.summary,null,2));
