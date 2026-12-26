import {denikState,denikFixtures} from './denik.mjs';
import {createRequire} from 'node:module';import{readFile}from'node:fs/promises';const require=createRequire(import.meta.url);const {parse}=require('./vendor/parse5');
const clubDirectory=JSON.parse(await readFile(new URL('./facr-clubs.json',import.meta.url),'utf8'));
const clubKey=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/^\s*\d+\s*/,'').replace(/\b(fc|fk|sk|tj|afc|mfk|sokol|fotbalovy|klub|z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,'').replace(/\s+/g,' ').trim();
const directoryGroups=new Map();
for(const [id,club]of Object.entries(clubDirectory)){
 const key=clubKey(club.name);if(!key)continue;
 const rows=directoryGroups.get(key)||[];rows.push({id,club});directoryGroups.set(key,rows);
}
const directoryClubIds=new Map();
const identityText=value=>String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/^\s*\d+\s*/,'').replace(/\b(z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ').replace(/\s+/g,' ').trim();
for(const [key,rows]of directoryGroups){
 const identities=new Set(rows.map(({club})=>clubKey(club.name)+'|'+identityText(club.city)));
 directoryClubIds.set(key,identities.size===1?rows[0].id:null);
}
const at=(n,k)=>n?.attrs?.find(x=>x.name===k)?.value||'';
const tx=n=>['script','style'].includes(n?.tagName)?'':(n?.value||(n?.childNodes||[]).map(tx).join('')).replace(/\s+/g,' ').trim();
const find=(n,p)=>{let a=[];function visit(x){if(!x)return;if(p(x))a.push(x);for(let y of x.childNodes||[])visit(y)}visit(n);return a};
const cl=(n,c)=>at(n,'class').split(/\s+/).includes(c);
const cls=(n,c)=>find(n,x=>cl(x,c));
function timestamp(s){
 let m=String(s||'').match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\s*(\d{1,2}):(\d{2}))?/);if(!m)return null;
 // Date-only FAČR entries get an internal noon timestamp for sorting. The
 // visible label still makes clear that the kick-off time is not published.
 let hour=m[4]===undefined?12:+m[4],minute=m[5]===undefined?0:+m[5];
 let target=Date.UTC(+m[3],+m[2]-1,+m[1],hour,minute),guess=target;
 for(let i=0;i<2;i++){let p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)).map(x=>[x.type,x.value]));guess+=target-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)}return guess;
}
function displayStart(raw,ts){
 let hasTime=/\d{1,2}:\d{2}/.test(String(raw||''));
 return new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',...(hasTime?{hour:'2-digit',minute:'2-digit'}:{})}).format(ts)+(hasTime?'':' · čas neurčen');
}
export async function getFacr(url){
 let u=new URL(url);if(u.origin!=='https://is.fotbal.cz'||!/^\/public\/souteze\/souteze-(detail|tabulky)\/$/.test(u.pathname)||!/^[-a-f0-9]{36}$/.test(u.searchParams.get('req')||''))throw Error('Neplatný zdroj');
 let r=await fetch(u,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'SportovniAtlas/3.0'}});if(!r.ok||r.redirected||new URL(r.url).pathname!==u.pathname)throw Error('FAČR detail není veřejně dostupný');let doc=parse(await r.text());if(!find(doc,n=>n.tagName==='table').length)throw Error('FAČR stránka neobsahuje tabulku');return doc;
}
export function parseFixtures(doc){
 let games=[];
 for(let tr of cls(doc,'utkani-radek')){
  let teams=cls(tr,'tym').map(n=>({name:tx(cls(n,'tym-nazev')[0]),code:tx(cls(n,'tym-cislo')[0])}));
  let date=tx(cls(tr,'col-datum')[0]),ts=timestamp(date),score=tx(cls(tr,'col-vysledek')[0]),s=score.match(/^(\d+)\s*[:–-]\s*(\d+)$/),state=tx(cls(tr,'col-akce')[0]);
  if(teams.length!==2||!ts||!teams.every(t=>/^\d+$/.test(t.code)))continue;
  let status=/odlož|zruš|kontumac/i.test(state)?'unconfirmed':/ukončen|konec/i.test(state)&&s?'finished':/právě|probíhá|živě|live/i.test(state)&&s?'live':ts>Date.now()?'scheduled':'unconfirmed';
  let report=find(tr,n=>n.tagName==='a'&&at(n,'href').includes('zapis-o-utkani-report'))[0],href=at(report,'href');
  games.push({home:teams[0].name,away:teams[1].name,homeCode:teams[0].code,awayCode:teams[1].code,homeId:'facr-'+teams[0].code,awayId:'facr-'+teams[1].code,score:s?[+s[1],+s[2]]:null,status,timestamp:ts,start:displayStart(date,ts),venue:tx(cls(tr,'col-hriste')[0]),url:href?new URL(href,'https://is.fotbal.cz').href:null,venueVerified:!!tx(cls(tr,'col-hriste')[0])});
 }
 // FAČR occasionally changes the presentation classes. If the known match
 // rows are absent, fall back to ordinary table rows and identify club cells
 // by their stable IDs in the local FAČR directory.
 {
  for(let tr of find(doc,n=>n.tagName==='tr')){
   let cells=find(tr,n=>n.tagName==='td');if(cells.length<3)continue;
   let values=cells.map(tx),teams=[],seen=new Set();
   for(let value of values){
    let id=directoryClubIds.get(clubKey(value));
    if(id&&!seen.has(id)){teams.push({id,name:value});seen.add(id)}
   }
   if(teams.length!==2)continue;
   let date=values.find(v=>/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}(?:\s+\d{1,2}:\d{2})?/.test(v))||tx(tr),ts=timestamp(date);
   if(!ts)continue;
   let scoreText=values.find(v=>/\d+\s*[:–-]\s*\d+/.test(v))||'',s=scoreText.match(/(\d+)\s*[:–-]\s*(\d+)/),state=tx(tr);
   let status=/odlož|zruš|kontumac/i.test(state)?'unconfirmed':/právě|probíhá|živě|live/i.test(state)&&s?'live':s&&ts<Date.now()-14400000?'finished':ts>Date.now()?'scheduled':'unconfirmed';
   let link=find(tr,n=>n.tagName==='a'&&at(n,'href').includes('zapis-o-utkani-report'))[0]||find(tr,n=>n.tagName==='a')[0],href=at(link,'href');
   games.push({home:teams[0].name,away:teams[1].name,homeId:teams[0].id,awayId:teams[1].id,score:s?[+s[1],+s[2]]:null,status,timestamp:ts,start:new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(ts),venue:'',url:href?new URL(href,'https://is.fotbal.cz').href:null,venueVerified:false});
  }
 }
 return [...new Map(games.map(g=>[g.url||g.homeId+'|'+g.awayId+'|'+g.timestamp,g])).values()];
}
export function parseTable(doc){
 let preferred=cls(doc,'vysledky-tabulky').at(-1);
 let tables=preferred?find(preferred,n=>n.tagName==='table'):find(doc,n=>n.tagName==='table');
 if(!tables.length)tables=find(doc,n=>n.tagName==='table');
 for(let table of tables){
  let rows=[];
  for(let tr of find(table,n=>n.tagName==='tr')){
   let cells=find(tr,n=>n.tagName==='td');if(!cells.length)continue;
   let by=c=>tx(cells.find(n=>cl(n,c))),classRank=Number(by('tab-item-cislo')),className=by('tab-item-druzstvo');
   if(classRank&&className){
    let teamCell=cells.find(n=>cl(n,'tab-item-druzstvo')),link=find(teamCell||cells[1],n=>n.tagName==='a'&&tx(n))[0];
    let playedText=by('tab-item-zapasu'),pointsText=by('tab-item-body'),played=Number(playedText),points=Number(pointsText);
    if(playedText!==''&&pointsText!==''&&Number.isFinite(played)&&Number.isFinite(points)){
     rows.push({rank:classRank,name:className,played,points,clubId:directoryClubIds.get(clubKey(className))||undefined,stats:{score:by('tab-item-skore')},teamUrl:at(link,'href')});
     continue;
    }
   }
   // Structural fallback for alternative FAČR table markup.
   let values=cells.map(tx),rankIndex=values.findIndex(v=>/^\d{1,2}\.?$/.test(v));
   if(rankIndex<0)continue;
   let teamIndex=-1,teamLink=null;
   for(let i=rankIndex+1;i<cells.length;i++){
    let link=find(cells[i],n=>n.tagName==='a'&&tx(n))[0];
    if(link){teamIndex=i;teamLink=link;break}
   }
   if(teamIndex<0)teamIndex=values.findIndex((v,i)=>i>rankIndex&&/[A-Za-zÀ-ž]/.test(v)&&!/^\d/.test(v));
   if(teamIndex<0||!values[teamIndex])continue;
   let name=values[teamIndex],following=values.slice(teamIndex+1);
   let playedText=following.find(v=>/^\d{1,3}$/.test(v));
   let score=following.find(v=>/^\d{1,3}\s*[:–-]\s*\d{1,3}$/.test(v));
   let nums=following.filter(v=>/^\d{1,3}$/.test(v)),pointsText=nums.at(-1);
   if(!playedText||!pointsText)continue;
   rows.push({rank:Number(values[rankIndex].replace('.','')),name,played:Number(playedText),points:Number(pointsText),clubId:directoryClubIds.get(clubKey(name))||undefined,stats:{score:score||''},teamUrl:at(teamLink,'href')});
  }
  if(rows.length)return rows;
 }
 return [];
}

