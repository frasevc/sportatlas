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

for(const url of [
 'https://json.esports.cz/hokejcz/scoreboard/2026-12-24.json',
 'https://s3-eu-west-1.amazonaws.com/hokej.cz/?prefix=match%2F2026%2Ffull%2F&max-keys=3',
 'https://s3-eu-west-1.amazonaws.com/hokej.cz/?prefix=match%2F2026%2F&max-keys=3'
]){
 try{const r=await fetch(url,{headers:{'User-Agent':'Sportatlas public-source compatibility check/1.0','Accept':'application/json,application/xml,*/*'},signal:AbortSignal.timeout(20000)});const body=await r.text();console.log(JSON.stringify({url,status:r.status,length:body.length,head:body.slice(0,3500)},null,2))}
 catch(e){console.log(JSON.stringify({url,error:e.message}))}
}

try{
 const url='https://s3-eu-west-1.amazonaws.com/hokej.cz/match/2026/full/2928255.json';
 const r=await fetch(url,{headers:{'User-Agent':'Sportatlas public-source compatibility check/1.0','Accept':'application/json'},signal:AbortSignal.timeout(20000)});
 const body=await r.text();let data;try{data=JSON.parse(body)}catch{}
 console.log(JSON.stringify({url,status:r.status,length:body.length,keys:data&&Object.keys(data),sample:data||body.slice(0,2000)},null,2));
}catch(e){console.log(JSON.stringify({sampleMatchError:e.message}))}

for(const url of [
 'https://json.esports.cz/hokejcz/scoreboard/2026-12-22.json',
 'https://json.esports.cz/hokejcz/scoreboard/2026-12-23.json',
 'https://json.esports.cz/hokejcz/scoreboard/2026-12-25.json',
 'https://s3-eu-west-1.amazonaws.com/hokej.cz/?prefix=match%2F2026%2F&delimiter=%2F&max-keys=100'
]){
 try{const r=await fetch(url,{headers:{'User-Agent':'Sportatlas public-source compatibility check/1.0','Accept':'application/json,application/xml,*/*'},signal:AbortSignal.timeout(20000)});const body=await r.text();let data;try{data=JSON.parse(body)}catch{}console.log(JSON.stringify({url,status:r.status,length:body.length,keys:data&&Object.keys(data),sample:data||body.slice(0,6000)},null,2))}
 catch(e){console.log(JSON.stringify({url,error:e.message}))}
}
