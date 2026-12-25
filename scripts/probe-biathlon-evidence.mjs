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
  for(const keyword of ['api/','/api','graphql','baseURL','baseUrl','fetch(','axios','soutez','events','event/','result','/public/','/v1/']){
   let from=0,count=0,index;
   while((index=body.toLowerCase().indexOf(keyword.toLowerCase(),from))>=0&&count<8){
    contexts.push({keyword,context:body.slice(Math.max(0,index-180),Math.min(body.length,index+320))});
    from=index+keyword.length;count++;
   }
  }
  out.scripts.push({url,length:body.length,candidates:candidates.slice(0,60),contexts:contexts.slice(0,100)});
  out.apiCandidates.push(...candidates.map(value=>({script:url,value})));
 }catch(error){out.scripts.push({url,error:error.message})}
}
const urls=[];
out.htmlUrls=urls.slice(0,60);
console.log(JSON.stringify(out,null,2));
