import {createRequire} from 'node:module';
import {parse} from '../vendor/parse5/lib/index.js';

const require=createRequire(import.meta.url);
const {parse:parseHtml}=require('../vendor/parse5');
const text=node=>node?.nodeName==='#text'?node.value||'':(node?.childNodes||[]).map(text).join(' ');
const find=(node,p,out=[])=>{if(!node)return out;if(p(node))out.push(node);for(const n of node.childNodes||[])find(n,p,out);return out};
const attr=(node,name)=>node?.attrs?.find(a=>a.name===name)?.value||'';

async function fetchPage(url){
 const r=await fetch(url,{headers:{'User-Agent':'Sportatlas public directory/1.0','Accept':'text/html'},signal:AbortSignal.timeout(12000)});
 const body=await r.text();
 if(!r.ok)throw Error(url+' HTTP '+r.status);
 const doc=parseHtml(body);
 const tables=find(doc,n=>n.tagName==='table');
 const rows=find(doc,n=>n.tagName==='tr');
 const rowSamples=rows.slice(0,4).map(row=>({
  cells:find(row,n=>n.tagName==='td').map(td=>text(td).replace(/\s+/g,' ').trim()),
  links:find(row,n=>n.tagName==='a').map(a=>({href:attr(a,'href'),text:text(a).trim()}))
 }));
 const pages=find(doc,n=>n.tagName==='a').filter(a=>/page=|›|»/.test(attr(a,'href')+' '+text(a))).slice(-15).map(a=>({href:attr(a,'href'),text:text(a).trim()}));
 return {status:r.status,url:r.url,length:body.length,tableCount:tables.length,rowCount:rows.length,rowSamples,pages};
}
const sportIds=['1','3','93','68','37','51','27','6','28','39','15','9','30','10','62'];
const results=await Promise.all([
 fetchPage('https://iscus.cz/web/sportovni-subjekty/?is_map_active=0&page=1'),
 ...sportIds.map(id=>fetchPage('https://iscus.cz/web/sportovni-subjekty/?is_map_active=0&sport='+id+'&page=1'))
]);
console.log(JSON.stringify({all:results[0],sports:Object.fromEntries(sportIds.map((id,i)=>[id,results[i+1]]))},null,2));
