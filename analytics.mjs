import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';import{fileURLToPath}from'node:url';
const file=process.env.ATLAS_STATS_FILE||path.join(path.dirname(fileURLToPath(import.meta.url)),'var','visits.json');
let data={days:{},clubs:{},total:{}},active=new Map(),timer;
try{data=JSON.parse(await fs.readFile(file,'utf8'))}catch{}
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function save(){clearTimeout(timer);timer=setTimeout(async()=>{try{await fs.mkdir(path.dirname(file),{recursive:true});let tmp=file+'.tmp';await fs.writeFile(tmp,JSON.stringify(data));await fs.rename(tmp,file)}catch(e){console.error('Statistiky:',e.message)}},800);timer.unref()}
export function record({visitor,session,event,club,name}){
 if(!/^[a-zA-Z0-9-]{16,80}$/.test(visitor||'')||!/^[a-zA-Z0-9-]{16,80}$/.test(session||''))return;
 let id=crypto.createHash('sha256').update(visitor).digest('hex'),d=day();
 active.set(session,Date.now());
 if(event==='visit'){let row=data.days[d]??={visitors:{},views:0};row.visitors[id]=1;row.views++;data.total[id]=1;save()}
 if(event==='club'&&/^[a-zA-Z0-9-]{1,80}$/.test(club||'')){let row=data.clubs[club]??={name:String(name||club).slice(0,100),views:0};row.views++;save()}
}
export function statistics(){
 let now=Date.now();for(let [id,t]of active)if(now-t>90000)active.delete(id);
 let today=day(),cut=new Date(now-6*86400000),week=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).format(cut);
 let unique=new Set(),views=0;for(let [d,r] of Object.entries(data.days))if(d>=week&&d<=today){Object.keys(r.visitors).forEach(id=>unique.add(id));views+=r.views}
 let row=data.days[today];
 return {active:active.size,today:Object.keys(row?.visitors||{}).length,week:unique.size,total:Object.keys(data.total).length,todayViews:row?.views||0,weekViews:views,clubs:Object.values(data.clubs).sort((a,b)=>b.views-a.views).slice(0,20),days:Object.entries(data.days).sort(([a],[b])=>b.localeCompare(a)).slice(0,30).map(([date,r])=>({date,visitors:Object.keys(r.visitors).length,views:r.views})),updatedAt:now};
}
export async function collect(req,res){
 let body='';for await(let chunk of req){body+=chunk;if(body.length>2048){res.writeHead(413);res.end();return}}
 try{record(JSON.parse(body));res.writeHead(204);res.end()}catch{res.writeHead(400);res.end()}
}
