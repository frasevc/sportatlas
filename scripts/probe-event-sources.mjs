import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {parse}=require('../vendor/parse5');
const text=n=>n?.nodeName==='#text'?n.value||'':(n?.childNodes||[]).map(text).join(' ');
const find=(n,p,out=[])=>{if(!n)return out;if(p(n))out.push(n);for(const c of n.childNodes||[])find(c,p,out);return out};
const attr=(n,k)=>n?.attrs?.find(a=>a.name===k)?.value||'';
async function req(id,url,options={}){
 try{
  const r=await fetch(url,{headers:{'User-Agent':'Sportatlas public sports data check/1.0','Accept':'application/xml,text/html,*/*'},signal:AbortSignal.timeout(12000),...options});
  const body=await r.text();
  let out={status:r.status,url:r.url,length:body.length,head:body.slice(0,1200)};
  if(id.startsWith('cbf')){
   const readTag=(fragment,tag)=>{
    const start=fragment.indexOf('<'+tag+'>');if(start<0)return '';
    const begin=start+tag.length+2,finish=fragment.indexOf('</'+tag+'>',begin);
    return finish<0?'':fragment.slice(begin,finish).trim();
   };
   const divisionBlocks=body.split('<div>').slice(1);
   const divisions=divisionBlocks.map(block=>{
    const phaseBlocks=(readTag(block,'phases').split('<phase>').slice(1));
    return {
     id:readTag(block,'id'),name:readTag(block,'name'),season:readTag(readTag(block,'season'),'name'),
     category:readTag(readTag(block,'cat'),'name'),league:readTag(readTag(block,'league'),'name'),
     phases:phaseBlocks.map(p=>({id:readTag(p,'id'),name:readTag(p,'name'),type:readTag(p,'type')})).filter(p=>p.id)
    };
   }).filter(x=>x.id);
   out.divisionCount=divisions.length;
   out.phaseCount=divisions.reduce((sum,d)=>sum+d.phases.length,0);
   out.categoryCounts=Object.fromEntries([...new Set(divisions.map(x=>x.category))].map(k=>[k,divisions.filter(x=>x.category===k).length]));
   out.sampleDivisions=divisions.filter(d=>d.phases.length).slice(0,20);
   out.hasStandings=/<standing|<table|<team/i.test(body);
   out.hasMatches=/<match|<game/i.test(body);
   out.sample=body.slice(0,2500);
  }
  if(id==='cbf'){
   out.tags=(body.match(/<[^>]+>/g)||[]).slice(0,60);
   out.snippet=body.slice(0,5000);
  }else if(id==='triathlon'||id==='biathlon'||id==='athletics'){
   const doc=parse(body);
   out.rows=find(doc,n=>n.tagName==='tr').slice(0,12).map(row=>({cells:find(row,n=>n.tagName==='td').map(td=>text(td).replace(/\s+/g,' ').trim()),links:find(row,n=>n.tagName==='a').map(a=>({href:attr(a,'href'),text:text(a).trim()}))}));
   out.links=find(doc,n=>n.tagName==='a').filter(a=>/Race|xls|xlsx|pdf|termin|kalend/i.test(attr(a,'href')+' '+text(a))).slice(0,30).map(a=>({href:attr(a,'href'),text:text(a).trim()}));
   out.bodyIncludes=Object.fromEntries(['Štědrodenní běh','CZECHMAN','2027','Termínová listina'].map(x=>[x,body.includes(x)]));
   const idx=body.indexOf('Štědrodenní běh');out.eventSnippet=idx>=0?body.slice(Math.max(0,idx-1000),idx+1300):null;
  }
  return {id,...out};
 }catch(e){return {id,error:e.message}}
}
const form=new URLSearchParams({c_id:'1',DateFrom:'2027-01-01T00:00:00Z',DateTo:'2027-12-31T23:59:59Z',type:'',region:'',category:'',discipline:'',calendar_group:'-1',filterType:'0',fulltext:''});
const r=await Promise.all([
 req('cbf','https://www.cbf.cz/xml/divs.php?s=2026'),
 req('cbf-schedule','https://www.cbf.cz/xml/sched.php?p=10205'),
 req('cbf-table','https://www.cbf.cz/xml/table.php?p=10205'),
 req('triathlon','https://cts.triatlon.cz/Race'),
 req('triathlon-list','https://cts.triatlon.cz/Race/List'),
 req('biathlon','https://www.biatlon.cz/domaci/vysledky/biatlon/'),
 req('athletics','https://online.atletika.cz/kalendar/'),
 req('athletics-search','https://online.atletika.cz/kalendar/rozsirene-hledani/')
]);
console.log(JSON.stringify(r,null,2));
