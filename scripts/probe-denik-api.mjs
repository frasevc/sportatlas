const base = 'https://fotbalapi.denik.cz/api/front/2';
const headers = { accept: 'application/json', 'user-agent': 'Sportatlas/1.0 (+https://sportatlas.onrender.com)' };
async function get(path) {
  const r = await fetch(base + path, { headers, signal: AbortSignal.timeout(20000) });
  const body = await r.text();
  if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + body.slice(0, 250));
  try { return JSON.parse(body); } catch { throw new Error('Not JSON: ' + body.slice(0, 250)); }
}
function list(d) { return Array.isArray(d) ? d : d?.results || d?.data || d?.items || []; }
function compact(v, depth=0) {
  if (depth>3 || v==null) return v;
  if (Array.isArray(v)) return {length:v.length,sample:v.slice(0,2).map(x=>compact(x,depth+1))};
  if (typeof v==='object') return Object.fromEntries(Object.entries(v).slice(0,35).map(([k,x])=>[k,compact(x,depth+1)]));
  return v;
}
const output={checkedAt:new Date().toISOString(),requests:{},competitions:[],details:[]};
const paths=[
 '/competition-years/current','/competition-years','/competition-year?year=2026','/competition-year?yearId=13',
 '/competitions?year=2026','/competitions?year=2026&limit=500','/competitions?year=2026&limit=1000',
 '/competitions?yearId=13&limit=500','/competitions?limit=500&offset=500','/competitions?limit=500&page=2',
 '/competitions?year=2026&limit=500&offset=500','/competitions?year=2026&limit=500&page=2',
 '/competitions?year=2026&limit=500&organizationUnit=Olomouc'
];
const raw={};
for(const p of paths){
 try{
  const d=await get(p);raw[p]=d;
  const arr=list(d);
  output.requests[p]={ok:true,total:d?.total??null,count:arr.length,first:arr[0]?.name||null,last:arr.at(-1)?.name||null,
   relevant:arr.filter(x=>/7\\.?\\s*liga|Brodek|Olomouc|Prost[eě]jov/i.test(JSON.stringify(x))).map(x=>({
    name:x.name,slug:x.slug,year:x.competitionYear?.year,yearId:x.competitionYear?.id,
    org:x.organizationUnit?.name,grade:x.grade?.name,type:x.type?.name,category:x.category?.name
   })).slice(0,40)};
 }catch(e){output.requests[p]={ok:false,error:e.message};}
}
const current=raw['/competitions?year=2026&limit=500']||raw['/competitions?year=2026'];
output.competitions=list(current).filter(x=>/7\\.?\\s*liga|Brodek|Olomouc|Prost[eě]jov/i.test(JSON.stringify(x)));
const target=output.competitions.filter(x=>x.slug);
for(const c of target.slice(0,10)){
 for(const [kind,path] of [
  ['competition', '/competition/'+encodeURIComponent(c.slug)+'/2026'],
  ['standing','/standing/'+encodeURIComponent(c.slug)+'/2026'],
  ['matches','/matches/get-matches-in-round/'+encodeURIComponent(c.slug)+'/2026'],
  ['rounds','/round-score/'+encodeURIComponent(c.slug)+'/2026'],
  ['seasons','/seasons/'+encodeURIComponent(c.slug)+'/2026']
 ]){
  try{const d=await get(path);output.details.push({name:c.name,slug:c.slug,kind,ok:true,shape:compact(d)});}
  catch(e){output.details.push({name:c.name,slug:c.slug,kind,ok:false,error:e.message});}
 }
}
console.log(JSON.stringify(output,null,2));
if(!raw['/competition-years/current']||!current)process.exitCode=1;
