import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {parseNewTable} from '../facr.mjs';
import {denikState} from '../denik.mjs';

const require=createRequire(import.meta.url);
const {parse}=require('../vendor/parse5');
const catalog=JSON.parse(await readFile(new URL('../facr-catalog.json',import.meta.url),'utf8'));
const directory=JSON.parse(await readFile(new URL('../facr-clubs.json',import.meta.url),'utf8'));
const footballMap=JSON.parse(await readFile(new URL('../football-map.json',import.meta.url),'utf8'));

const municipalityUrl='https://raw.githubusercontent.com/sth3no/czech-open-data/main/data/obce-cr.csv';
function parseCsvRow(line){
 const values=[];let value='',quoted=false;
 for(let i=0;i<line.length;i++){
  const ch=line[i];
  if(ch==='"'&&quoted&&line[i+1]==='"'){value+='"';i++}
  else if(ch==='"')quoted=!quoted;
  else if(ch===','&&!quoted){values.push(value);value=''}
  else value+=ch;
 }
 values.push(value);return values;
}
const municipalityResponse=await fetch(municipalityUrl,{signal:AbortSignal.timeout(25000)});
if(!municipalityResponse.ok)throw Error('Municipality coordinate source unavailable: HTTP '+municipalityResponse.status);
const municipalityCsv=(await municipalityResponse.text()).trim().split(String.fromCharCode(10)).map(line=>line.replace(String.fromCharCode(13),''));
const municipalityHeaders=parseCsvRow(municipalityCsv.shift());
const municipalityColumn=Object.fromEntries(municipalityHeaders.map((name,index)=>[name,index]));
const municipalities=[];
for(const line of municipalityCsv){
 const row=parseCsvRow(line),name=row[municipalityColumn.obec],lat=Number(row[municipalityColumn.lat]),lon=Number(row[municipalityColumn.lon]);
 if(name&&Number.isFinite(lat)&&Number.isFinite(lon))municipalities.push({
  name,key:String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim(),okres:row[municipalityColumn.okres]||'',coord:[lon,lat]
 });
}
const competitionById=new Map(catalog.map(item=>[String(item.id),item]));
function resolveClubMunicipality(club){
 const districtHints=(club.leagues||[]).map(id=>normalizeExact(competitionById.get(String(id))?.org||'')).filter(Boolean);
 const findMatches=value=>{
  const text=' '+normalizeExact(value)+' ';
  return municipalities.filter(place=>place.key.length>=4&&text.includes(' '+place.key+' '));
 };
 let matches=findMatches(club.name);
 if(!matches.length)matches=findMatches(club.venue);
 if(!matches.length&&club.city)matches=findMatches(club.city);
 if(!matches.length)return null;
 const groups=new Map();
 for(const place of matches){const bucket=groups.get(place.key)||[];bucket.push(place);groups.set(place.key,bucket)}
 const selected=[];
 for(const bucket of groups.values()){
  let candidates=bucket;
  if(candidates.length>1&&districtHints.length){
   const narrowed=candidates.filter(place=>districtHints.some(hint=>{
    const district=normalizeExact(place.okres);
    return district&&(hint.includes(district)||district.includes(hint));
   }));
   if(narrowed.length)candidates=narrowed;
  }
  if(candidates.length!==1)return null;
  selected.push(candidates[0]);
 }
 if(selected.length===1)return {city:selected[0].name,coord:selected[0].coord};
 if(selected.length>1&&(club.name.includes('/')||club.name.includes(' - '))){
  return {city:selected.map(place=>place.name).join(' / '),coord:[
   selected.reduce((sum,place)=>sum+place.coord[0],0)/selected.length,
   selected.reduce((sum,place)=>sum+place.coord[1],0)/selected.length
  ]};
 }
 return null;
}


const normalizeExact=s=>String(s||'').toLowerCase().normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
const byId=new Map();
for(const [key,club] of Object.entries(directory)){
 const id=String(club.facrId||String(key).replace(/^facr-/,'')).trim();
 if(id)byId.set(id,key);
}
const mapByExactName=new Map();
for(const club of footballMap.clubs||[]){
 const key=normalizeExact(club.name);if(!key)continue;
 if(!mapByExactName.has(key))mapByExactName.set(key,[]);
 mapByExactName.get(key).push(club);
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let cursor=0,successful=0,empty=0,failed=0,teamsAdded=0,teamsUpdated=0;
let denikSuccessful=0,fallbackSuccessful=0,denikUnavailable=0;
const errors=[];

async function fetchRowsFromFacr(competition){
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
   return parseNewTable(parse(await response.text()));
  }catch(error){
   lastError=error;
   if(attempt<2)await delay(1000*(attempt+1));
  }
 }
 throw lastError||Error('FAČR fallback fetch failed');
}

async function rowsFor(competition){
 let denikError=null;
 try{
  const rows=await denikState(competition);
  if(rows.length){denikSuccessful++;return rows}
  throw Error('Deník returned an empty table');
 }catch(error){
  denikError=error;denikUnavailable++;
 }
 try{
  const rows=await fetchRowsFromFacr(competition);
  if(rows.length){fallbackSuccessful++;return rows}
  empty++;return [];
 }catch(error){
  throw Error('Deník: '+denikError.message+'; Fotbal.cz fallback: '+error.message);
 }
}

