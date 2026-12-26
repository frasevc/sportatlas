import {writeFile} from 'node:fs/promises';
const base='https://evidence.biatlon.cz/rest/';
const candidates=[
 'club/count','club/list?start=0&rows=100','clubs/count','clubs/list?start=0&rows=100',
 'team/count','team/list?start=0&rows=100','organisation/count','organisation/list?start=0&rows=100',
 'organization/count','organization/list?start=0&rows=100','club/search?start=0&rows=100',
 'race/count','race/list?start=0&rows=5'
];
const safeFields=['id','clubId','clubTitle','name','shortName','shortTitle','nation','residence','address','city','town','zip','postalCode','state','status','isActive','website','url'];
const safeSample=value=>{
 if(!Array.isArray(value))return value&&typeof value==='object'?Object.keys(value):value;
 return value.slice(0,2).map(item=>Object.fromEntries(Object.entries(item||{}).filter(([key])=>safeFields.includes(key))));
};
const results=[];
for(const path of candidates){
 try{
  const response=await fetch(base+path,{headers:{'User-Agent':'Sportatlas official biathlon directory probe/1.0','Accept':'application/json','x-lang':'cs'},signal:AbortSignal.timeout(12000)});
  const body=await response.text();
  let json=null;try{json=JSON.parse(body)}catch{}
  results.push({path,status:response.status,ok:response.ok,length:body.length,
   keys:json&&typeof json==='object'?Object.keys(json):null,
   result:json?.result??null,total:json?.data?.total??json?.total??null,
   sample:safeSample(json?.data)??body.slice(0,220)});
 }catch(error){results.push({path,error:error.message})}
}
const output={checkedAt:new Date().toISOString(),results};
await writeFile(new URL('../biathlon-directory-probe.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output,null,2));
