import fs from 'node:fs/promises';import{createRequire}from'node:module';
const require=createRequire(import.meta.url),{parse}=require('./vendor/parse5');
const index=JSON.parse(await fs.readFile(new URL('./sportmap-index.json',import.meta.url),'utf8'));
const valid=new Set(Object.values(index).flat());
const cache=new Map(),attr=(n,k)=>n.attrs?.find(x=>x.name===k)?.value||'';
function find(n,p){return [...(p(n)?[n]:[]),...(n.childNodes||[]).flatMap(x=>find(x,p))]}
export async function clubProfile(slug){
 if(!valid.has(slug))return null;
 if(cache.has(slug)&&Date.now()-cache.get(slug).at<3600000)return cache.get(slug).data;
 let url='https://www.sportmap.cz/club/fotbal/'+slug,r=await fetch(url,{signal:AbortSignal.timeout(12000)});
 if(!r.ok||r.redirected)throw Error('Profil není dostupný');
 let doc=parse(await r.text()),byId=id=>find(doc,n=>attr(n,'id')===id)[0],text=n=>(n?.value||(n?.childNodes||[]).map(text).join('')).trim();
 let json=id=>{try{return JSON.parse(text(byId(id)))}catch{return []}};
 let club=json('mapSourceClub')[0]||{},matches=json('mapSourceMatches');
 let official=find(doc,n=>n.tagName==='a'&&text(n)==='Oficiální web').map(n=>attr(n,'href')).find(x=>/^https?:\/\//.test(x));
 let img=find(doc,n=>n.tagName==='img'&&attr(n,'class').includes('clubLogo'))[0],logo=attr(img||{},'src');
 let title=find(doc,n=>n.tagName==='h1')[0];
 let description=find(doc,n=>attr(n,'class').split(' ').includes('clubDetailTxt'))[0];
 let hint=text(description).match(/Mezi nejvyšší soutěž patří\s*-\s*([^\.]+(?:\.[^\.]+)?)/i)?.[1]?.trim();
 let data={name:club.club_name||text(title),address:club.club_addr,official,hint,logo:logo.startsWith('https://www.sportmap.cz/')?{url:logo,page:url}:null,source:url,matches:Array.isArray(matches)?matches:[]};
 cache.set(slug,{at:Date.now(),data});return data;
}
