import {writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {cities} from '../data.js';
const require=createRequire(import.meta.url),{parse}=require('../vendor/parse5');
const base='https://cz.basketball/kluby';
const normalize=value=>String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
const attr=(node,key)=>node?.attrs?.find(item=>item.name===key)?.value||'';
const text=node=>node?.nodeName==='#text'?node.value||'':(node?.childNodes||[]).map(text).join(' ').replace(/\s+/g,' ').trim();
const find=(node,p,out=[])=>{if(!node)return out;if(p(node))out.push(node);for(const child of node.childNodes||[])find(child,p,out);return out};
async function fetchText(url){
 const response=await fetch(url,{headers:{'User-Agent':'Sportatlas public basketball directory/1.0','Accept':'text/html,application/xhtml+xml','Accept-Language':'cs-CZ,cs;q=0.9'},signal:AbortSignal.timeout(25000)});
 if(!response.ok)throw Error('ČBF klubový adresář vrátil HTTP '+response.status);
 return response.text();
}
function parsePage(html){
 const doc=parse(html),rows=find(doc,node=>node.tagName==='tr'),clubs=[];
 for(const row of rows){
  const cells=find(row,node=>node.tagName==='td');
  if(cells.length<6)continue;
  const links=find(cells[0],node=>node.tagName==='a').map(node=>attr(node,'href'));
  const href=links.find(value=>/\/klub\/\d+/.test(value));
  const id=href?.match(/\/klub\/(\d+)/)?.[1]||text(cells[3]).match(/\d+/)?.[0];
  const name=text(cells[0]).replace(/^[„"“]+|[”"]+$/g,'').trim();
  if(!id||!name||! /^\d+$/.test(id))continue;
  const region=text(cells[1]),city=text(cells[2]),founded=Number(text(cells[4]).match(/\d{4}/)?.[0]||0),teamCount=Number(text(cells[5]).match(/\d+/)?.[0]||0);
  const cityKey=normalize(city);
  const cityName=Object.keys(cities).sort((a,b)=>b.length-a.length).find(key=>cityKey===normalize(key)||(normalize(key).length>=4&&cityKey.includes(normalize(key))));
  const coord=cityName?cities[cityName]:null;
  clubs.push({
   id:'cbf-'+id,cbfId:id,name,city:city||region||'',region,
   address:[city,region].filter(Boolean).join(' · '),
   cbfProfileUrl:'https://cz.basketball/klub/'+id,
   profileUrl:'https://cz.basketball/klub/'+id,
   sports:['basketball'],sport:'basketball',source:'ČBF · oficiální klubový adresář',
   founded:founded||null,teamCount:Number.isFinite(teamCount)?teamCount:null,
   ...(coord?{location:{coord,label:'Orientační poloha klubu · '+city,approximate:true,source:'https://cz.basketball/kluby'}}:{})
  });
 }
 return clubs;
}
function maxPage(html){
 const doc=parse(html);let max=1;
 for(const link of find(doc,node=>node.tagName==='a')){
  const href=attr(link,'href');
  for(const match of href.matchAll(/[?&]page=(\d+)/g))max=Math.max(max,Number(match[1]));
 }
 return max;
}
const first=await fetchText(base+'?order=asc&sort=name&sort=teams_count&page=1');
const pageCount=Math.min(maxPage(first),100),all=new Map(parsePage(first).map(club=>[club.cbfId,club]));
for(let page=2;page<=pageCount;page++){
 const html=await fetchText(base+'?order=asc&sort=name&sort=teams_count&page='+page);
 for(const club of parsePage(html))all.set(club.cbfId,club);
 await new Promise(resolve=>setTimeout(resolve,150));
}
const output=[...all.values()].sort((a,b)=>a.name.localeCompare(b.name,'cs'));
if(output.length<100)throw Error('ČBF klubový adresář vrátil podezřele málo klubů ('+output.length+'); soubor nebyl přepsán.');
await writeFile(new URL('../basketball-clubs.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({clubs:output.length,pages:pageCount,withMapLocation:output.filter(club=>club.location?.coord).length,source:base},null,2));
