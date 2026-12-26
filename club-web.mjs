import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('./vendor/parse5');
const cache=new Map();
const attr=(node,key)=>node?.attrs?.find(item=>item.name===key)?.value||'';
const text=node=>node?.nodeName==='#text'?node.value||'':(node?.childNodes||[]).map(text).join(' ').replace(/\s+/g,' ').trim();
function find(node,p,out=[]){if(!node)return out;if(p(node))out.push(node);for(const child of node.childNodes||[])find(child,p,out);return out}
function safeUrl(value,base,allowExternal=false){
 if(!value)return null;
 try{
  const url=new URL(value,base);
  if(url.protocol!=='https:'||url.username||url.password)return null;
  if(!allowExternal&&url.origin!==new URL(base).origin)return null;
  return url.href;
 }catch{return null}
}
function validInput(value){
 let url;try{url=new URL(value)}catch{return null}
 if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.'))return null;
 const host=url.hostname.toLowerCase();
 if(host==='localhost'||host.endsWith('.local')||host.endsWith('.internal')||
  /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)||
  /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host))return null;
 return url;
}
function findSchemaLogo(value){
 if(Array.isArray(value)){for(const item of value){const found=findSchemaLogo(item);if(found)return found}return null}
 if(!value||typeof value!=='object')return null;
 const logo=value.logo;
 if(typeof logo==='string')return logo;
 if(logo&&typeof logo==='object'){
  const candidate=logo.url||logo.contentUrl;
  if(typeof candidate==='string')return candidate;
 }
 for(const [key,item] of Object.entries(value))if(key!=='@context'){const found=findSchemaLogo(item);if(found)return found}
 return null;
}
export function extractClubMedia(htmlOrDoc,base){
 const doc=typeof htmlOrDoc==='string'?parse(htmlOrDoc):htmlOrDoc;
 const metas=find(doc,node=>node.tagName==='meta');
 const meta=keys=>{
  for(const [field] of keys){
   const node=metas.find(item=>(attr(item,'property')||attr(item,'name')||'').toLowerCase()===field);
   if(node&&attr(node,'content'))return attr(node,'content');
  }
  return '';
 };
 const scripts=find(doc,node=>node.tagName==='script'&&/ld\+json/i.test(attr(node,'type')));
 let schemaLogo=null;
 for(const script of scripts){
  try{schemaLogo=schemaLogo||findSchemaLogo(JSON.parse(text(script)))}catch{}
 }
 const isLogo=/logo|brand|emblem|crest|znak|znacek/i;
 const marker=node=>(node.attrs||[]).map(item=>item.name+' '+item.value).join(' ');
 const logoNodes=find(doc,node=>isLogo.test(marker(node))||attr(node,'itemprop').toLowerCase().split(/\s+/).includes('logo'));
 const mediaNodes=new Set();
 for(const node of logoNodes){
  mediaNodes.add(node);
  for(const child of find(node,item=>item.tagName==='img'||item.tagName==='source'))mediaNodes.add(child);
 }
 const candidates=[];
 const add=value=>{if(typeof value==='string'&&value.trim())candidates.push(value.trim())};
 const addSrcset=value=>{
  if(!value)return;
  for(const part of value.split(',')){
   const candidate=part.trim().split(/\s+/)[0];
   if(candidate)add(candidate);
  }
 };
 for(const node of mediaNodes){
  for(const key of ['data-original','data-original-src','data-lazy-src','data-src','data-srcset','srcset','src']){
   const value=attr(node,key);
   if(key.endsWith('srcset'))addSrcset(value);else add(value);
  }
  if(attr(node,'itemprop').toLowerCase().split(/\s+/).includes('logo'))add(attr(node,'content'));
  if(node.tagName==='meta'&&attr(node,'itemprop').toLowerCase()==='logo')add(attr(node,'content'));
  if(node.tagName==='link'&&isLogo.test(attr(node,'rel')))add(attr(node,'href'));
  const style=attr(node,'style');
  for(const match of style.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi))add(match[2]);
 }
 const itempropLogo=metas.find(node=>attr(node,'itemprop').toLowerCase()==='logo'&&attr(node,'content'));
 const explicitLogo=meta([['og:logo',''],['twitter:logo',''],['logo','']])||attr(itempropLogo,'content');
 const image=safeUrl(meta([['og:image',''],['twitter:image','']]),base,true);
 const logo=[explicitLogo,schemaLogo,...candidates].map(value=>safeUrl(value,base,true)).find(Boolean)||null;
 return {logo,image};
}
function collectEvents(value,out=[],base='https://example.invalid'){
 if(Array.isArray(value)){for(const item of value)collectEvents(item,out,base);return out}
 if(!value||typeof value!=='object')return out;
 const types=Array.isArray(value['@type'])?value['@type']:[value['@type']];
 if(types.some(type=>/event$/i.test(String(type||'')))&&value.name&&value.startDate){
  const timestamp=Date.parse(value.startDate);
  if(Number.isFinite(timestamp)){
   const location=typeof value.location==='string'?value.location:value.location?.name||value.location?.address?.addressLocality||'';
   out.push({name:String(value.name).slice(0,180),timestamp,dateLabel:new Intl.DateTimeFormat('cs-CZ',{dateStyle:'medium',timeStyle:'short'}).format(timestamp),
    location:String(location).slice(0,140),url:safeUrl(value.url||'',base,true)});
  }
 }
 for(const [key,item] of Object.entries(value))if(key!=='@context')collectEvents(item,out,base);
 return out;
}
export async function clubWebProfile(input){
 const url=validInput(input);if(!url)return null;
 const key=url.href,old=cache.get(key);if(old&&Date.now()-old.at<900000)return old.data;
 const response=await fetch(key,{headers:{'User-Agent':'Sportatlas club profile/1.0','Accept':'text/html,application/xhtml+xml'},
  signal:AbortSignal.timeout(10000),redirect:'follow'});
 if(!response.ok)throw Error('HTTP '+response.status);
 const finalUrl=new URL(response.url);
 if(finalUrl.origin!==url.origin)throw Error('Web klubu přesměroval na jinou doménu.');
 if(!/text\/html|application\/xhtml\+xml/i.test(response.headers.get('content-type')||''))throw Error('Oficiální web nevrátil HTML.');
 const html=await response.text();
 if(html.length>4_000_000)throw Error('Stránka klubu je příliš velká.');
 const doc=parse(html),metas=find(doc,node=>node.tagName==='meta'),links=find(doc,node=>node.tagName==='a');
 const meta=(keys)=>{for(const [field] of keys){const node=metas.find(item=>(attr(item,'property')||attr(item,'name')||'').toLowerCase()===field);if(node&&attr(node,'content'))return attr(node,'content')}return ''};
 const {logo,image}=extractClubMedia(doc,finalUrl.href);
 const scripts=find(doc,node=>node.tagName==='script'&&/ld\+json/i.test(attr(node,'type')));
 const events=[];
 for(const script of scripts){
  try{collectEvents(JSON.parse(text(script)),events,finalUrl.href)}catch{}
 }
 const unique=[...new Map(events.map(event=>[event.name+'|'+event.timestamp,event])).values()].sort((a,b)=>a.timestamp-b.timestamp);
 const findLink=(pattern,external=false)=>{
  for(const node of links){const label=text(node),href=attr(node,'href');if(!href||!pattern.test(label+' '+href))continue;
   const candidate=safeUrl(href,finalUrl.href,external);if(candidate)return candidate;
  }return null;
 };
 const tickets=findLink(/vstupen|tickets?|buy.?ticket|ticketing/i,true);
 const calendar=findLink(/kalend[aá]ř|program akc[ií]|events|z[aá]pasy|rozpis|fixtures|schedule/i,false);
 const data={website:finalUrl.href,title:meta([['og:title',''],['twitter:title','']])||find(doc,node=>node.tagName==='title').map(text)[0]||'',
  logo,image,tickets,calendar,events:unique.slice(-40)};
 cache.set(key,{at:Date.now(),data});return data;
}
