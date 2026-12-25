const base='https://fotbalapi.denik.cz/api/front/2';
const headers={accept:'application/json','user-agent':'Sportatlas/1.0 (+https://sportatlas.onrender.com)'};
async function get(path){
 const r=await fetch(base+path,{headers,signal:AbortSignal.timeout(20000)});
 const body=await r.text();
 if(!r.ok)throw Error('HTTP '+r.status+': '+body.slice(0,400));
 try{return JSON.parse(body)}catch{throw Error('Invalid JSON: '+body.slice(0,300))}
}
function compact(v,d=0){
 if(d>5||v==null)return v;
 if(Array.isArray(v))return {length:v.length,sample:v.slice(0,4).map(x=>compact(x,d+1))};
 if(typeof v==='object')return Object.fromEntries(Object.entries(v).slice(0,55).map(([k,x])=>[k,compact(x,d+1)]));
 return v;
}
const slug='7-liga-sk-a-olomoucky-kraj',year=2026;
const paths=[
 '/competition/'+slug+'/'+year,
 '/standing/'+slug+'/'+year,
 '/round-score/'+slug+'/'+year,
 '/matches/get-matches-in-round/'+slug+'/'+year,
 '/seasons/'+slug+'/'+year,
 '/team/brodek-u-prostejova'
];
const out={checkedAt:new Date().toISOString(),slug,year,results:{}};
for(const p of paths){
 try{const d=await get(p);out.results[p]={ok:true,shape:compact(d)};}
 catch(e){out.results[p]={ok:false,error:e.message};}
}
for(const url of [
 'https://fotbalapi.denik.cz/api/doc/frontend/v2.json',
 'https://fotbalapi.denik.cz/api/doc/frontend/v2/swagger.json',
 'https://fotbalapi.denik.cz/api/doc/frontend/v2?format=json'
]){
 try{const d=await (await fetch(url,{headers,signal:AbortSignal.timeout(12000)})).json();out.results[url]={ok:true,keys:Object.keys(d),paths:Object.keys(d.paths||{}),competitionParams:d.paths?.['/api/front/2/competitions']||null,standingParams:d.paths?.['/api/front/2/standing/{slug}/{year}']||null,matchesParams:d.paths?.['/api/front/2/matches/get-matches-in-round/{slug}/{year}']||null};}
 catch(e){out.results[url]={ok:false,error:e.message};}
}
console.log(JSON.stringify(out,null,2));
