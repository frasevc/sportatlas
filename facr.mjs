import {createRequire} from 'node:module';const require=createRequire(import.meta.url);const {parse}=require('./vendor/parse5');
const at=(n,k)=>n?.attrs?.find(x=>x.name===k)?.value||'';
const tx=n=>['script','style'].includes(n?.tagName)?'':(n?.value||(n?.childNodes||[]).map(tx).join('')).replace(/\s+/g,' ').trim();
const find=(n,p)=>{let a=[];function visit(x){if(!x)return;if(p(x))a.push(x);for(let y of x.childNodes||[])visit(y)}visit(n);return a};
const cl=(n,c)=>at(n,'class').split(/\s+/).includes(c);
const cls=(n,c)=>find(n,x=>cl(x,c));
function timestamp(s){
 let m=s.match(/(\d{2})\.(\d{2})\.(\d{4})\s*(\d{1,2}):(\d{2})/);if(!m)return null;
 let target=Date.UTC(+m[3],+m[2]-1,+m[1],+m[4],+m[5]),guess=target;
 for(let i=0;i<2;i++){let p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)).map(x=>[x.type,x.value]));guess+=target-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)}return guess;
}
export async function getFacr(url){
 let u=new URL(url);if(u.origin!=='https://is.fotbal.cz'||!/^\/public\/souteze\/souteze-(detail|tabulky)\/$/.test(u.pathname)||!/^[-a-f0-9]{36}$/.test(u.searchParams.get('req')||''))throw Error('Neplatný zdroj');
 let r=await fetch(u,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'SportovniAtlas/3.0'}});if(!r.ok||r.redirected||new URL(r.url).pathname!==u.pathname)throw Error('FAČR detail není veřejně dostupný');let doc=parse(await r.text());if(!cls(doc,u.pathname.includes('tabulky')?'vysledky-tabulky':'utkani-list').length)throw Error('FAČR neposkytla data');return doc;
}
export function parseFixtures(doc){
 let games=[];
 for(let tr of cls(doc,'utkani-radek')){
  let teams=cls(tr,'tym').map(n=>({name:tx(cls(n,'tym-nazev')[0]),code:tx(cls(n,'tym-cislo')[0])}));
  let date=tx(cls(tr,'col-datum')[0]),ts=timestamp(date),score=tx(cls(tr,'col-vysledek')[0]),s=score.match(/^(\d+)\s*[:–-]\s*(\d+)$/),state=tx(cls(tr,'col-akce')[0]);
  if(teams.length!==2||!ts||!teams.every(t=>/^\d+$/.test(t.code)))continue;
  let status=/odlož|zruš|kontumac/i.test(state)?'unconfirmed':/ukončen|konec/i.test(state)&&s?'finished':/právě|probíhá|živě|live/i.test(state)&&s?'live':ts>Date.now()?'scheduled':'unconfirmed';
  let report=find(tr,n=>n.tagName==='a'&&at(n,'href').includes('zapis-o-utkani-report'))[0],href=at(report,'href');
  games.push({home:teams[0].name,away:teams[1].name,homeCode:teams[0].code,awayCode:teams[1].code,homeId:'facr-'+teams[0].code,awayId:'facr-'+teams[1].code,score:s?[+s[1],+s[2]]:null,status,timestamp:ts,start:new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(ts),venue:tx(cls(tr,'col-hriste')[0]),url:href?new URL(href,'https://is.fotbal.cz').href:null,venueVerified:!!tx(cls(tr,'col-hriste')[0])});
 }return games;
}
export function parseTable(doc){
 let table=cls(doc,'vysledky-tabulky').at(-1);if(!table)return [];
 return find(table,n=>n.tagName==='tr').flatMap(tr=>{
  let cell=find(tr,n=>n.tagName==='td'),by=c=>tx(cell.find(n=>cl(n,c))),rank=+by('tab-item-cislo'),name=by('tab-item-druzstvo'),played=+by('tab-item-zapasu'),points=+by('tab-item-body');
  if(!rank||!name)return [];let link=find(cell.find(n=>cl(n,'tab-item-druzstvo')),n=>n.tagName==='a')[0];
  return [{rank,name,played,points,stats:{score:by('tab-item-skore')},teamUrl:at(link,'href')}];
 });
}
// Follow the public pagination controls when the competition page is available.
async function fixturePages(url){
 let u=new URL(url);if(u.origin!=='https://is.fotbal.cz'||u.pathname!=='/public/souteze/souteze-detail/')throw Error('Neplatný zdroj');
 let cookies=new Map();
 function store(r){for(let v of r.headers.getSetCookie()){let [k,...a]=v.split(';')[0].split('=');cookies.set(k,a.join('='))}}
 let r=await fetch(u,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'SportovniAtlas/3.0'}});store(r);
 if(!r.ok||r.redirected)throw Error('FAČR detail není veřejně dostupný');
 let d=parse(await r.text()),games=[],seen=new Set();
 async function post(target){
  let form=new URLSearchParams();for(let n of find(d,n=>n.tagName==='input'&&at(n,'type')==='hidden'))form.set(at(n,'name'),at(n,'value'));
  form.set('__EVENTTARGET',target);form.set('__EVENTARGUMENT','');await new Promise(resolve=>setTimeout(resolve,500));
  let response=await fetch(u,{method:'POST',headers:{cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'content-type':'application/x-www-form-urlencoded'},body:form,signal:AbortSignal.timeout(20000)});store(response);
  if(!response.ok||response.redirected)throw Error('Stránka FAČR není dostupná');d=parse(await response.text());
 }
 async function collectPages(resultMode=false){
  for(let page=1;page<=20;page++){
   if(!cls(d,'utkani-list').length)throw Error('FAČR neposkytla rozpis');
   let rows=parseFixtures(d);if(resultMode)for(let row of rows)if(row.score&&row.status==='unconfirmed'&&row.timestamp<Date.now()-14400000)row.status='finished';
   let key=rows.map(x=>x.url||x.homeId+x.timestamp).join('|');if(!rows.length||seen.has(key))break;seen.add(key);games.push(...rows);
   let link=find(d,n=>n.tagName==='a'&&tx(n)===String(page+1)&&at(n,'href').includes('rptStranky'))[0];
   let target=at(link,'href').match(/__doPostBack\('([^']+)'/)?.[1];if(!target)break;
   await post(target);
  }
 }
 await collectPages();
 let results=find(d,n=>n.tagName==='a'&&at(n,'href').includes('btnVysledky'))[0];
 let target=at(results,'href').match(/__doPostBack\('([^']+)'/)?.[1];
 if(target)try{await post(target);await collectPages(true)}catch{}
 return [...new Map(games.map(g=>[g.url||g.homeId+'|'+g.timestamp,g])).values()];
}
const cache=new Map();
export async function facrState(competition){
 let old=cache.get(competition.id),now=Date.now();
 if(old?.pending)return old.pending;
 let near=old?.value?.fixtures?.some(m=>m.timestamp>=now-14400000&&m.timestamp<=now+300000);
 if(old&&now-old.at<(old.value?.error?300000:near?15000:60000))return old.value;
 let pending=(async()=>{
  let [g,t]=await Promise.all([fixturePages(competition.url),getFacr(competition.table)]),fixtures=g,rows=parseTable(t);
  let normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  let names=new Map();for(let m of fixtures){names.set(normalize(m.home),m.homeId);names.set(normalize(m.away),m.awayId)}
  for(let r of rows)r.clubId=names.get(normalize(r.name));
  return {id:competition.id,fixtures,rows,checkedAt:Date.now(),source:competition.table};
 })();cache.set(competition.id,{pending});
 try{let value=await pending;cache.set(competition.id,{at:Date.now(),value});return value}catch(e){let value={id:competition.id,error:true,rows:[],fixtures:[],checkedAt:Date.now()};cache.set(competition.id,{at:Date.now(),value});return value}
}
