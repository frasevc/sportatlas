const urls={
 divisions:'https://www.cbf.cz/xml/divs.php?s=2026',
 schedule:'https://www.cbf.cz/xml/sched.php?p=10205',
 table:'https://www.cbf.cz/xml/table.php?p=10205'
};
const result={};
function blocks(body,open,close){
 return body.split(open).slice(1).map(part=>part.split(close)[0]);
}
function tag(body,name){
 const open='<'+name+'>',close='</'+name+'>';
 const i=body.indexOf(open);if(i<0)return '';
 const start=i+open.length,end=body.indexOf(close,start);
 return end<0?'':body.slice(start,end).trim();
}
function teamNames(match){
 return match.split('<team').slice(1).map(part=>{
  const end=part.indexOf('</team>');if(end<0)return null;
  const block=part.slice(0,end);
  const name=tag(block,'name'),id=tag(block,'id');
  const opening=block.slice(0,block.indexOf('>'));
  const guest=opening.includes('guest="1"')?'away':'home';
  return name?{id,name,side:guest}:null;
 }).filter(Boolean);
}
for(const [id,url] of Object.entries(urls)){
 try{
  const r=await fetch(url,{headers:{'User-Agent':'Sportatlas public basketball data check/1.0','Accept':'application/xml,text/xml,*/*'},signal:AbortSignal.timeout(15000)});
  const body=await r.text();
  if(id==='divisions'){
   const divisions=blocks(body,'<div>','</div>').map(d=>{
    const phases=blocks(tag(d,'phases'),'<phase>','</phase>').map(p=>({id:tag(p,'id'),name:tag(p,'name'),type:tag(p,'type')}));
    const flags=blocks(tag(d,'flags'),'<flag','/>').map(p=>p.slice(0,p.indexOf('>')).match(/name="([^"]+)/)?.[1]).filter(Boolean);
    return {id:tag(d,'id'),name:tag(d,'name'),season:tag(tag(d,'season'),'name'),category:tag(tag(d,'cat'),'name'),league:tag(tag(d,'league'),'name'),flags,phases};
   }).filter(x=>x.id);
   result[id]={status:r.status,url:r.url,length:body.length,divisionCount:divisions.length,phaseCount:divisions.reduce((n,x)=>n+x.phases.length,0),
    categories:Object.fromEntries([...new Set(divisions.map(x=>x.category))].map(k=>[k,divisions.filter(x=>x.category===k).length])),
    adult:divisions.filter(x=>/muži|ženy/i.test(x.category)).slice(0,35),
    examples:divisions.filter(x=>x.phases.length).slice(0,5)};
  }else if(id==='schedule'){
   const games=blocks(body,'<game>','</game>');
   result[id]={status:r.status,url:r.url,length:body.length,gameCount:games.length,samples:games.slice(0,4).map(g=>({
    id:tag(g,'id'),round:tag(g,'round'),date:tag(g,'gdate'),time:tag(g,'gtime'),place:tag(g,'place'),city:tag(g,'city'),teams:teamNames(g),
    score:{a:tag(tag(g,'result'),'score')?tag(tag(g,'result'),'score'):'',pts:tag(tag(g,'result'),'pts')}
   }))};
  }else{
   const teams=blocks(body,'<team>','</team>');
   result[id]={status:r.status,url:r.url,length:body.length,teamCount:teams.length,samples:teams.slice(0,12).map(t=>({
    position:tag(t,'pos'),id:tag(t,'id'),name:tag(t,'name'),played:tag(t,'gp'),wins:tag(t,'gw'),losses:tag(t,'gl'),points:tag(t,'pt'),scored:tag(t,'sp'),conceded:tag(t,'sm')
   }))};
  }
 }catch(e){result[id]={error:e.message}}
}
console.log(JSON.stringify(result,null,2));
