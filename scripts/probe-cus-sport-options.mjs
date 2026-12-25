import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {parse}=require('../vendor/parse5');
const r=await fetch('https://iscus.cz/web/sportovni-subjekty/?is_map_active=0',{
 headers:{'User-Agent':'Sportatlas public sports catalog checker/1.0','Accept':'text/html'},
 signal:AbortSignal.timeout(20000)
});
if(!r.ok)throw Error('ČUS sport options HTTP '+r.status);
const doc=parse(await r.text());
const find=(n,p,out=[])=>{if(!n)return out;if(p(n))out.push(n);for(const c of n.childNodes||[])find(c,p,out);return out};
const attr=(n,k)=>n?.attrs?.find(a=>a.name===k)?.value||'';
const text=n=>n?.nodeName==='#text'?n.value||'':(n?.childNodes||[]).map(text).join('');
const select=find(doc,n=>n.tagName==='select'&&attr(n,'name')==='sport')[0];
if(!select)throw Error('ČUS sport dropdown was not found');
const options=find(select,n=>n.tagName==='option').map(o=>({id:attr(o,'value'),label:text(o).trim()})).filter(o=>o.id);
const sports=JSON.parse(await readFile(new URL('../sports.json',import.meta.url),'utf8'));
const byId=new Map(options.map(o=>[o.id,o.label]));
const mapped=sports.filter(s=>s.cusSportId);
if(mapped.length<75)throw Error('Expected at least 75 official ČUS sport mappings, found '+mapped.length);
const report=mapped.map(s=>({id:s.id,cusSportId:s.cusSportId,configured:s.label,official:byId.get(s.cusSportId)||null,expected:s.cusSportLabel||s.label,match:byId.has(s.cusSportId)&&byId.get(s.cusSportId).toLowerCase()===(s.cusSportLabel||s.label).toLowerCase()}));
console.log(JSON.stringify({optionCount:options.length,options,mappedCount:mapped.length,matches:report.filter(x=>x.match).length,mismatches:report.filter(x=>!x.match)},null,2));
