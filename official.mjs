import {createRequire} from 'node:module';
import {clubs} from './data.js';
const require=createRequire(import.meta.url);const {parse}=require('./vendor/parse5');
const attr=(n,k)=>n?.attrs?.find(a=>a.name===k)?.value||'';
const has=(n,c)=>attr(n,'class').split(/\s+/).includes(c);
const liveFlag=n=>/\bLIVE\b|živě|právě se hraje|probíhá|poločas|1\.\s*poločas|2\.\s*poločas|[123]\.\s*třetin|[123]\.\s*tř\.|[123]\.\s*(?:př|pr)\.|přestávk|prodloužen|nájezd/i.test(txt(n))||find(n,x=>/(^|\s)(live|in-progress|playing)(\s|$)/i.test(attr(x,'class'))).length>0;
const finishedFlag=n=>/\bFT\b|po zápase|po prodloužení|po nájezdech|konec|ukončen|finished|final/i.test(txt(n))||find(n,x=>/(^|\s)(finished|full-time|final)(\s|$)/i.test(attr(x,'class'))).length>0;
function find(n,p){return n?[...(p(n)?[n]:[]),...(n.childNodes||[]).flatMap(x=>find(x,p))]:[]}
function txt(n){return (n?.value||(n?.childNodes||[]).map(txt).join('')).replace(/\s+/g,' ').trim()}
const byClass=(n,c)=>find(n,x=>has(x,c));
const byTag=(n,t)=>find(n,x=>x.tagName===t);
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const teamKey=s=>norm(s).replace(/^(?:hc|hk|bk|lhk|ihc|shkm|sk|fk|fc)\s+/,'').replace(/\s+(?:a s|s r o|spol s r o)$/,'').trim();
const aliases=[
 ['Sparta'],['Slavia'],['Bohemians'],['Plzeň'],['Baník'],['Sigma'],['Zbrojovka'],['Artis'],['Liberec'],['Jablonec'],['Ml Boleslav','Mladá Boleslav'],['Hradec Kr','Hradec Králové'],['Teplice'],['Pardubice'],['Zlín'],['Slovácko'],
 ['FK Dukla Praha'],['SK Slavia Praha B'],['FK Viktoria Žižkov'],['MFK Karviná'],['Slezský FC Opava'],['FC Vysočina Jihlava'],['Fotbal Příbram'],['FK VIAGEM Ústí nad Labem'],['FK Třinec'],['SK Kladno'],['FK Arsenal Česká Lípa'],['SK Hanácká Slavia Kroměříž'],['FC Baník Ostrava B'],['1.SK Prostějov','SK Prostějov'],['FC Sellier & Bellot Vlašim'],['FC SILON Táborsko'],
 ['HC Dynamo Pardubice'],['HC Sparta Praha'],['HC Kometa Brno'],['HC Škoda Plzeň'],['BANES Motor České Budějovice'],['Bílí Tygři Liberec'],['Mountfield HK a.s.'],['HC Litvínov'],['BYD Energie Karlovy Vary'],['BK Mladá Boleslav'],['HC Olomouc'],['Rytíři Kladno'],['HC Oceláři Třinec'],['HC VÍTKOVICE RIDERA'],
 ['Piráti Chomutov'],['HC Baník Sokolov'],['HC Dukla Jihlava'],['HC DYNAMO PARDUBICE B'],['HC Frýdek-Místek'],['HC Slavia Praha'],['HC Stadion Litoměřice'],['HC ZUBR Přerov'],['HC Tábor'],['Berani Zlín'],['Valašský hokejový klub'],['SK H.Slavia Třebíč'],['HC AZ Havířov'],['SC Retia Kolín']
];
const secondLeagueTeams=[
 'BK Havlíčkův Brod','DRACI PARS ŠUMPERK','HC Benátky n.J.','HC Bobři Val. Meziříčí','HC Děčín','HC Kobra Praha','HC Kopřivnice','HC Milevsko 1934','HC Orli Znojmo','HC Příbram','HC RT TORAX PORUBA 2011','HC Slezan Opava s.r.o.','HC SPARTAK Uherský Brod','HC Stadion Cheb','HC Stadion Vrchlabí','HHK Velké Meziříčí','HK Kralupy n.Vltavou','HK Kroměříž','HK Nový Jičín','IHC Králové Písek','LHK Jestřábi Prostějov','MOSTEČTÍ LVI','SHKM Hodonín','SK Kadaň','SK Prostějov 1913','SKLH Žďár n. Sázavou','Slovan Ústí n.Labem','TECHNIKA HOCKEY BRNO','Valašské Meziříčí'
];
function identify(name,league){
 const n=norm(name);
 const entries=clubs.map((club,index)=>({club,names:[club.name,...(aliases[index]||[])]})).filter(x=>x.club.league===league);
 let exact=entries.find(x=>x.names.some(value=>norm(value)===n));
 if(exact)return exact.club;
 // Match scoreboard labels that omit a club prefix/suffix or add a legal
 // designation. Only accept a fuzzy match when it identifies one club.
 const simplify=teamKey;
 const target=simplify(name);
 const candidates=entries.filter(entry=>entry.names.some(value=>{
  const candidate=simplify(value);
  return candidate.length>=5&&target.length>=5&&(candidate===target||candidate.startsWith(target+' ')||target.startsWith(candidate+' ')||candidate.includes(target)||target.includes(candidate));
 }));
 if(candidates.length===1)return candidates[0].club;
 if(league==='H3'){
  const team=secondLeagueTeams.find(value=>simplify(value)===target||simplify(value).includes(target)||target.includes(simplify(value)));
  if(team)return {id:'h3-'+norm(team).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/,''),name:team,league};
 }
 return null;
}
export const sources={
 F1:{table:'https://www.chanceliga.cz/tabulka',games:'https://www.chanceliga.cz/zapasy'},
 F2:{table:'https://www.chnliga.cz/tabulka',games:'https://www.chnliga.cz/zapasy/'+(new Date().getFullYear()-(new Date().getMonth()<6?1:0))+'?id_round=999'},
 H1:{page:'https://ceskyhokej.cz/souteze-muzi/tipsport-extraliga',table:'https://ceskyhokej.cz/competition/standings/14',games:'https://ceskyhokej.cz/competition/games/14'},
 H2:{page:'https://ceskyhokej.cz/souteze-muzi/maxa-liga',table:'https://ceskyhokej.cz/competition/standings/2',games:'https://ceskyhokej.cz/competition/games/2'},
 H3:{page:'https://ceskyhokej.cz/souteze-muzi/2-liga',table:'https://ceskyhokej.cz/competition/standings/18',games:'https://ceskyhokej.cz/competition/games/18'}
};