export function parseNewTable(doc){
 // New Fotbal.cz standings are rendered as ordinary HTML tables.
 // Prefer the "Celkem" section; home/away tables are not substitutes.
 const sections=find(doc,n=>n.tagName==='section');
 const overall=sections.find(section=>find(section,n=>n.tagName==='h2').some(h=>tx(h).toLocaleLowerCase('cs-CZ')==='celkem'));
 const tables=find(overall||doc,n=>n.tagName==='table');
 for(const table of tables){
  const rows=[];
  for(const tr of find(table,n=>n.tagName==='tr')){
   const cells=find(tr,n=>n.tagName==='td');
   if(cells.length<8)continue;
   const values=cells.map(tx),rankText=values[0]||'';
   if(!/^\d{1,2}\.?$/.test(rankText))continue;
   const link=find(cells[1],n=>n.tagName==='a'&&tx(n))[0];
   const name=tx(link)||values[1];
   if(!name)continue;
   const played=Number(values[2]),wins=Number(values[3]),draws=Number(values[4]),losses=Number(values[5]);
   const scoreMatch=(values[6]||'').match(/^(\d+)\s*[:–-]\s*(\d+)$/);
   const points=Number(values[7]);
   if(![played,wins,draws,losses,points].every(Number.isFinite)||!scoreMatch)continue;
   const href=at(link,'href');
   const clubMatch=href.match(/\/souteze\/club\/club\/([0-9a-f-]{36})/i);
   const clubId=clubMatch?.[1]||directoryClubIds.get(clubKey(name))||undefined;
   rows.push({
    rank:Number(rankText.replace('.','')),name,played,points,clubId,
    stats:{wins,draws,losses,score:values[6],goalsFor:Number(scoreMatch[1]),goalsAgainst:Number(scoreMatch[2])},
    teamUrl:href?new URL(href,'https://www.fotbal.cz').href:null
   });
  }
  if(rows.length)return rows;
 }
 return [];
}
function parseNewFixtures(doc){
 const games=[];
 const uuid=/\/souteze\/club\/club\/([0-9a-f-]{36})/i;
 const datePattern=/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}(?:\s*(?:v\s*)?\d{1,2}:\d{2})?/;
 for(const tr of find(doc,n=>n.tagName==='tr')){
  const cells=find(tr,n=>n.tagName==='td');
  if(cells.length<3)continue;
  const rowText=tx(tr),dateText=rowText.match(datePattern)?.[0];
  if(!dateText)continue;
  const teams=[],seen=new Set();
  for(const a of find(tr,n=>n.tagName==='a'&&tx(n))){
   const href=at(a,'href'),id=href.match(uuid)?.[1];
   if(id&&!seen.has(id)){teams.push({id,name:tx(a)});seen.add(id)}
  }
  if(teams.length<2)continue;
  const scoreText=cells.map(tx).find(v=>/^\d{1,2}\s*[:–-]\s*\d{1,2}$/.test(v));
  const scoreMatch=scoreText?.match(/^(\d{1,2})\s*[:–-]\s*(\d{1,2})$/);
  const score=scoreMatch?[Number(scoreMatch[1]),Number(scoreMatch[2])]:null;
  const ts=timestamp(dateText);
  if(!ts)continue;
  const canceled=/odložen|odloženo|zrušen|zrušeno|kontum/i.test(rowText);
  const live=/probíhá|právě|živě|live/i.test(rowText);
  const status=canceled?'unconfirmed':live?'live':score&&ts<=Date.now()?'finished':ts>Date.now()?'scheduled':'unconfirmed';
  const venueCell=cells.map(tx).find(v=>/hřiště|stadion|arena/i.test(v))||'';
  const links=find(tr,n=>n.tagName==='a'&&at(n,'href').includes('/souteze/turnaje/'));
  const detailHref=at(links[0],'href');
  games.push({
   home:teams[0].name,away:teams[1].name,homeId:teams[0].id,awayId:teams[1].id,
   homeCode:teams[0].id,awayCode:teams[1].id,score,status,timestamp:ts,
   start:displayStart(dateText,ts),venue:venueCell,
   url:detailHref?new URL(detailHref,'https://www.fotbal.cz').href:null,
   venueVerified:!!venueCell
  });
 }
 return [...new Map(games.map(g=>[g.url||g.homeId+'|'+g.awayId+'|'+g.timestamp,g])).values()];
}

