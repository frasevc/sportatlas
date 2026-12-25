import {createRequire} from 'node:module';import{clubs}from'./data.js';const require=createRequire(import.meta.url),{parse}=require('./vendor/parse5');
const urls=[
 ['Liga mistrů','https://www.uefa.com/uefachampionsleague/news/02a8-2174c9e9019d-f909a77bd77a-1000--champions-league-league-phase-fixtures-and-results/'],
 ['Evropská liga','https://www.uefa.com/uefaeuropaleague/news/02a8-2174cafa5bb6-82bbc20c9b92-1000--2026-27-europa-league-all-the-league-phase-fixtures-and-results/'],
 ['Konferenční liga','https://www.uefa.com/uefaconferenceleague/news/02a8-2174cb200f25-b94693ddff4e-1000--2026-27-conference-league-all-league-phase-results/']
];
const at=(n,k)=>n?.attrs?.find(x=>x.name===k)?.value||'',tx=n=>['style','script'].includes(n?.tagName)?'':(n?.value||(n?.childNodes||[]).map(tx).join('')).replace(/\s+/g,' ').trim();
function find(n,p){let a=[];function v(x){if(!x)return;if(p(x))a.push(x);for(let y of x.childNodes||[])v(y)}v(n);return a}
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const aliases={'AC Sparta Praha':['Sparta Praha'],'SK Slavia Praha':['Slavia Praha'],'FC Viktoria Plzeň':['Viktoria Plzeň'],'FK Jablonec':['Jablonec'],'FC Baník Ostrava':['Baník Ostrava'],'SK Sigma Olomouc':['Sigma Olomouc'],'FC Zbrojovka Brno':['Zbrojovka Brno']};
function club(s){return clubs.find(c=>c.sport==='football'&&[c.name,...aliases[c.name]||[]].some(n=>norm(n)===norm(s)))}
function stamp(day,clock){let m=day.match(/(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})/);if(!m)return null;
 let date=new Date(m[2]+' '+m[1]+', '+m[3]+' 12:00 UTC'),[h,min]=clock.split(':').map(Number),target=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),h,min),guess=target;
 for(let i=0;i<2;i++){let p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)).map(x=>[x.type,x.value]));guess+=target-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)}return guess;
}
let cache=[],atTime=0;
export async function european(){
 if(Date.now()-atTime<600000)return cache;
 let all=[];
 await Promise.all(urls.map(async([league,url])=>{try{
 let r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)return;let d=parse(await r.text());
 for(let p of find(d,n=>n.tagName==='p')){
  let day='';for(let [i,n] of (p.childNodes||[]).entries()){
   if(n.tagName==='b'&&/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) / .test(tx(n))){day=tx(n);continue}
   if(n.tagName!=='a'||!day)continue;let label=tx(n),m=label.match(/^(.+?) vs (.+)$/),sc=label.match(/^(.+?) (\d+)-(\d+) (.+)$/);
   if(!m&&!sc)continue;let home=m?m[1]:sc[1],away=m?m[2]:sc[4],h=club(home),a=club(away);if(!h&&!a)continue;
   let clock=tx(p.childNodes[i+1]).match(/\((\d{1,2}:\d{2})\)/)?.[1]||'21:00',ts=stamp(day,clock),link=at(n,'href');
   if(!ts||!link.startsWith('https://www.uefa.com/'))continue;
   all.push({home,away,homeId:h?.id,awayId:a?.id,score:sc?[+sc[2],+sc[3]]:null,status:sc?(ts<Date.now()-14400000?'finished':'unconfirmed'):'scheduled',timestamp:ts,start:new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(ts),url:link,competition:league,venueVerified:false});
  }
 }
 }catch{}}));cache=all;atTime=Date.now();return cache;
}