// Hokej.cz publishes server-rendered match lists with current scores and future fixtures.
// The competition IDs are stable across the 2026/27 season.
function hokejczGamesUrl(league){
 const season=new Date().getMonth()>=6?new Date().getFullYear():new Date().getFullYear()-1;
 const competition={H1:7562,H2:7563,H3:7612}[league];
 if(!competition)throw Error('Neznámá hokejová soutěž '+league);
 const path={H1:'tipsport-extraliga',H2:'maxa-liga',H3:'druha-liga'}[league];
 return 'https://www.hokej.cz/'+path+'/zapasy?matchList-filter-competition='+competition+'&matchList-filter-season='+season+'&matchList-view-displayAll=1';
}
const hokejczShortNames={
 H1:{
  'HC Dynamo Pardubice':['Pardubice'],'HC Sparta Praha':['Sparta'],'HC Kometa Brno':['Kometa'],
  'HC Škoda Plzeň':['Plzeň'],'HC Motor České Budějovice':['Č. Budějovice'],
  'Bílí Tygři Liberec':['Liberec'],'Mountfield HK':['Hr. Králové'],
  'HC Verva Litvínov':['Litvínov'],'HC Energie Karlovy Vary':['Karlovy Vary'],
  'BK Mladá Boleslav':['Ml. Boleslav'],'HC Olomouc':['Olomouc'],'Rytíři Kladno':['Kladno'],
  'HC Oceláři Třinec':['Třinec'],'HC Vítkovice Ridera':['Vítkovice']
 },
 H2:{
  'Piráti Chomutov':['Chomutov'],'HC Baník Sokolov':['Sokolov'],'HC Dukla Jihlava':['Jihlava'],
  'HC Dynamo Pardubice B':['Pardubice'],'HC Frýdek-Místek':['Frýdek-Místek'],
  'HC Slavia Praha':['Slavia'],'HC Stadion Litoměřice':['Litoměřice'],
  'HC ZUBR Přerov':['Přerov'],'HC Tábor':['Tábor'],'RI Okna Berani Zlín':['Zlín'],
  'VHK ROBE Vsetín':['Vsetín'],'SK Horácká Slavia Třebíč':['Třebíč'],
  'AZ Havířov':['Havířov'],'SC Marimex Kolín':['Kolín']
 },
 H3:{
  'BK Havlíčkův Brod':['Havl. Brod'],'DRACI PARS ŠUMPERK':['Šumperk'],
  'HC Benátky n.J.':['Benátky n. Jiz.','Benátky nad Jizerou','Benatky nad Jizerou'],'HC Bobři Val. Meziříčí':['Val. Meziříčí','HC Bobři Valašské Meziříčí'],
  'HC Děčín':['Děčín'],'HC Kobra Praha':['Kobra Praha'],'HC Kopřivnice':['Kopřivnice'],
  'HC Milevsko 1934':['Milevsko','HC Milevsko 2010'],'HC Orli Znojmo':['Znojmo','Orli Znojmo'],'HC Příbram':['Příbram'],
  'HC RT TORAX PORUBA 2011':['Poruba','HC RT Torax Poruba'],'HC Slezan Opava s.r.o.':['Opava','Slezan Opava'],
  'HC SPARTAK Uherský Brod':['Uherský Brod','HC Spartak Uherský Brod'],'HC Stadion Cheb':['Cheb'],
  'HC Stadion Vrchlabí':['Vrchlabí','HC Vrchlabí'],'HHK Velké Meziříčí':['Velké Meziříčí'],
  'HK Kralupy n.Vltavou':['Kralupy'],'HK Kroměříž':['Kroměříž'],
  'HK Nový Jičín':['Nový Jičín'],'IHC Králové Písek':['Písek'],
  'LHK Jestřábi Prostějov':['Prostějov PRO','Jestřábi Prostějov'],
  'MOSTEČTÍ LVI':['Most','Mostečtí Lvi'],'SHKM Hodonín':['Hodonín','SHK Hodonín'],'SK Kadaň':['Kadaň','SK Trhači Kadaň'],
  'SK Prostějov 1913':['Prostějov PRS','Prostějov 1913'],
  'SKLH Žďár n. Sázavou':['Žďár n. Sázavou','Žďár nad Sázavou','Zdar Nad Sazavou'],
  'Slovan Ústí n.Labem':['Ústí nad Labem'],'TECHNIKA HOCKEY BRNO':['Technika Brno','VSK Technika Brno'],
  'Valašské Meziříčí':['Valasske Mezirici','Valašské Meziříčí']
 }
};
const hockeyFold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function hokejczEntries(league){
 return clubs.filter(c=>c.league===league).map(club=>{
  const index=clubs.indexOf(club);
  const variants=[club.name,...(aliases[index]||[]),...(hokejczShortNames[league]?.[club.name]||[])].filter(Boolean);
  return {club,variants:[...new Set(variants)].map(value=>({value,key:hockeyFold(value)})).filter(v=>v.key.length>=3)};
 });
}
function hokejczMatches(value,entries){
 const folded=hockeyFold(value);
 return entries.filter(entry=>entry.variants.some(v=>folded.includes(v.key)));
}
function hokejczPosition(entry,value){
 const folded=hockeyFold(value);
 return entry.variants.map(v=>({pos:folded.indexOf(v.key),value:v.value,key:v.key}))
  .filter(v=>v.pos>=0).sort((a,b)=>a.pos-b.pos||b.key.length-a.key.length)[0]||null;
}
function hokejczGames(doc,league){
 const entries=hokejczEntries(league),datePattern=/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/;
 const candidates=find(doc,n=>{
  if(!n?.tagName||n.tagName==='html'||n.tagName==='body')return false;
  const value=txt(n);
  return datePattern.test(value)&&hokejczMatches(value,entries).length===2;
 });
 candidates.sort((a,b)=>txt(a).length-txt(b).length);
 const out=new Map(),now=Date.now();
 for(const node of candidates){
  const value=txt(node),matched=hokejczMatches(value,entries);
  if(matched.length!==2)continue;
  const ordered=matched.map(entry=>({entry,position:hokejczPosition(entry,value)})).filter(x=>x.position);
  if(ordered.length!==2)continue;
  ordered.sort((a,b)=>a.position.pos-b.position.pos);
  const home=ordered[0].entry.club,away=ordered[1].entry.club;
  const dateMatch=value.match(/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}[^\d]{0,12}\d{1,2}:\d{2}/);
  if(!dateMatch)continue;
  const timestamp=dateParse(dateMatch[0]);
  if(!Number.isFinite(timestamp))continue;
  const statusText=hockeyFold(value);
  if(/odlozeno|zruseno|neodehraje se|kontumac/.test(statusText))continue;
  const isLive=liveFlag(node)||/\bzive\b/.test(statusText);
  const isFinished=finishedFlag(node)||/po prodl\.?|po prodlouzeni|po najezdech|\bkonec\b/.test(statusText);
  let score='';
  if(isLive||isFinished){
   const scoreText=value
    .replace(/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/g,' ')
    .replace(/\d{1,2}:\d{2}/g,' ')
    .replace(/\b[123]\.\s*(?:tr|tř|pr|př)\.?/gi,' ')
    .replace(/\b\d+\.\s*kolo\b/gi,' ')
    .replace(/\d{1,2}\s*:\s*\d{1,2}/g,' ');
   const numbers=[...scoreText.matchAll(/(?:^|\s)(\d{1,2})(?=\s|$)/g)].map(m=>Number(m[1]));
   if(numbers.length>=2)score=numbers[0]+':'+numbers[numbers.length-1];
  }
  const href=attr(byTag(node,'a')[0],'href');
  let url='https://www.hokej.cz'+(href&&href.startsWith('/')?href:'');
  if(!href)url=hokejczGamesUrl(league);
  const match=game(home.name,away.name,score,dateMatch[0],url,isLive,league,isFinished);
  if(!match)continue;
  match.sourceLabel='Hokej.cz';
  const key=[match.homeId,match.awayId,match.timestamp].join('|');
  const old=out.get(key);
  const priority={live:4,scheduled:3,unconfirmed:2,finished:1};
  if(!old||priority[match.status]>priority[old.status])out.set(key,match);
 }
 return [...out.values()].sort((a,b)=>a.timestamp-b.timestamp);
}