// Follow the public pagination controls when the competition page is available.
async function fixturePages(url){
 let u=new URL(url);if(u.origin!=='https://is.fotbal.cz'||u.pathname!=='/public/souteze/souteze-detail/')throw Error('Neplatný zdroj');
 let cookies=new Map();
 function store(r){for(let v of (r.headers.getSetCookie?.()||[r.headers.get('set-cookie')].filter(Boolean))){let [k,...a]=v.split(';')[0].split('=');cookies.set(k,a.join('='))}}
 let r=await fetch(u,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'SportovniAtlas/3.0'}});store(r);
 if(!r.ok||r.redirected)throw Error('FAČR detail není veřejně dostupný');
 let d=parse(await r.text()),games=[],seen=new Set();
 async function post(target){
  let form=new URLSearchParams();for(let n of find(d,n=>n.tagName==='input'&&at(n,'type')==='hidden'))form.set(at(n,'name'),at(n,'value'));
  form.set('__EVENTTARGET',target);form.set('__EVENTARGUMENT','');
  let response=await fetch(u,{method:'POST',headers:{cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'content-type':'application/x-www-form-urlencoded'},body:form,signal:AbortSignal.timeout(20000)});store(response);
  if(!response.ok||response.redirected)throw Error('Stránka FAČR není dostupná');d=parse(await response.text());
 }
 async function collectPages(resultMode=false){
  for(let page=1;page<=4;page++){
   if(!cls(d,'utkani-list').length&&!find(d,n=>n.tagName==='table').length)throw Error('FAČR neposkytla rozpis');
   let rows=parseFixtures(d);if(resultMode)for(let row of rows)if(row.score&&row.status==='unconfirmed'&&row.timestamp<Date.now()-14400000)row.status='finished';
   let key=rows.map(x=>x.url||x.homeId+x.timestamp).join('|');if(!rows.length||seen.has(key))break;seen.add(key);games.push(...rows);
   let link=find(d,n=>n.tagName==='a'&&tx(n)===String(page+1)&&(at(n,'href').includes('rptStranky')||at(n,'href').includes('__doPostBack')))[0];
   let target=at(link,'href').match(/__doPostBack\('([^']+)'/)?.[1];if(!target)break;
   await post(target);
  }
 }
 try{await collectPages()}catch{}
 let results=find(d,n=>n.tagName==='a'&&(at(n,'href').includes('btnVysledky')||/výsledky/i.test(tx(n))))[0];
 let target=at(results,'href').match(/__doPostBack\('([^']+)'/)?.[1];
 if(target)try{await post(target);await collectPages(true)}catch{}
 return [...new Map(games.map(g=>[g.url||g.homeId+'|'+g.timestamp,g])).values()];
}
const cache=new Map();

