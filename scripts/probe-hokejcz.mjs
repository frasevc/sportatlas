import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {parse}=require('../vendor/parse5');
const urls=['https://www.hokej.cz/tipsport-extraliga?t=498','https://www.hokej.cz/tipsport-extraliga'];
for(const url of urls){
 try{
  const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; Sportatlas/1.0)','Accept':'text/html,application/xhtml+xml','Accept-Language':'cs-CZ,cs;q=0.9'},signal:AbortSignal.timeout(20000)});
  const body=await r.text(),doc=parse(body);
  const tables=[];
  const walk=n=>{if(!n)return;if(n.tagName==='table'){const rows=[];const visit=x=>{if(x.tagName==='tr')rows.push((x.childNodes||[]).filter(y=>y.tagName==='th'||y.tagName==='td').map(y=>(y.childNodes||[]).map(z=>z.value||'').join(' ').trim()));for(const c of x.childNodes||[])visit(c)};visit(n);tables.push({class:n.attrs?.find(a=>a.name==='class')?.value||'',rows:rows.slice(0,5)})}for(const c of n.childNodes||[])walk(c)};
  walk(doc);
  console.log(JSON.stringify({url,status:r.status,final:r.url,length:body.length,head:body.slice(0,500),tableCount:tables.length,tables:tables.slice(0,8)},null,2));
 }catch(e){console.log(JSON.stringify({url,error:e.message}))}
}