const livevysledkyPaths={H1:'tipsport-extraliga',H2:'maxa-liga',H3:'2-liga'};
function livevysledkyUrl(league,program=false){
 const path=livevysledkyPaths[league];
 if(!path)throw Error('Neznámá hokejová soutěž '+league);
 return 'https://www.livevysledky.cz/hokej/cesko/'+path+'/'+(program?'program/':'');
}
const monthWords={'ledna':1,'února':2,'unora':2,'března':3,'brezna':3,'dubna':4,'května':5,'kvetna':5,'června':6,'cervna':6,'července':7,'cervence':7,'srpna':8,'září':9,'zari':9,'října':10,'rijna':10,'listopadu':11,'prosince':12};
function livevysledkyTimestamp(value,context){
 const time=value.match(/\b(\d{1,2}):(\d{2})\b/)||context.match(/\b(\d{1,2}):(\d{2})\b/);
 if(!time)return null;
 const combined=value+' '+context;
 const full=combined.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
 let day,month,year;
 if(full){day=+full[1];month=+full[2];year=+full[3];}
 else{
  const numeric=combined.match(/(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?/);
  const word=combined.match(/(\d{1,2})\.\s*(ledna|února|unora|března|brezna|dubna|května|kvetna|června|cervna|července|cervence|srpna|září|zari|října|rijna|listopadu|prosince)/i);
  if(numeric){day=+numeric[1];month=+numeric[2];year=numeric[3]?+numeric[3]:null;}
  else if(word){day=+word[1];month=monthWords[word[2].toLocaleLowerCase('cs')]||monthWords[word[2].toLowerCase()];year=null;}
  else return null;
  if(!year){const current=new Date(),currentYear=current.getFullYear(),currentMonth=current.getMonth()+1;year=month<currentMonth?currentYear+1:currentYear;}
 }
 return pragueDate(year,month,day,+time[1],+time[2]);
}
function livevysledkyGames(doc,league,sourceUrl){
 const entries=hokejczEntries(league),candidates=find(doc,n=>{
  if(!n?.tagName||n.tagName==='html'||n.tagName==='body')return false;
  const value=txt(n);
  return /\b\d{1,2}:\d{2}\b/.test(value)&&hokejczMatches(value,entries).length===2;
 });
 candidates.sort((a,b)=>txt(a).length-txt(b).length);
 const out=new Map(),now=Date.now();
 for(const node of candidates){
  const value=txt(node),matched=hokejczMatches(value,entries);
  if(matched.length!==2)continue;
  const ordered=matched.map(entry=>({entry,position:hokejczPosition(entry,value)})).filter(x=>x.position);
  if(ordered.length!==2)continue;
  ordered.sort((a,b)=>a.position.pos-b.position.pos);
  const home=ordered[0].entry.club,away=ordered[1].entry.club;
  let context=value,parent=node.parentNode;
  for(let depth=0;parent&&depth<6;depth++,parent=parent.parentNode){
   const parentText=txt(parent);
   if(/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}|\d{1,2}\.\s*(?:ledna|února|unora|března|brezna|dubna|května|kvetna|června|cervna|července|cervence|srpna|září|zari|října|rijna|listopadu|prosince)/i.test(parentText)){context=parentText;break;}
  }
  const timestamp=livevysledkyTimestamp(value,context);
  if(!Number.isFinite(timestamp))continue;
  const statusText=hockeyFold(value);
  if(/odlozeno|zruseno|neodehraje se|kontumac/.test(statusText))continue;
  const isLive=liveFlag(node)||/\blive\b|\bzive\b/.test(statusText);
    const isFinished=finishedFlag(node)||/po prodl\.?|po prodlouzeni|po najezdech|\bkonec\b/.test(statusText);
  let score='';
  if(isLive||isFinished||timestamp<=now){
   const scoreText=value
    .replace(/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/g,' ')
    .replace(/\d{1,2}\.\s*\d{1,2}\.(?:\s*\d{4})?/g,' ')
    .replace(/\d{1,2}\.\s*(?:ledna|února|unora|března|brezna|dubna|května|kvetna|června|cervna|července|cervence|srpna|září|zari|října|rijna|listopadu|prosince)/gi,' ')
    .replace(/\d{1,2}:\d{2}/g,' ')
    .replace(/\b[123]\.\s*(?:tř|tr|př|pr)[^\s]*/gi,' ')
    .replace(/\b\d+\.\s*kolo\b/gi,' ');
   const numbers=[...scoreText.matchAll(/(?:^|\s)(\d{1,2})(?=\s|$)/g)].map(m=>Number(m[1]));
   if(numbers.length>=2)score=numbers[0]+':'+numbers[1];
  }
  const scoreMatch=score.match(/^(\d+):(\d+)$/);
  let status=isFinished?'finished':isLive?'live':timestamp>now?'scheduled':scoreMatch&&now-timestamp<=4*3600000?'live':scoreMatch?'finished':'unconfirmed';
  const href=attr(byTag(node,'a')[0],'href');
  const url=href?(href.startsWith('http')?href:'https://www.livevysledky.cz'+href):sourceUrl;
  const match={
   clubId:home.id,homeId:home.id,awayId:away.id,home:home.name,away:away.name,
   score:scoreMatch&&status!=='scheduled'?[+scoreMatch[1],+scoreMatch[2]]:null,status,timestamp,
   start:new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(timestamp),
   url,venueVerified:false,sourceLabel:'LiveVýsledky.cz'
  };
  const key=[match.homeId,match.awayId,match.timestamp].join('|');
  const old=out.get(key),priority={live:4,scheduled:3,unconfirmed:2,finished:1};
  if(!old||priority[match.status]>priority[old.status])out.set(key,match);
 }
 return [...out.values()].sort((a,b)=>a.timestamp-b.timestamp);
}

