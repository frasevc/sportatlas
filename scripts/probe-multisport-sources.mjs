import {createRequire} from 'node:module';
import {parse} from '../vendor/parse5/lib/index.js';

const timeout=AbortSignal.timeout(25000);
async function get(url){
 const r=await fetch(url,{headers:{'User-Agent':'Sportatlas public-source compatibility check/1.0','Accept':'text/html,application/json'},signal:timeout});
 const body=await r.text();
 return {status:r.status,url:r.url,body};
}
const text=node=>node?.nodeName==='#text'?node.value||'':(node?.childNodes||[]).map(text).join(' ');
const find=(node,p,out=[])=>{if(!node)return out;if(p(node))out.push(node);for(const n of node.childNodes||[])find(n,p,out);return out};
const attr=(node,name)=>node?.attrs?.find(a=>a.name===name)?.value||'';

const sources={};
for(const [id,url] of [
 ['iscus','https://iscus.cz/web/sportovni-subjekty/?is_map_active=0'],
 ['biathlon','https://www.biatlon.cz/o-svazu/kluby'],
 ['athletics','https://online.atletika.cz/kalendar/'],
 ['oris-clubs','https://oris.ceskyorientak.cz/API/?format=json&method=getCSOSClubList'],
 ['oris-events','https://oris.ceskyorientak.cz/API/?format=json&method=getEventList&datefrom=2026-12-25&dateto=2027-12-31&all=1'],
 ['oris-club-detail','https://oris.ceskyorientak.cz/API/?format=json&method=getClub&id=1']
]){
 try{
  const r=await get(url);
  const isJson=id.startsWith('oris');
  if(isJson){
   let data;try{data=JSON.parse(r.body)}catch{}
   sources[id]={status:r.status,url:r.url,length:r.body.length,keys:data&&Object.keys(data),sample:Array.isArray(data?.Data)?data.Data.slice(0,2):Array.isArray(data?.data)?data.data.slice(0,2):data&&typeof data==='object'?Object.fromEntries(Object.entries(data).slice(0,8)):r.body.slice(0,500)};
  }else{
   const doc=parse(r.body),rows=find(doc,n=>n.tagName==='tr');
   const links=find(doc,n=>n.tagName==='a');
   const forms=find(doc,n=>n.tagName==='form').map(x=>({action:attr(x,'action'),method:attr(x,'method'),inputs:find(x,n=>['input','select','button'].includes(n.tagName)).slice(0,40).map(i=>({tag:i.tagName,name:attr(i,'name'),value:attr(i,'value'),type:attr(i,'type'),id:attr(i,'id')}))}));
   const scripts=find(doc,n=>n.tagName==='script').map(x=>attr(x,'src')).filter(Boolean);
   const pagination=links.filter(a=>/page|strana|další|next|>|›|»/i.test(text(a)+' '+attr(a,'href'))).slice(-20).map(a=>({href:attr(a,'href'),text:text(a).trim()}));
   const selects=find(doc,n=>n.tagName==='select').map(x=>({name:attr(x,'name'),options:find(x,n=>n.tagName==='option').slice(0,200).map(o=>({value:attr(o,'value'),label:text(o).trim()}))}));
   const rowSamples=rows.slice(0,5).map(row=>find(row,n=>n.tagName==='td').map(td=>text(td).replace(/\\s+/g,' ').trim()));
   sources[id]={status:r.status,url:r.url,length:r.body.length,rowCount:rows.length,rowSamples,selects,forms,scripts:scripts.slice(-15),pagination,linkSamples:links.slice(0,6).map(a=>({href:attr(a,'href'),text:text(a).trim()}))};
  }
 }catch(e){sources[id]={error:e.message}}
}

for(const [id,url] of [
 ['iscus-main-js','https://iscus.cz/js/main.js?1.81.2'],
 ['cbf-divs-2026','https://www.cbf.cz/xml/divs.php?s=2026'],
 ['cbf-divs-2026-json','https://www.cbf.cz/xml/divs.php?s=2026&format=json'],
 ['cts-races','https://cts.triatlon.cz/Race']
]){
 try{
  const r=await get(url);
  sources[id]={status:r.status,url:r.url,length:r.body.length,head:r.body.slice(0,1600)};
  if(id==='iscus-main-js'){
   const k=r.body.indexOf('subject_search');
   sources[id].searchSnippet=k>=0?r.body.slice(Math.max(0,k-1000),k+1800):r.body.slice(0,1600);
  }
  if(id==='cbf-divs-2026'){
   const tags=[...r.body.matchAll(/<([A-Za-z][\\w:-]*)\\b/g)].slice(0,80).map(x=>x[1]);
   sources[id].tags=tags;
  }
 }catch(e){sources[id]={error:e.message}}
}

console.log(JSON.stringify(sources,null,2));

// Probe refresh trigger.