function mapLocation(mapClub){
 if(!mapClub)return null;
 if(Array.isArray(mapClub.venueData?.coord))return {...mapClub.venueData};
 const pitchIndex=Number(mapClub.pitch);
 const pitch=Number.isInteger(pitchIndex)&&pitchIndex>=0?footballMap.pitches?.[pitchIndex]:null;
 if(Array.isArray(pitch)&&pitch.length===2){
  return {
   coord:pitch,
   label:'Fotbalové hřiště · orientační přiřazení',
   approximate:true,
   pitchCandidate:true,
   source:'https://www.openstreetmap.org/?mlat='+pitch[1]+'&mlon='+pitch[0]+'#map=17/'+pitch[1]+'/'+pitch[0]
  };
 }
 if(Array.isArray(mapClub.seat)&&mapClub.seat.length===2){
  return {
   coord:mapClub.seat,
   label:'Orientační poloha sídla klubu',
   approximate:true,
   source:mapClub.source||'https://fotbalvokoli.cz/'
  };
 }
 return null;
}

function safeMapClub(clubName){
 const matches=mapByExactName.get(normalizeExact(clubName))||[];
 return matches.length===1?matches[0]:null;
}

async function worker(){
 while(true){
  const index=cursor++;
  if(index>=catalog.length)return;
  const competition=catalog[index];
  try{
   const rows=await rowsFor(competition);
   if(!rows.length){empty++;continue}
   let found=0;
   for(const row of rows){
    const officialId=String(row.clubId||row.teamUrl?.match(/\/souteze\/club\/club\/([0-9a-f-]{36})/i)?.[1]||'').trim();
    if(!/^(?:\d{4,}|[0-9a-f-]{36})$/i.test(officialId)||!row.name)continue;
    found++;
    let key=byId.get(officialId)||'facr-'+officialId;
    let club=directory[key];
    const mapClub=safeMapClub(row.name);
    if(!club){
     club=directory[key]={
      id:key,facrId:officialId,name:row.name,sport:'football',leagues:[],
      city:mapClub?.city||'',venue:mapClub?.venueData?.label||'',
      location:mapLocation(mapClub),
      facrUrl:/^[0-9a-f-]{36}$/i.test(officialId)?'https://www.fotbal.cz/souteze/club/club/'+officialId:null
     };
     teamsAdded++;
    }else{
     if(String(club.facrId||'')!==officialId){club.facrId=officialId;teamsUpdated++}
     if(!club.name)club.name=row.name;
     if(!club.facrUrl&&/^[0-9a-f-]{36}$/i.test(officialId))club.facrUrl='https://www.fotbal.cz/souteze/club/club/'+officialId;
     if(!club.city&&mapClub?.city)club.city=mapClub.city;
     if(!club.venue&&mapClub?.venueData?.label)club.venue=mapClub.venueData.label;
     const location=mapLocation(mapClub);
     if(location&&(!club.location||club.location.approximate))club.location=location;
    }
    byId.set(officialId,key);
    club.leagues=[...new Set([...(club.leagues||[]),competition.id])];
    // Match exact full club names only; abbreviations like SK/FK are meaningful
    // when several towns have clubs with similar names.
   }
   if(found)successful++;else empty++;
  }catch(error){
   failed++;
   if(errors.length<30)errors.push({competition:competition.name,org:competition.org,error:error.message});
  }
  await delay(500);
 }
}

await Promise.all(Array.from({length:2},()=>worker()));
if(successful<100){
 console.error(JSON.stringify({successful,empty,failed,denikSuccessful,fallbackSuccessful,denikUnavailable,errors},null,2));
 throw Error('Too few competition tables were indexed; refusing to write a partial club directory.');
}
let municipalityLocated=0;
for(const club of Object.values(directory)){
 const resolved=resolveClubMunicipality(club);
 if(!resolved)continue;
 if(!club.city)club.city=resolved.city;
 if(!club.location){
  club.location={coord:resolved.coord,label:'Orientační poloha obce · '+resolved.city,approximate:true,source:municipalityUrl};
  municipalityLocated++;
 }
}
// Curated disambiguation: the two football clubs named Říčany are in different municipalities.
const pragueRicanyIds=new Set(['198956','207154','203182','203796','203838','206226']);
const pragueRicanyLocation={
 coord:[14.653907,49.990066],
 label:'Fotbalové hřiště FK Říčany · Říčany u Prahy',
 approximate:true,
 pitchCandidate:true,
 source:'https://www.openstreetmap.org/?mlat=49.990066&mlon=14.653907#map=17/49.990066/14.653907'
};
for(const club of Object.values(directory)){
 const id=String(club.facrId||club.id||'').replace(/^facr-/,'');
 if(pragueRicanyIds.has(id)){
  club.city='Říčany u Prahy';
  club.venue='Fotbalový areál FK Říčany, Škroupova 2713';
  club.location={...pragueRicanyLocation};
 }else if(id==='206200'){
  club.city='Říčany u Prahy';
  club.venue='FK Radošovice / FK Říčany';
  delete club.location;
 }else if(id==='199008'||normalizeExact(club.name)==='sk ricany'){
  club.city='Říčany u Brna';
  club.venue='Fotbalový areál SK Říčany u Brna, U Hřiště 578';
  club.location={
   coord:[16.402893,49.215902],
   label:'Fotbalový areál SK Říčany u Brna · U Hřiště 578',
   approximate:true,
   pitchCandidate:true,
   source:'https://iscus.cz/web/pasport/13119'
  };
 }
}
await writeFile(new URL('../facr-clubs.json',import.meta.url),JSON.stringify(directory,null,2)+'\n');
console.log(JSON.stringify({
 competitions:catalog.length,successful,empty,failed,
 denikSuccessful,fallbackSuccessful,denikUnavailable,
 teamsAdded,teamsUpdated,municipalityLocated,totalTeams:Object.keys(directory).length,errors
},null,2));