async function get(url){
 let r=await fetch(url,{headers:{'User-Agent':'SportovniAtlas/2.0','Cache-Control':'no-cache'},signal:AbortSignal.timeout(18000)});
 if(!r.ok)throw Error('HTTP '+r.status);return parse(await r.text());
}
async function getHokejcz(url,referer='https://www.hokej.cz/'){
 const r=await fetch(url,{
  headers:{
   'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
   'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
   'Accept-Language':'cs-CZ,cs;q=0.9,en-US;q=0.8,en;q=0.7',
   'Referer':referer,
   'Cache-Control':'no-cache'
  },
  signal:AbortSignal.timeout(18000)
 });
 if(!r.ok)throw Error('HTTP '+r.status);
 return parse(await r.text());
}
async function getJson(url){
 let r=await fetch(url,{headers:{'User-Agent':'SportovniAtlas/2.0','Accept':'application/json','Cache-Control':'no-cache'},signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r.json();
}
function hokejCzTable(doc){
 const result=[];
 for(const t of byTag(doc,'table')){
  const trs=byTag(t,'tr');
  const headers=byTag(trs[0],'th').map(txt).map(norm);
  const idx=(patterns,fallback)=>{const i=headers.findIndex(h=>patterns.some(p=>p.test(h)));return i>=0?i:fallback};
  const rankI=idx([/^(por|poř)/],0),teamI=idx([/klub|tym/],2),playedI=idx([/^z$|odehr/],3),scoreI=idx([/skore/],4),pointsI=idx([/^b(?: |$)|body|bodu/],5);
  for(const tr of trs.slice(1)){
   const cells=byTag(tr,'td').map(txt);
   if(cells.length<6)continue;
   const rank=Number(String(cells[rankI]||'').replace(/[^0-9]/g,'')),name=cells[teamI]||'';
   const played=Number(cells[playedI]),points=Number(cells[pointsI]);
   const score=String(cells[scoreI]||'').match(/(\d+)\s*[:–-]\s*(\d+)/);
   if(!rank||!name||!Number.isFinite(played)||!Number.isFinite(points)||!score)continue;
   const club=identify(name,'H1');
   result.push({rank,name,played,points,clubId:club?.id,stats:{score:score[0],goalsFor:Number(score[1]),goalsAgainst:Number(score[2])}});
  }
  if(result.length)return result;
 }
 return [];
}
function table(doc,league){
 if(league==='H1'){const rows=hokejCzTable(doc);if(rows.length)return rows;}
 let tables=byTag(doc,'table'),selected=league==='H3'?tables.filter(t=>has(t,'table-count')):[league[0]==='F'?tables.at(-1):tables.find(t=>has(t,'table-count'))].filter(Boolean);
 if(!selected.length)return [];
 let rows=selected.flatMap(t=>byTag(t,'tr')).map(r=>byTag(r,'td').map(txt)).filter(a=>a.length>=9),result=[];
 for(let a of rows){
  let football=league[0]==='F',name=football?a[3]||a[2]:a[1],played=football?(league==='F1'?a[4]:a[3]):a[2],points=football?(league==='F1'?a[11]:a[10]):a[8];
  // The second football site uses a shorter table layout.
  if(league==='F2'){name=a[2];played=a[3];points=a[10]}
  let rank=parseInt(a[0]),p=Number(points),z=Number(played);
  if(!name||!Number.isFinite(rank)||!Number.isFinite(p)||!Number.isFinite(z))continue;
  let c=identify(name,league);
  let stats=football?(league==='F1'?{wins:+a[5],draws:+a[6],losses:+a[7],goalsFor:+a[8],goalsAgainst:+a[9]}:{wins:+a[4],draws:+a[5],losses:+a[6],goalsFor:+a[7],goalsAgainst:+a[8]}):{wins:+a[3],overtimeWins:+a[4],overtimeLosses:+a[5],losses:+a[6],score:a[7]};
  result.push({rank,name,played:z,points:p,clubId:c?.id,stats});
 }
 return result;
}
function pragueDate(y,m,d,h,mi){
 let target=Date.UTC(y,m-1,d,h,mi),guess=target;
 for(let i=0;i<2;i++){
  let parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)).map(p=>[p.type,p.value]));
  let actual=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute);guess+=target-actual;
 }return guess;
}
function dateParse(s){
 let full=s.match(/(\d{2})\/(\d{2})\/(\d{4})[\s\S]*?(\d{1,2}):(\d{2})/);
 if(full)return pragueDate(+full[3],+full[2],+full[1],+full[4],+full[5]);
 let day=s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
 if(day)return pragueDate(+day[3],+day[2],+day[1],12,0);
 let m=s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})[^\d]*(\d{1,2}):(\d{2})/);
 if(m)return pragueDate(+m[3],+m[2],+m[1],+m[4],+m[5]);
 m=s.match(/(\d{2})\/(\d{2})\/(\d{2})[\s\S]*?(\d{1,2}):(\d{2})/);
 return m?pragueDate(2000+ +m[3],+m[2],+m[1],+m[4],+m[5]):null;
}
let hokejScoreboardPayloadCache=null,hokejScoreboardPayloadAt=0,hokejScoreboardPayloadPending=null;
async function hokejScoreboardPayloads(){
 if(hokejScoreboardPayloadCache&&Date.now()-hokejScoreboardPayloadAt<15000)return hokejScoreboardPayloadCache;
 if(hokejScoreboardPayloadPending)return hokejScoreboardPayloadPending;
 hokejScoreboardPayloadPending=(async()=>{
  const now=Date.now(),dates=[];
  for(let offset=-14;offset<12;offset++){
   const date=new Date(now+offset*86400000);
   dates.push(date.toISOString().slice(0,10));
  }
  const pages=await Promise.all(dates.map(async date=>{
   try{return await getJson('https://json.esports.cz/hokejcz/scoreboard/'+date+'.json')}
   catch{return null}
  }));
  return pages.filter(payload=>payload&&typeof payload==='object');
 })();
 try{
  hokejScoreboardPayloadCache=await hokejScoreboardPayloadPending;
  hokejScoreboardPayloadAt=Date.now();
  return hokejScoreboardPayloadCache;
 }finally{hokejScoreboardPayloadPending=null}
}
const hokejScoreboardCache=new Map(),hokejScoreboardCacheAt=new Map(),hokejScoreboardPending=new Map();
async function hokejScoreboardGames(league){
 if(hokejScoreboardCache.has(league)&&Date.now()-(hokejScoreboardCacheAt.get(league)||0)<15000)return hokejScoreboardCache.get(league);
 if(hokejScoreboardPending.has(league))return hokejScoreboardPending.get(league);
 const pending=(async()=>{
  const pages=await hokejScoreboardPayloads();
  const out=new Map();
  for(const payload of pages){
   if(!payload||typeof payload!=='object')continue;
   for(const competition of Object.values(payload)){
    for(const raw of competition?.matches||[]){
     const matchDate=String(raw.date||'').match(/^(\d{2})-(\d{2})-(\d{4})$/);
     const time=String(raw.time||'').match(/^(\d{1,2}):(\d{2})$/);
     const home=String(raw.home?.name||''),away=String(raw.visitor?.name||'');
     if(!matchDate||!time||!home||!away)continue;
     const timestamp=pragueDate(+matchDate[3],+matchDate[2],+matchDate[1],+time[1],+time[2]);
     const homeScore=Number(raw.score_home),awayScore=Number(raw.score_visitor);
     const hasScore=raw.score_home!==null&&raw.score_home!==undefined&&raw.score_visitor!==null&&raw.score_visitor!==undefined&&Number.isFinite(homeScore)&&Number.isFinite(awayScore);
     const statusText=String(raw.match_status||raw.match_actual_time_name||raw.status||'').toLocaleLowerCase('cs');
     const now=Date.now();
     const finished=/po z[aá]pase|konec|ukon[cč]en|finished|final/.test(statusText);
     const active=/prob[ií]h|tretin|třetin|p[aá]uza|přest[aá]vk|prest[aá]vk|intermission|break|overtime|prodlou|n[aá]jez|shootout|live/.test(statusText);
     // During an active game the scoreboard may report only a numeric status or
     // a localized intermission label. A recent started match with a score is live.
     const inPlayingWindow=timestamp<=now&&timestamp>=now-4*3600000&&hasScore;
     const status=finished||hasScore&&timestamp<now-4*3600000?'finished':active||inPlayingWindow?'live':timestamp>now?'scheduled':'unconfirmed';
     const homeClub=identify(home,league),awayClub=identify(away,league);
     if(!homeClub||!awayClub)continue;
     const item={
      id:String(raw.hokejcz_id||[home,away,timestamp].join('|')),
      home,away,homeId:homeClub?.id,awayId:awayClub?.id,
      homeCode:String(raw.home?.shortcut||''),awayCode:String(raw.visitor?.shortcut||''),
      score:hasScore?[homeScore,awayScore]:null,status,timestamp,
      start:new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(timestamp),
      url:'https://www.hokej.cz/tipsport-extraliga',venueVerified:false,
      sourceLabel:'Hokej.cz · oficiální scoreboard'
     };
     const key=[home.toLocaleLowerCase('cs'),away.toLocaleLowerCase('cs'),timestamp].join('|');
     out.set(key,item);
    }
   }
  }
  return [...out.values()].sort((a,b)=>a.timestamp-b.timestamp);
 })();
 hokejScoreboardPending.set(league,pending);
 try{
  const result=await pending;
  hokejScoreboardCache.set(league,result);
  hokejScoreboardCacheAt.set(league,Date.now());
  return result;
 }finally{hokejScoreboardPending.delete(league)}
}

