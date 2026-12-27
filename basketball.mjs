import {readFile} from 'node:fs/promises';
let cached=null,loading=null;
async function loadData(){
 if(cached)return cached;
 if(!loading){
  loading=(async()=>{
   cached=JSON.parse(await readFile(new URL('./basketball-data.json',import.meta.url),'utf8'));
   return cached;
  })().finally(()=>{loading=null});
 }
 return loading;
}
function teamKey(value){
 return String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ')
  .replace(/\b(basketbalovy|basketbalova|basketbalove|basketball|basket|bk|bc|ba|academy|klub|club|sportovni|sk|tj|sokol|z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ')
  .replace(/\s+/g,' ').trim();
}
function competitionEntries(data){return Object.entries(data.competitions||{})}
export async function basketballCompetitionsFor(clubId,clubName='',city=''){
 if(!clubId||typeof clubId!=='string')return {clubId,competitions:[],source:'ČBF'};
 const data=await loadData();
 let phaseIds=data.clubPhases?.[clubId]||[],clubTeamById=new Map(),matchedBy='official-club-id';
 if(!phaseIds.length&&clubName){
  const key=teamKey(clubName);
  if(key.length>=3){
   const candidates=new Map();
   for(const [,competition] of competitionEntries(data))for(const row of competition.table||[]){
    if(teamKey(row.teamName)!==key)continue;
    const id=String(row.teamId||'');if(id&&!candidates.has(id))candidates.set(id,{teamId:id,teamName:row.teamName,clubId});
   }
   if(candidates.size===1){
    const team=[...candidates.values()][0];matchedBy='unique-official-team-name';
    for(const [id,competition] of competitionEntries(data)){
     const inTable=(competition.table||[]).some(row=>String(row.teamId)===team.teamId);
     const inFixtures=(competition.fixtures||[]).some(match=>String(match.home?.id)===team.teamId||String(match.away?.id)===team.teamId);
     if(inTable||inFixtures){phaseIds.push(id);clubTeamById.set(id,team)}
    }
   }
  }
 }
 const competitions=phaseIds.map(id=>{
  const item=data.competitions?.[id];if(!item)return null;
  const clubTeam=clubTeamById.get(id)||(item.matchedTeams||[]).find(team=>team.clubId===clubId)||null;
  return {...item,clubTeam};
 }).filter(Boolean);
 return {clubId,clubName:clubName||null,city:city||null,matchedBy:competitions.length?matchedBy:null,
  season:data.season||null,source:data.source||'Česká basketbalová federace',fetchedAt:data.fetchedAt||null,competitions};
}
export async function basketballCompetitionIndex(){
 const data=await loadData();
 const competitions=competitionEntries(data).map(([id,item])=>({
  id:String(id),division:item.division||item.league||'Basketbalová soutěž',league:item.league||'',
  category:item.category||'',phase:item.phase||'',phaseType:item.phaseType||'',
  scheduleUrl:item.scheduleUrl||null,tableUrl:item.tableUrl||null,
  teamCount:(item.table||[]).length,fixtureCount:(item.fixtures||[]).length,
  teamNames:[...new Set((item.table||[]).map(row=>row.teamName).filter(Boolean))]
 })).filter(item=>item.teamCount||item.fixtureCount)
 .sort((a,b)=>a.division.localeCompare(b.division,'cs',{numeric:true})||a.phase.localeCompare(b.phase,'cs'));
 return {season:data.season||null,source:data.source||'Česká basketbalová federace',
  sourceUrl:data.sourceUrl||'https://www.cbf.cz/xml-exporty/p58',fetchedAt:data.fetchedAt||null,
  summary:data.summary||{},competitions};
}
export async function basketballCompetitionById(id){
 if(!id||typeof id!=='string')return null;
 const data=await loadData(),item=data.competitions?.[id];
 return item?{...item,id:String(id),season:data.season||null,source:data.source||'Česká basketbalová federace'}:null;
}