function mapTableRows(rows,fixtures){
 let normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
 let names=new Map();
 for(let match of fixtures||[]){
  names.set(normalize(match.home),match.homeId);
  names.set(normalize(match.away),match.awayId);
 }
 // Also map teams from the local FAČR club directory, so standings remain
 // linked even when the match list is unavailable or only partly parsed.
 for(let row of rows)row.clubId=names.get(normalize(row.name))||row.clubId||directoryClubIds.get(clubKey(row.name))||undefined;
 return rows;
}
async function fetchNewCompetitionPage(url,label){
 const u=new URL(url);
 if(u.origin!=='https://www.fotbal.cz'||!/^\/souteze\/turnaje\/(table|zapas)\/[0-9a-f-]{36}$/i.test(u.pathname))throw Error('Neplatná URL nové soutěže FAČR');
 const response=await fetch(u,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'Mozilla/5.0 (compatible; SportovniAtlas/3.0)','Accept':'text/html,application/xhtml+xml','Accept-Language':'cs-CZ,cs;q=0.9'}});
 if(!response.ok)throw Error(label+' Fotbal.cz není dostupná (HTTP '+response.status+')');
 if(response.redirected&&new URL(response.url).origin!=='https://www.fotbal.cz')throw Error(label+' FAČR přesměrovala na jiný web');
 return parse(await response.text());
}
async function loadCompetitionTable(competition){
 let denikError=null;
 try{
  // FotbalAPI Deníku is the primary football source. It aggregates FAČR
  // competitions and provides standings independently of Fotbal.cz HTML.
  const rows=await denikState(competition);
  if(rows.length){
   competition.dataSource='Deník FotbalAPI V2 · primární zdroj';
   return rows;
  }
  throw Error('Deník neposkytl tabulku');
 }catch(error){denikError=error}
 let currentError=null;
 try{
  const currentUrl='https://www.fotbal.cz/souteze/turnaje/table/'+encodeURIComponent(competition.id);
  const doc=await fetchNewCompetitionPage(currentUrl,'Tabulka');
  const rows=parseNewTable(doc);
  if(rows.length){
   competition.dataSource='Fotbal.cz · záložní zdroj';
   return rows;
  }
  throw Error('Stránka Fotbal.cz neobsahuje rozpoznatelnou celkovou tabulku');
 }catch(error){currentError=error}
 try{
  const doc=await getFacr(competition.table),rows=parseTable(doc);
  if(rows.length){
   competition.dataSource='IS FAČR · poslední záloha';
   return rows;
  }
 }catch(error){
  throw Error('Primární zdroj Deník FotbalAPI: '+denikError.message+'; záložní zdroj Fotbal.cz: '+currentError.message+'; starý zdroj: '+error.message);
 }
 throw Error('Primární zdroj Deník FotbalAPI: '+denikError.message+'; záložní zdroj Fotbal.cz: '+currentError.message+'; starý zdroj neobsahuje rozpoznatelnou tabulku');
}
async function loadCompetitionFixtures(competition){
 let denikError=null;
 try{
  const games=await denikFixtures(competition);
  if(games.length){
   competition.dataSource='Deník FotbalAPI V2 · primární zdroj';
   return games;
  }
  throw Error('Deník neposkytl zápasy této soutěže');
 }catch(error){denikError=error}
 let currentError=null;
 try{
  const currentUrl='https://www.fotbal.cz/souteze/turnaje/zapas/'+encodeURIComponent(competition.id);
  const doc=await fetchNewCompetitionPage(currentUrl,'Rozpis zápasů');
  const games=parseNewFixtures(doc);
  if(games.length){
   competition.dataSource='Fotbal.cz · záložní zdroj';
   return games;
  }
  throw Error('Stránka Fotbal.cz neobsahuje rozpoznatelné řádky zápasů');
 }catch(error){currentError=error}
 try{
  const games=await fixturePages(competition.url);
  if(games.length){
   competition.dataSource='IS FAČR · poslední záloha';
   return games;
  }
 }catch(error){
  throw Error('Primární zdroj Deník FotbalAPI: '+denikError.message+'; záložní zdroj Fotbal.cz: '+currentError.message+'; starý zdroj: '+error.message);
 }
 throw Error('Primární zdroj Deník FotbalAPI: '+denikError.message+'; záložní zdroj Fotbal.cz: '+currentError.message+'; starý zdroj neposkytl rozpis');
}

