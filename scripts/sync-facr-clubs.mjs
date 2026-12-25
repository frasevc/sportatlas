import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {parseNewTable} from '../facr.mjs';

const require=createRequire(import.meta.url);
const {parse}=require('../vendor/parse5');
const catalog=JSON.parse(await readFile(new URL('../facr-catalog.json',import.meta.url),'utf8'));
const directory=JSON.parse(await readFile(new URL('../facr-clubs.json',import.meta.url),'utf8'));
const footballMap=JSON.parse(await readFile(new URL('../football-map.json',import.meta.url),'utf8'));

const normalize=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\b(fc|fk|sk|tj|afc|mfk|sokol|fotbalovy|klub|z s|zs|zapsany spolek)\b/g,'').replace(/\s+/g,' ').trim();
const byName=new Map();
for(const [id,club] of Object.entries(directory)){
 const k=normalize(club.name);if(!k)continue;
 if(!byName.has(k))byName.set(k,[]);
 byName.get(k).push(id);
}
const mapByName=new Map();
for(const club of footballMap.clubs||[]){
 const k=normalize(club.name);if(!k)continue;
 if(!mapByName.has(k))mapByName.set(k,[]);
 mapByName.get(k).push(club);
}
const uuidToKey=new Map();
for(const [key,club] of Object.entries(directory)){
 const id=club.facrId||String(key).replace(/^facr-/,'');
 if(/^[0-9a-f-]{36}$/i.test(id))uuidToKey.set(id,key);
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let cursor=0,successful=0,empty=0,failed=0,teamsAdded=0,teamsUpdated=0;
const errors=[];
async function fetchRows(competition){
 const url='https://www.fotbal.cz/souteze/turnaje/table/'+encodeURIComponent(competition.id);
 let lastError;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const response=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{
    'User-Agent':'Mozilla/5.0 (compatible; SportatlasCompetitionIndex/1.0)',
    'Accept':'text/html,application/xhtml+xml',
    'Accept-Language':'cs-CZ,cs;q=0.9'
   }});
   if(!response.ok)throw Error('HTTP '+response.status);
   if(response.redirected&&new URL(response.url).origin!=='https://www.fotbal.cz')throw Error('cross-origin redirect');
   const doc=parse(await response.text());
   return parseNewTable(doc);
  }catch(error){
   lastError=error;
   if(attempt<2)await delay(1000*(attempt+1));
  }
 }
 throw lastError||Error('fetch failed');
}
async function worker(){
 while(true){
  const index=cursor++;
  if(index>=catalog.length)return;
  const competition=catalog[index];
  try{
   const rows=await fetchRows(competition);
   if(!rows.length){empty++;continue}
   let found=0;
   for(const row of rows){
    const uuid=row.teamUrl?.match(/\/souteze\/club\/club\/([0-9a-f-]{36})/i)?.[1]||
      (/^[0-9a-f-]{36}$/i.test(row.clubId||'')?row.clubId:null);
    if(!uuid||!row.name)continue;
    found++;
    let key=uuidToKey.get(uuid);
    if(!key){
     const named=byName.get(normalize(row.name))||[];
     if(named.length===1)key=named[0];
    }
    if(!key)key='facr-'+uuid;
    let club=directory[key];
    if(!club){
     const mapMatches=mapByName.get(normalize(row.name))||[];
     const mapClub=mapMatches.length===1?mapMatches[0]:null;
     club=directory[key]={
      id:key,facrId:uuid,name:row.name,sport:'football',leagues:[],
      city:mapClub?.city||'',venue:'',location:null,
      facrUrl:'https://www.fotbal.cz/souteze/club/club/'+uuid
     };
     teamsAdded++;
     const nameKey=normalize(row.name);
     if(!byName.has(nameKey))byName.set(nameKey,[]);
     byName.get(nameKey).push(key);
    }else{
     if(club.facrId!==uuid){club.facrId=uuid;teamsUpdated++}
     if(!club.name)club.name=row.name;
     if(!club.facrUrl)club.facrUrl='https://www.fotbal.cz/souteze/club/club/'+uuid;
    }
    uuidToKey.set(uuid,key);
    club.leagues=[...new Set([...(club.leagues||[]),competition.id])];
    if(!club.city){
     const mapMatches=mapByName.get(normalize(row.name))||[];
     if(mapMatches.length===1)club.city=mapMatches[0].city||'';
    }
   }
   if(found)successful++;else empty++;
  }catch(error){
   failed++;
   if(errors.length<20)errors.push({competition:competition.name,org:competition.org,error:error.message});
  }
  await delay(500);
 }
}
await Promise.all(Array.from({length:3},()=>worker()));
if(successful<100){
 console.error(JSON.stringify({successful,empty,failed,errors},null,2));
 throw Error('Too few official competition tables were indexed; refusing to write a partial club directory.');
}
await writeFile(new URL('../facr-clubs.json',import.meta.url),JSON.stringify(directory,null,2)+'\n');
console.log(JSON.stringify({competitions:catalog.length,successful,empty,failed,teamsAdded,teamsUpdated,totalTeams:Object.keys(directory).length,errors},null,2));
