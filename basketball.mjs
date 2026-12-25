import {readFile} from 'node:fs/promises';
let cached=null;
export async function basketballCompetitionsFor(clubId){
 if(!clubId||typeof clubId!=='string')return {clubId,competitions:[],source:'ČBF'};
 if(!cached){
  try{cached=JSON.parse(await readFile(new URL('./basketball-data.json',import.meta.url),'utf8'))}
  catch{cached={clubPhases:{},competitions:{},summary:{}}}
 }
 const phaseIds=cached.clubPhases?.[clubId]||[];
 const competitions=phaseIds.map(id=>{
  const item=cached.competitions?.[id];
  if(!item)return null;
  const clubTeam=(item.matchedTeams||[]).find(team=>team.clubId===clubId)||null;
  return {...item,clubTeam};
 }).filter(Boolean);
 return {
  clubId,season:cached.season||null,
  source:cached.source||'Česká basketbalová federace',
  fetchedAt:cached.fetchedAt||null,
  competitions
 };
}
