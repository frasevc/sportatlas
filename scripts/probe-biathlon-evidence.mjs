import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {parse}=require('../vendor/parse5');
const base='https://evidence.biatlon.cz/';
const headers={'User-Agent':'Sportatlas public-source compatibility check/1.0','Accept':'text/html,application/javascript,*/*'};
const get=async url=>{const r=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});const body=await r.text();if(!r.ok)throw Error(url+' HTTP '+r.status);return {url:r.url,body};};
const html=await get(base);
const doc=parse(html.body);
const scripts=[];
function walk(n){if(!n)return;if(n.tagName==='script'){const src=n.attrs?.find(a=>a.name==='src')?.value;if(src)scripts.push(new URL(src,html.url).href)}for(const c of n.childNodes||[])walk(c)}
walk(doc);
const out={page:html.url,htmlLength:html.body.length,scripts:[],apiCandidates:[]};
for(const url of scripts){
 try{
  const {body}=await get(url);
  const candidates=[...new Set(body.split(/[\\s"'<>]+/).filter(x=>x.startsWith('http://')||x.startsWith('https://')||['/api','/graphql','/rest','/soutez','/event','/result'].some(prefix=>x.startsWith(prefix))))].map(x=>x.slice(0,200));
  const contexts=[];
  for(const keyword of ['api/','/api','graphql','baseURL','baseUrl','fetch(','axios','soutez','events','event/','result','/public/','/v1/','yn=','sD(','/udalosti','/zavod','/vysledky','/rankings']){
   let from=0,count=0,index;
   while((index=body.toLowerCase().indexOf(keyword.toLowerCase(),from))>=0&&count<8){
    contexts.push({keyword,context:body.slice(Math.max(0,index-180),Math.min(body.length,index+320))});
    from=index+keyword.length;count++;
   }
  }
  const apiCalls=[];let apiFrom=0,apiIndex;
  while((apiIndex=body.indexOf('sD(',apiFrom))>=0&&apiCalls.length<120){apiCalls.push(body.slice(Math.max(0,apiIndex-160),Math.min(body.length,apiIndex+320)));apiFrom=apiIndex+3;}
  const quoted=[...body.matchAll(/["'`][^"'\`]{1,120}["'`]/g)].map(m=>m[0]).filter(x=>/event|race|result|ranking|competition|club|calendar|soutez|zavod|vysled|rank|season|standing/i.test(x));
  out.scripts.push({url,length:body.length,candidates:candidates.slice(0,60),contexts:contexts.slice(0,120),apiCalls,routeStrings:[...new Set(quoted)].slice(0,300)});
  out.apiCandidates.push(...candidates.map(value=>({script:url,value})));
 }catch(error){out.scripts.push({url,error:error.message})}
}
const urls=[];
out.htmlUrls=urls.slice(0,60);
console.log(JSON.stringify(out,null,2));

for(const path of [
 'race/list?start=0&rows=100',
 'race/count',
 'event/list?start=0&rows=100',
 'event/count',
 'season/list?start=0&rows=100',
 'club/list?start=0&rows=100'
]){
 try{const r=await fetch(base+'rest/'+path,{headers:{...headers,'Accept':'application/json','x-lang':'cs'},signal:AbortSignal.timeout(15000)});const body=await r.text();console.log(JSON.stringify({endpoint:path,status:r.status,length:body.length,head:body.slice(0,4000)},null,2))}
 catch(e){console.log(JSON.stringify({endpoint:path,error:e.message}))}
}

for(const path of [
 'race/list?start=1100&rows=100',
 'race/list?start=0&rows=100&seasonId=20260',
 'race/list?start=0&rows=100&dateFrom=2026-01-01&dateTo=2027-12-31',
 'race/list?start=0&rows=100&dateFrom=2026-12-01&dateTo=2027-01-31',
 'race/count?dateFrom=2026-01-01&dateTo=2027-12-31'
]){
 try{const r=await fetch(base+'rest/'+path,{headers:{...headers,'Accept':'application/json','x-lang':'cs'},signal:AbortSignal.timeout(15000)});const body=await r.text();let data;try{data=JSON.parse(body)}catch{};const rows=data?.data||[];console.log(JSON.stringify({endpoint:path,status:r.status,total:rows.length,first:rows.slice(0,2),last:rows.slice(-2),count:data?.data},null,2))}
 catch(e){console.log(JSON.stringify({endpoint:path,error:e.message}))}
}

const known={eventId:1,seasonId:20160,raceId:1,id:44};
for(const method of ['GET','POST']){
 for(const url of [
  'race/1/20160/1',
  'race/44/20160/1',
  'race/1/1/20160',
  'event/1/20160'
 ]){
  try{const r=await fetch(base+'rest/'+url,{method,headers:{...headers,'Accept':'application/json','Content-Type':'application/json','x-lang':'cs'},body:method==='POST'?JSON.stringify({}):undefined,signal:AbortSignal.timeout(12000)});const body=await r.text();console.log(JSON.stringify({method,url,status:r.status,length:body.length,head:body.slice(0,2500)},null,2))}
  catch(e){console.log(JSON.stringify({method,url,error:e.message}))}
 }
}
