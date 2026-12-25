import {createRequire} from 'node:module';import {readFile} from 'node:fs/promises';const require=createRequire(import.meta.url);const {parse}=require('./vendor/parse5');
const catalog=JSON.parse(await readFile(new URL('./regional.json',import.meta.url),'utf8'));
const attr=(n,k)=>n?.attrs?.find(a=>a.name===k)?.value||'';
function find(n,p){let a=[];function visit(x){if(p(x))a.push(x);for(let y of x.childNodes||[])visit(y)}if(n)visit(n);return a}
function txt(n){return (n?.value||(n?.childNodes||[]).map(txt).join('')).replace(/\s+/g,' ').trim()}
const cls=(n,c)=>find(n,x=>attr(x,'class').split(/\s+/).includes(c));
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
async function get(url){let r=await fetch(url,{headers:{'User-Agent':'SportovniAtlas/2.1','Cache-Control':'no-cache'},signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error('HTTP '+r.status);return parse(await r.text())}
function time(s){let m=s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})[^\d]*(\d{1,2}):(\d{2})/);if(!m)return null;
 let target=Date.UTC(+m[3],+m[2]-1,+m[1],+m[4],+m[5]),guess=target;
 for(let i=0;i<2;i++){let p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)).map(x=>[x.type,x.value]));guess+=target-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)}return guess;
}
const cache=new Map();
export async function regionalState(id){
 let l=catalog[id];if(!l)return null;
 let old=cache.get(id);if(old&&Date.now()-old.at<15000)return old.value;
 if(old?.pending)return old.pending;
 let pending=(async()=>{
  let [tableDoc,gameDoc]=id.startsWith('J')?await get(l.source).then(d=>[d,d]):await Promise.all([get(l.source),get(l.games)]),rows=[],fixtures=[];
  if(id.startsWith('J')){
   let sel=find(tableDoc,n=>n.tagName==='select'&&attr(n,'name')==='competition')[0],chosen=find(sel,n=>n.tagName==='option'&&n.attrs?.some(a=>a.name==='selected'))[0];
   if('J'+attr(chosen,'value')!==id)throw Error('Zdroj vrátil jinou soutěž');
  }
  let table=find(tableDoc,n=>n.tagName==='table'&&attr(n,'class').split(/\s+/).includes(id==='M'?'tabulka':id.startsWith('J')?'table':'table-count'))[0];
  if(!table)throw Error('Tabulka není dostupná');
  let club=name=>l.clubs.find(c=>norm(c.name)===norm(name));
  for(let tr of find(table,n=>n.tagName==='tr')){
   let a=find(tr,n=>n.tagName==='td').map(txt);if(!/^\d+\.?$/.test(a[0]||''))continue;
   let name=id==='M'?a[2]:a[1],c=club(name),played=id==='M'?a[3]:a[2],points=id==='M'?a[8]:id.startsWith('J')?a[7]:a.at(-1),score=id==='M'?a[7]:id.startsWith('J')?a[6]:a.at(-2);
   if(name&&Number.isFinite(+points))rows.push({rank:parseInt(a[0]),name,clubId:c?.id,played:+played,points:+points,stats:{score}});
  }
  let add=(home,away,score,date,url,live=false)=>{
   let h=club(home),a=club(away),ts=time(date),sc=score?.match(/^(\d+)\s*[:–-]\s*(\d+)$/);if(!ts||!h&&!a)return;
   let status=live&&sc?'live':ts>Date.now()?'scheduled':sc&&Date.now()-ts>14400000?'finished':'unconfirmed';
   fixtures.push({clubId:h?.id,homeId:h?.id,awayId:a?.id,home,away,score:sc&&status!=='scheduled'?[+sc[1],+sc[2]]:null,status,timestamp:ts,start:new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(ts),url,venueVerified:false});
  };
  if(id.startsWith('J')){
   for(let n of cls(gameDoc,'games__row')){
    let teams=cls(n,'games__team').map(txt),score=txt(cls(n,'games__result')[0]),date=txt(cls(n,'col-lg-3')[0]),a=find(n,x=>x.tagName==='a'&&/^\/game\/detail\/\d+$/.test(attr(x,'href')))[0];
    if(teams.length===2&&a)add(teams[0],teams[1],score,date,'https://www.jihoceskyfotbal.cz'+attr(a,'href'),/\bLIVE\b|právě se hraje/i.test(txt(n)));
   }
  }else if(id==='M'){
   for(let tr of find(gameDoc,n=>n.tagName==='tr')){let a=find(tr,n=>n.tagName==='td').map(txt),link=find(tr,n=>n.tagName==='a'&&/^\/zapas\/\d+$/.test(attr(n,'href')))[0];if(a.length<6||!link)continue;add(a[1],a[5],a[3],a[0],'https://www.msfl.cz'+attr(link,'href'),/\bLIVE\b|právě se hraje/i.test(txt(tr)))}
  }else{
   for(let n of cls(gameDoc,'game-item')){
    let h=cls(n,'team-left')[0],a=cls(n,'team-right')[0],name=x=>txt(find(x,y=>y.tagName==='h4')[0]),x=txt(cls(h,'score')[0]),y=txt(cls(a,'score')[0]),date=txt(find(cls(n,'game-info')[0],z=>z.tagName==='small')[0]);
    add(name(h),name(a),/^\d+$/.test(x)&&/^\d+$/.test(y)?x+':'+y:'',date,'https://www.czehockey.cz'+attr(n,'href'),/\bLIVE\b|právě se hraje/i.test(txt(n)));
   }
  }
  await Promise.all(fixtures.filter(m=>m.status==='live'&&m.homeId).map(async m=>{
   let c=l.clubs.find(c=>c.id===m.homeId);if(!c?.location?.coord)return;
   try{let d=await matchDetail(m.url),name=norm(c.location.label||c.venue).replace(/[^a-z0-9]/g,''),text=norm(d?.venue).replace(/[^a-z0-9]/g,'');m.venueVerified=!!name&&name.length>5&&text.includes(name)}catch{}
  }));
  return {id,rows,fixtures,checkedAt:Date.now(),source:l.source};
 })();
 cache.set(id,{pending});
 try{let value=await pending;cache.set(id,{at:Date.now(),value});return value}catch(e){cache.delete(id);throw e}
}
export function regionalSnapshot(){
 return Object.fromEntries([...cache].filter(([,e])=>e.value&&Date.now()-e.at<150000).map(([id,e])=>[id,e.value]));
}
export const regionalIds=Object.keys(catalog);

