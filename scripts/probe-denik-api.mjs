const base='https://fotbalapi.denik.cz/api/front/2';
const headers={accept:'application/json','user-agent':'Sportatlas/1.0 (+https://sportatlas.onrender.com)'};
async function get(path){
 const r=await fetch(base+path,{headers,signal:AbortSignal.timeout(20000)});
 const body=await r.text();if(!r.ok)throw Error('HTTP '+r.status+': '+body.slice(0,350));
 return JSON.parse(body);
}
const slug='7-liga-sk-a-olomoucky-kraj',year=2026;
const out={checkedAt:new Date().toISOString(),slug,year,pages:[],competition:null,standing:null,rounds:null,matches:[],teamRounds:null,docs:{}};
for(const offset of [0,500,1000,1500,2000,2500]){
 try{
  const d=await get('/competitions?year=2026&yearId=13&limit=500&offset='+offset);
  const a=d.results||[];
  const hits=a.filter(x=>/7\\.?\\s*liga|Brodek|Olomouc|Prost[eě]jov/i.test(JSON.stringify(x)));
  out.pages.push({offset,count:a.length,total:d.total,first:a[0]?.name,last:a.at(-1)?.name,hits:hits.map(x=>({name:x.name,slug:x.slug,year:x.competitionYear?.year,org:x.organizationUnit?.name,grade:x.grade?.name}))});
  if(a.length<500)break;
 }catch(e){out.pages.push({offset,error:e.message});break;}
}
for(const [key,path] of [
 ['competition','/competition/'+slug+'/'+year],
 ['standing','/standing/'+slug+'/'+year],
 ['rounds','/round-score/'+slug+'/'+year]
]){
 try{const d=await get(path);out[key]=key==='standing'?{teamCount:d.rounds?.length,teams:d.rounds?.map(t=>({teamId:t.teamId,clubId:t.clubId,name:t.teamName,slug:t.teamSlug,rank:t.rank,played:t.totalMatchesPlayed,wins:t.win,draws:t.draw,losses:t.loss,goalsFor:t.goalScored,goalsAgainst:t.goalConceded,points:t.points}))}:d;}
 catch(e){out[key]={error:e.message};}
}
const team=out.standing?.teams?.find(t=>/brodek/i.test(t.name))||out.standing?.teams?.[0];
if(team?.slug){
 try{out.teamRounds=await get('/team/rounds/'+encodeURIComponent(team.slug));}
 catch(e){out.teamRounds={error:e.message};}
}
for(const roundName of [1,13,14,15,26]){
 try{out.matches.push({roundName,data:await get('/matches/get-matches-in-round/'+slug+'/'+year+'?roundName='+roundName)});}
 catch(e){out.matches.push({roundName,error:e.message});}
}
const spec=await (await fetch('https://fotbalapi.denik.cz/api/doc/frontend/v2.json',{headers,signal:AbortSignal.timeout(15000)})).json();
for(const p of ['/api/front/2/competitions','/api/front/2/matches/get-matches-in-round/{slug}/{year}','/api/front/2/team/rounds/{slug}']){
 out.docs[p]=spec.paths?.[p]?.get?.parameters||[];
}
console.log(JSON.stringify(out,null,2));