function footballSchedule(doc){
 let out=[];
 for(let tr of byTag(doc,'tr').filter(n=>has(n,'game'))){
  let logos=byClass(tr,'logo').map(n=>attr(byTag(n,'img')[0],'alt')),home=logos[0],away=logos[1];
  let date=txt(byClass(tr,'date')[0])+' '+txt(byClass(tr,'time')[0]),sc=byClass(tr,'score')[0],link=attr(byTag(sc,'a')[0],'href');
  let g=game(home,away,txt(sc),date,'https://www.chanceliga.cz'+link,liveFlag(tr),'F1',finishedFlag(tr));
  if(g&&link)out.push(g);
 }return out;
}
function game(home,away,score,date,link,explicitLive,league,explicitFinished=false){
 let c=identify(home,league),ts=dateParse(date),sc=String(score||'').match(/(\d+)\s*[:–-]\s*(\d+)/);
 if(!c||!ts)return null;
 const elapsed=Date.now()-ts;
 // A score attached to a match that has already started is live unless the
 // source explicitly marks it as finished. This covers feeds that omit LIVE.
 let status=explicitFinished?'finished':explicitLive?'live':ts>Date.now()?'scheduled':sc&&elapsed>=0&&elapsed<=4*3600000?'live':sc&&elapsed>4*3600000?'finished':'unconfirmed',clock=/\d{1,2}:\d{2}/.test(date);
 return {clubId:c.id,homeId:c.id,awayId:identify(away,league)?.id,home,away,score:sc&&status!=='scheduled'?[+sc[1],+sc[2]]:null,status,timestamp:ts,start:new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',...(clock?{hour:'2-digit',minute:'2-digit'}:{})}).format(ts)+(clock?'':' · čas neurčen'),url:link,venueVerified:false};
}
function footballGames(doc,league){
 let out=[];
 if(league==='F1'){
  let bar=byClass(doc,'scoreboard-horizontal')[0];
  for(let li of byTag(bar,'li')){
   let teams=byClass(li,'team').map(n=>attr(byTag(n,'img')[0],'alt')),score=txt(byClass(li,'number')[0]),date=txt(byClass(li,'info-container')[0]);
   let link=attr(byTag(byClass(li,'number')[0],'a')[0],'href'),info=txt(byClass(li,'info-container')[0]);
   let g=game(teams[0],teams[1],score,date,'https://www.chanceliga.cz'+link,liveFlag(li),league,finishedFlag(li));if(g)out.push(g);
  }
 }else{
  for(let r of byTag(doc,'tr')){
   let h=byClass(r,'schedule_table__team--home')[0],a=byClass(r,'schedule_table__team--away')[0];if(!h||!a)continue;
   let name=n=>txt(byClass(n,'schedule_table__team__name')[0]),sc=byClass(r,'schedule_table__score__box')[0],date=txt(byClass(r,'schedule_table__date--full')[0]),link=attr(byTag(sc,'a')[0],'href');
   let g=game(name(h),name(a),txt(sc),date,'https://www.chnliga.cz'+link,liveFlag(r),league,finishedFlag(r));if(g)out.push(g);
  }
 }return out;
}
function hockeyGames(doc,league){
 let out=[];
 for(let n of byClass(doc,'game-item')){
  let h=byClass(n,'team-left')[0],a=byClass(n,'team-right')[0],home=txt(byTag(h,'h4')[0]),away=txt(byTag(a,'h4')[0]),x=txt(byClass(h,'score')[0]),y=txt(byClass(a,'score')[0]),date=txt(byTag(byClass(n,'game-info')[0],'small')[0]);
  let href=attr(byTag(n,'a')[0],'href')||attr(n,'href'),url=href?new URL(href,'https://ceskyhokej.cz').href:'';
  let g=game(home,away,/^\d+$/.test(x)&&/^\d+$/.test(y)?x+':'+y:'',date,url,liveFlag(n),league,finishedFlag(n));if(g)out.push(g);
 }
 if(out.length)return [...new Map(out.map(g=>[[g.home,g.away,g.timestamp].join('|'),g])).values()];

 // Newer Czech Hockey pages render schedule rows/cards with different class names.
 let teamEntries=clubs.filter(c=>c.league===league).map(c=>({names:[c.name,...(aliases[clubs.indexOf(c)]||[])]}));
 if(league==='H3')teamEntries.push(...secondLeagueTeams.map(name=>({names:[name]})));
 const matchedTeams=value=>{
  let normalized=norm(value),simplified=teamKey(value);
  return teamEntries.map(team=>({name:team.names.filter(name=>{let key=teamKey(name);return key.length>=5&&(normalized.includes(norm(name))||simplified.includes(key));}).sort((a,b)=>b.length-a.length)[0]})).filter(x=>x.name);
 };
 const isMatchNode=n=>{
  if(!n?.tagName)return false;
  let value=txt(n);
  if(!/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/.test(value))return false;
  return matchedTeams(value).length===2;
 };
 let candidates=find(doc,n=>n.tagName&&(/game|match|fixture|schedule|event/i.test(attr(n,'class'))||n.tagName==='tr')).filter(isMatchNode);
 if(!candidates.length)candidates=find(doc,n=>n.tagName&&n.tagName!=='html'&&n.tagName!=='body'&&isMatchNode(n));
 let seen=new Set();
 for(let n of candidates){
  let value=txt(n),matched=matchedTeams(value);
  if(matched.length!==2)continue;
  let low=value.toLocaleLowerCase('cs'),positions=matched.map(x=>({name:x.name,pos:low.indexOf(x.name.toLocaleLowerCase('cs'))})).sort((a,b)=>a.pos-b.pos);
  let home=positions[0].name,away=positions[1].name;
  let dateMatch=value.match(/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}(?:[^\d]+\d{1,2}:\d{2})?/);
  if(!dateMatch)continue;
  let date=dateMatch[0],cells=byTag(n,'td').map(txt),score=cells.find(x=>/^\d{1,2}\s*[:–-]\s*\d{1,2}$/.test(x))||'';
  if(!score){
   let beforeDate=value.slice(0,dateMatch.index),rest=beforeDate;
   for(let name of [home,away].sort((a,b)=>b.length-a.length)){
    let escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    rest=rest.replace(new RegExp(escaped,'ig'),' ');
   }
   let numbers=rest.match(/\b\d{1,2}\b/g)||[];
   if(numbers.length>=2)score=numbers.slice(0,2).join(':');
  }
  let href=attr(byTag(n,'a')[0],'href'),url=href?new URL(href,'https://ceskyhokej.cz').href:'';
  let g=game(home,away,score,date,url,liveFlag(n),league);
  if(!g)continue;
  let key=[g.home,g.away,g.timestamp].join('|');if(seen.has(key))continue;seen.add(key);out.push(g);
 }
 return out;
}
async function confirmVenue(g){
 if(g.status!=='live')return;
 try{
  let d=await get(g.url),text=txt(d),c=clubs.find(c=>c.id===g.clubId);if(!c)return;
  let venueFields=[...text.matchAll(/(?:stadion|místo konání|hrací plocha)\s*:\s*([^•|]{4,90})/gi)].map(m=>norm(m[1]));
  let alternatives=[c.venue];
  if(c.id==='club-0')alternatives.push('Stadion Sparty na Letné','epet arena');
  if(c.id==='club-17')alternatives=['Seifertova ulice','stadion Viktoria Žižkov'];
  if(c.id==='club-28')alternatives.push('Městský stadion Ostrava Vítkovice');
  if(alternatives.some(v=>norm(v).length>5&&venueFields.some(field=>field.includes(norm(v)))))g.venueVerified=true;
 }catch{}
}
const cache={};
function buildSnapshot(){
 let now=Date.now();
 let standings={},matches={},tables={},status={},fixtures={};
 for(let [league,e] of Object.entries(cache)){
  status[league]={tableFetchedAt:e.tableAt||null,gamesFetchedAt:e.gameAt||null,available:!e.tableError&&!e.gameError&&!!e.tableAt&&!!e.gameAt,tableSource:e.tableSource||null,gamesSource:e.gameSource||null,tableError:e.tableErrorMessage||null,gameError:e.gameErrorMessage||null};
  tables[league]=e.table||[];
  for(let r of tables[league])if(r.clubId)standings[r.clubId]=r;
  fixtures[league]=e.games||[];
  // Keep the last successful matches visible if a background refresh fails.
  for(let g of e.games){
   let ids=[g.homeId||g.clubId,g.awayId].filter(Boolean),pri={live:4,scheduled:3,unconfirmed:2,finished:1};
   for(let id of ids){let old=matches[id];if(!old||pri[g.status]>pri[old.status]||pri[g.status]===pri[old.status]&&(g.status==='scheduled'?g.timestamp<old.timestamp:g.timestamp>old.timestamp))matches[id]=g;}
  }
 }
 return {mode:'official',standings,matches,tables,fixtures,status,sources,checkedAt:now};
}
export function officialSnapshot(){return buildSnapshot();}
export async function officialState(){
 let now=Date.now();
 await Promise.all(Object.entries(sources).map(async([league,urls])=>{
  let entry=cache[league]??={table:[],games:[],tableAt:0,gameAt:0};cache[league]=entry;
  if(now-entry.tableAt>300000){
   let lastError=null,loaded=false;
   try{let rows=table(await get(urls.table),league);if(!rows.length)throw Error('Prázdná tabulka');entry.table=rows;entry.tableAt=now;entry.tableError=false;entry.tableSource=league[0]==='H'?'Český hokej':'oficiální zdroj';loaded=true}
   catch(error){lastError=error}
   if(!loaded){entry.tableAt=now;entry.tableError=true;entry.tableErrorMessage=lastError?.message||'Tabulku se nepodařilo načíst'}
  }
  let gameRefresh=league==='H1'?20000:league[0]==='H'?30000:15000;
  if(now-entry.gameAt>gameRefresh)try{
   let games=[],gameSource=null,lastGameError=null;
   if(league[0]==='H'){
    try{
     const overviewUrl=livevysledkyUrl(league,false),programUrl=livevysledkyUrl(league,true);
     const [overviewDoc,programDoc]=await Promise.all([
      getHokejcz(overviewUrl,'https://www.livevysledky.cz/hokej/'),
      getHokejcz(programUrl,'https://www.livevysledky.cz/hokej/')
     ]);
     const overview=livevysledkyGames(overviewDoc,league,overviewUrl);
     const program=livevysledkyGames(programDoc,league,programUrl);
     const priority={live:4,finished:3,scheduled:2,unconfirmed:1},merged=new Map();
     for(const match of [...program,...overview]){
      const key=[match.homeId,match.awayId,match.timestamp].join('|'),old=merged.get(key);
      if(!old||priority[match.status]>priority[old.status])merged.set(key,match);
     }
     games=[...merged.values()];
     const minimum={H1:5,H2:5,H3:5}[league]||1;
     if(games.length<minimum)throw Error('LiveVýsledky.cz vrátilo pouze '+games.length+' rozpoznatelných zápasů');
     gameSource='LiveVýsledky.cz';
    }catch(error){lastGameError=error;console.warn('[hockey-feed] '+league+' LiveVýsledky.cz: '+(error?.message||error))}
    if(!gameSource)try{
     games=hokejczGames(await getHokejcz(hokejczGamesUrl(league)),league);
     const minimum={H1:5,H2:5,H3:10}[league]||1;
     if(games.length<minimum)throw Error('Hokej.cz vrátil pouze '+games.length+' rozpoznatelných zápasů');
     gameSource='Hokej.cz';
    }catch(error){lastGameError=error;console.warn('[hockey-feed] '+league+' Hokej.cz: '+(error?.message||error))}
    if(!gameSource)try{
     const d=await get(urls.games);
     const modern=hokejczGames(d,league),legacy=hockeyGames(d,league);
     const merged=new Map([...legacy,...modern].map(g=>[[g.homeId||g.clubId||g.home,g.awayId||g.away,g.timestamp].join('|'),g]));
     games=[...merged.values()];
     if(games.length<({H1:5,H2:5,H3:10}[league]||1))throw Error('Český hokej nevrátil dostatek rozpoznatelných zápasů');
     gameSource='Český hokej';
    }catch(error){lastGameError=error;console.warn('[hockey-feed] '+league+' Český hokej: '+(error?.message||error))}
   }else{
    try{const d=await get(urls.games);games=footballGames(d,league);if(!games.length)throw Error('Oficiální svaz nevrátil rozpoznatelné zápasy');gameSource='oficiální zdroj'}
    catch(error){lastGameError=error}
   }
   if(!gameSource)throw lastGameError||Error('Rozpis se nepodařilo načíst');
   games=games.filter(g=>g&&g.home&&g.away&&Number.isFinite(g.timestamp));
   // Czech Hockey uses the same paginated game-list widget for the senior leagues.
   // Load later pages as well; otherwise the first page can leave the season stuck
   // on its opening September rounds.
   if(league[0]==='H'&&gameSource==='Český hokej'&&(urls.games.includes('ceskyhokej.cz')||urls.games.includes('czehockey.cz'))){
    let extra=[],lastPage=league==='H3'?8:6;
    const fixtureKey=g=>[g.homeId||g.clubId||g.home,g.awayId||g.away,g.timestamp].join('|');
    const seen=new Set(games.map(fixtureKey));
    for(let first=2;first<=lastPage;first+=4){
     let count=Math.min(4,lastPage-first+1);
     let batch=await Promise.all(Array.from({length:count},async(_,i)=>{
      let u=new URL(urls.games);
      u.searchParams.set('gameListWidget-page',String(first+i));
      try{return hokejczGames(await get(u.href),league)}catch{return []}
     }));
     let fresh=batch.flat().filter(g=>{
      let key=fixtureKey(g);
      if(seen.has(key))return false;
      seen.add(key);return true;
     });
     // Stop if the source ignores pagination and repeats already loaded matches.
     if(!fresh.length)break;
     extra.push(...fresh);
    }
    let merged=new Map([...games,...extra].map(g=>[fixtureKey(g),g]));
    games=[...merged.values()];
   }
   if(league==='F1'){
    if(!entry.scheduleAt||now-entry.scheduleAt>60000)try{
     let year=new Date().getFullYear()+(new Date().getMonth()>=6?1:0);
     entry.schedule=footballSchedule(await get('https://www.chanceliga.cz/rozpis-zapasu/'+year+'?id_stage=1&month=0&round=18&type=2'));entry.scheduleAt=now;
    }catch{}
    let byUrl=new Map((entry.schedule||[]).map(g=>[g.url,g]));
    for(let g of games)if(g.status==='live'||!byUrl.has(g.url))byUrl.set(g.url,g);
    games=[...byUrl.values()];
   }
   entry.games=games;entry.gameAt=now;entry.gameError=false;entry.gameSource=gameSource;
   if(league[0]==='H')console.log('[hockey-feed] '+league+' '+gameSource+': '+games.length+' matches, '+games.filter(g=>g.status==='live').length+' live, '+games.filter(g=>g.status==='scheduled'&&g.timestamp>Date.now()).length+' upcoming');
   // Venue verification is secondary: never delay standings and match data for it.
   const liveGames=games.filter(g=>g.status==='live');
   if(liveGames.length)Promise.all(liveGames.map(confirmVenue)).then(()=>{entry.games=games;}).catch(()=>{});
  }catch(error){entry.gameAt=now;entry.gameError=true;entry.gameErrorMessage=error?.message||String(error)}
 }));
 return buildSnapshot();
}
export const testParsers={table,footballGames,footballSchedule,hockeyGames,hokejCzTable,hokejScoreboardGames};