const detailCache=new Map();
export async function matchDetail(url){
 let u;try{u=new URL(url)}catch{return null}
 let allowed=(['www.chanceliga.cz','www.chnliga.cz','www.msfl.cz'].includes(u.hostname)&&/^\/zapas\/\d+(?:-[a-z0-9-]+)?\/?$/.test(u.pathname))||(['www.czehockey.cz','www.jihoceskyfotbal.cz'].includes(u.hostname)&&/^\/game\/detail\/\d+\/?$/.test(u.pathname));
 if(u.protocol!=='https:'||!allowed)return null;
 let key=u.href,old=detailCache.get(key);if(old&&Date.now()-old.at<60000)return old.value;
 let doc=await get(key),text=txt(doc),venue=text.match(/(?:stadion|místo konání|hrací plocha)\s*:\s*([^•|]{4,80})/i)?.[1]?.split(/Diváci|Rozhodčí|SESTŘIH/i)[0]?.trim();
 if(!venue&&u.hostname==='www.msfl.cz'){
  let cell=find(doc,n=>n.tagName==='td'&&/stadion.*diváků/i.test(txt(n)))[0];venue=cell?txt(cell).match(/(Stadion[^()]{3,70})\s*\(/i)?.[1]?.trim():null;
 }
 let ticket=null;
 for(let a of find(doc,n=>n.tagName==='a'&&/vstupenky|tickets/i.test(txt(n)))){
  try{let link=new URL(attr(a,'href'),key);if(link.protocol==='https:'&&link.hostname!==u.hostname&&/\d/.test(link.pathname)&&/ticket|vstupenk|event|match/i.test(link.href)){ticket=link.href;break}}catch{}
 }
 let value={venue:venue||null,ticket};detailCache.set(key,{at:Date.now(),value});return value;
}