function getEntry(id){
 let entry=cache.get(id);
 if(!entry){entry={id,value:{id,rows:[],fixtures:[],checkedAt:0},tableAt:0,fixturesAt:0,tablePending:null,fixturesPending:null,tableError:null,fixturesError:null};cache.set(id,entry)}
 return entry;
}
function snapshot(entry){
 return {...entry.value,id:entry.id,rows:entry.value.rows||[],fixtures:entry.value.fixtures||[],
  error:!!entry.tableError&&!entry.value.rows?.length,
  message:entry.tableError||entry.value.message||null,
  tablePending:!!entry.tablePending,fixturesPending:!!entry.fixturesPending,
  fixturesError:entry.fixturesError||null,checkedAt:entry.value.checkedAt||0};
}
function refreshEntry(competition,entry){
 let now=Date.now(),near=entry.value.fixtures?.some(m=>m.timestamp>=now-14400000&&m.timestamp<=now+300000);
 let tableTtl=entry.tableError?30000:300000,fixturesTtl=entry.fixturesError?30000:near?20000:90000;
 if(!entry.tablePending&&now-entry.tableAt>=tableTtl){
  entry.tablePending=loadCompetitionTable(competition).then(rows=>{
   entry.value={...entry.value,rows:mapTableRows(rows,entry.value.fixtures),source:competition.dataSource||'Deník FotbalAPI V2',sourceLabel:competition.dataSource||'Deník FotbalAPI V2',checkedAt:Date.now()};
   entry.tableAt=Date.now();entry.tableError=null;
  }).catch(error=>{
   entry.tableAt=Date.now();entry.tableError=error.message;
  }).finally(()=>{entry.tablePending=null});
 }
 if(!entry.fixturesPending&&now-entry.fixturesAt>=fixturesTtl){
  entry.fixturesPending=loadCompetitionFixtures(competition).then(fixtures=>{
   entry.value={...entry.value,fixtures,rows:mapTableRows(entry.value.rows||[],fixtures),source:competition.dataSource||'Deník FotbalAPI V2',sourceLabel:competition.dataSource||'Deník FotbalAPI V2',checkedAt:Date.now()};
   entry.fixturesAt=Date.now();entry.fixturesError=null;
  }).catch(error=>{
   entry.fixturesAt=Date.now();entry.fixturesError=error.message;
  }).finally(()=>{entry.fixturesPending=null});
 }
}
export async function facrState(competition){
 let entry=getEntry(competition.id);
 refreshEntry(competition,entry);
 // The table request is independent from the match-list request. Return as
 // soon as standings are ready; never make the table wait for pagination.
 if(entry.tablePending)await entry.tablePending;
 return snapshot(entry);
}
export async function facrFixtures(competition){
 let entry=getEntry(competition.id);
 refreshEntry(competition,entry);
 if(entry.fixturesPending)await entry.fixturesPending;
 return snapshot(entry);
}
