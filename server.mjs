import http from 'node:http';import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import {gzip} from 'node:zlib';import {promisify} from 'node:util';
import {officialState,officialSnapshot,sources} from './official.mjs';
import{facrState,facrFixtures}from './facr.mjs';import{european}from './europe.mjs';import{ticketFor}from './tickets.mjs';import{collect,statistics}from './analytics.mjs';
import {regionalState,regionalSnapshot,regionalIds,matchDetail} from './regional.mjs';
import {clubProfile} from './profiles.mjs';
import {clubWebProfile} from './club-web.mjs';
import {multisportEventsFor} from './multisport.mjs';
import {basketballCompetitionsFor,basketballCompetitionIndex,basketballCompetitionById} from './basketball.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),port=Number(process.env.PORT||4173);
const gzipAsync=promisify(gzip),gzipCache=new Map();
const facrCatalog=JSON.parse(await fs.readFile(path.join(root,'facr-catalog.json'),'utf8'));
let sportFacilityTileIndexPromise=null;
async function sportFacilityTileIndex(){
 if(!sportFacilityTileIndexPromise)sportFacilityTileIndexPromise=(async()=>{
  const records=JSON.parse(await fs.readFile(path.join(root,'sport-facilities.json'),'utf8'));
  const index=new Map(),cellSize=.5;
  for(const facility of records){
   const coord=facility?.coord;
   if(!Array.isArray(coord)||coord.length!==2||!coord.every(Number.isFinite))continue;
   const key=Math.floor(coord[0]/cellSize)+'|'+Math.floor(coord[1]/cellSize);
   const bucket=index.get(key)||[];
   bucket.push(facility);index.set(key,bucket);
  }
  console.log('[facilities] Built regional index for '+records.length+' sport facilities across '+index.size+' map cells');
  return index;
 })().catch(error=>{sportFacilityTileIndexPromise=null;throw error});
 return sportFacilityTileIndexPromise;
}
let snapshot=null,pending=null,snapshotFetchedAt=0,retryAfter=0;
async function refreshState(){
 if(pending)return pending;
 pending=Promise.all([officialState(),european()])
  .then(([d,e])=>{
   d.europe=e;
   snapshot=d;
   snapshotFetchedAt=Date.now();
   retryAfter=0;
   return d;
  })
  .catch(error=>{
   retryAfter=Date.now()+15000;
   if(snapshot)return snapshot;
   throw error;
  })
  .finally(()=>pending=null);
 return pending;
}
function state(){
 const now=Date.now();
 if(!pending&&now>=retryAfter&&(!snapshot||now-snapshotFetchedAt>=10000)){
  refreshState().catch(error=>console.error('Background state refresh failed:',error.message));
 }
 // Return whatever is already in memory. Individual leagues become visible
 // as soon as their own requests finish; slow feeds never block the homepage.
 const current=officialSnapshot();
 current.europe=snapshot?.europe||[];
 if(snapshot?.checkedAt)current.checkedAt=snapshot.checkedAt;
 return current;
}
// Start warming feeds without holding up HTTP responses or the first page render.
// The first official-feed refresh is started after the HTTP listener is ready.
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.ogg':'audio/ogg','.flac':'audio/flac','.webm':'video/webm','.txt':'text/plain; charset=utf-8'};
http.createServer(async(req,res)=>{
 try{
  let u=new URL(req.url,'http://localhost');
  if(['/ticket-portals.json','/sportmap-index.json','/club-overrides.json'].includes(u.pathname)){let b=await fs.readFile(path.join(root,u.pathname.slice(1)));res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});res.end(b);return}
  if(u.pathname==='/api/sport-facilities'){
   const west=Number(u.searchParams.get('west')),east=Number(u.searchParams.get('east'));
   const south=Number(u.searchParams.get('south')),north=Number(u.searchParams.get('north'));
   const bboxRequest=[west,east,south,north].every(Number.isFinite);
   const x=Number(u.searchParams.get('x')),y=Number(u.searchParams.get('y'));
   if(!bboxRequest&&(!Number.isInteger(x)||!Number.isInteger(y)||Math.abs(x)>100||Math.abs(y)>100)){res.writeHead(400);res.end();return}
   if(bboxRequest&&(west>=east||south>=north||Math.abs(west)>180||Math.abs(east)>180||Math.abs(south)>90||Math.abs(north)>90)){res.writeHead(400);res.end();return}
   try{
    const index=await sportFacilityTileIndex();
    let records;
    if(bboxRequest){
     const cellSize=.5,minX=Math.floor(west/cellSize),maxX=Math.floor(east/cellSize);
     const minY=Math.floor(south/cellSize),maxY=Math.floor(north/cellSize);
     records=[];
     for(let cellX=minX;cellX<=maxX;cellX++)for(let cellY=minY;cellY<=maxY;cellY++){
      const bucket=index.get(cellX+'|'+cellY);
      if(bucket)records.push(...bucket);
     }
    }else records=index.get(x+'|'+y)||[];
    const body=JSON.stringify(records);
    res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'public, max-age=3600, stale-while-revalidate=86400'});
    res.end(body);
   }catch(error){
    console.error('[facilities] Regional index failed:',error.message);
    res.writeHead(503,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
    res.end(JSON.stringify({error:'Sportoviště nejsou momentálně dostupná'}));
   }
   return;
  }
  if(u.pathname==='/api/config'){
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
   res.end(JSON.stringify({supabaseUrl:process.env.SUPABASE_URL||'',supabasePublishableKey:process.env.SUPABASE_PUBLISHABLE_KEY||''}));
   return;
  }
  if(u.pathname==='/api/club-web'){
   const website=u.searchParams.get('url');
   try{
    const data=await clubWebProfile(website);
    res.writeHead(data?200:400,{'Content-Type':mime['.json'],'Cache-Control':'public, max-age=900'});
    res.end(JSON.stringify(data||{error:'Neplatná adresa oficiálního webu'}));
   }catch(error){
    res.writeHead(502,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
    res.end(JSON.stringify({error:error.message||'Oficiální web není dostupný'}));
   }
   return;
  }
  if(u.pathname==='/api/profile'){let d=await clubProfile(u.searchParams.get('slug'));res.writeHead(d?200:404,{'Content-Type':mime['.json']});res.end(JSON.stringify(d));return}
  if(u.pathname==='/api/multisport/events'){
   const sport=u.searchParams.get('sport');
   if(!sport){res.writeHead(400,{'Content-Type':mime['.json']});res.end(JSON.stringify({error:'Missing sport'}));return}
   try{
    const data=await multisportEventsFor(sport);
    res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'public, max-age=300'});
    res.end(JSON.stringify(data));
   }catch(error){
    res.writeHead(503,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
    res.end(JSON.stringify({sport,events:[],error:error.message}));
   }
   return;
  }
  if(u.pathname==='/api/basketball/competitions'){
   try{
    const data=await basketballCompetitionIndex();
    res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'public, max-age=300'});
    res.end(JSON.stringify(data));
   }catch(error){
    res.writeHead(503,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
    res.end(JSON.stringify({error:error.message||'Soutěže ČBF nejsou dostupné',competitions:[]}));
   }
   return;
  }
  if(u.pathname==='/api/basketball/competition'){
   const id=u.searchParams.get('id');
   if(!id){res.writeHead(400,{'Content-Type':mime['.json']});res.end(JSON.stringify({error:'Missing competition id'}));return}
   try{
    const data=await basketballCompetitionById(id);
    res.writeHead(data?200:404,{'Content-Type':mime['.json'],'Cache-Control':'public, max-age=300'});
    res.end(JSON.stringify(data||{error:'Competition not found'}));
   }catch(error){
    res.writeHead(503,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
    res.end(JSON.stringify({error:error.message||'Basketbalová soutěž není dostupná'}));
   }
   return;
  }
  if(u.pathname==='/api/multisport/basketball'){
   const clubId=u.searchParams.get('clubId');
   if(!clubId){res.writeHead(400,{'Content-Type':mime['.json']});res.end(JSON.stringify({error:'Missing clubId'}));return}
   try{
    const data=await basketballCompetitionsFor(clubId,u.searchParams.get('clubName')||'',u.searchParams.get('city')||'');
    res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'public, max-age=300'});
    res.end(JSON.stringify(data));
   }catch(error){
    res.writeHead(503,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
    res.end(JSON.stringify({clubId,competitions:[],error:error.message}));
   }
   return;
  }
  if(u.pathname==='/api/visit'&&req.method==='POST'){await collect(req,res);return}
  if(u.pathname==='/api/stats'){res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});res.end(JSON.stringify(statistics()));return}
  if(u.pathname==='/api/tickets'){let d=await ticketFor(u.searchParams.get('club'),u.searchParams.get('opponent'),u.searchParams.get('date'));res.writeHead(200,{'Content-Type':mime['.json']});res.end(JSON.stringify(d));return}
  if(u.pathname==='/api/facr'||u.pathname==='/api/facr-fixtures'){
   let competition=facrCatalog.find(c=>c.id===u.searchParams.get('id'));
   if(!competition){res.writeHead(404);res.end();return}
   let d;
   try{d=u.pathname==='/api/facr-fixtures'?await facrFixtures(competition):await facrState(competition)}
   catch(error){d={id:competition.id,error:true,rows:[],fixtures:[],message:error.message}}
   res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});res.end(JSON.stringify(d));return;
  }
  if(u.pathname==='/api/state'){
   let d=state();res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});res.end(JSON.stringify(d));return;
  }
  if(u.pathname==='/api/regional'){
   let id=u.searchParams.get('id'),d=id?await regionalState(id):regionalSnapshot();res.writeHead(d?200:404,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});res.end(JSON.stringify(d));return;
  }
  if(u.pathname==='/api/match'){
   let d=await matchDetail(u.searchParams.get('url'));res.writeHead(d?200:404,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});res.end(JSON.stringify(d));return;
  }
  let rel=decodeURIComponent(u.pathname);if(rel==='/')rel='/index.html';
  if(!/^\/(index\.html|credits\.html|navstevnost\.html|facr-catalog\.json|facr-clubs\.json|sports\.json|multisport-clubs\.json|multisport-meta\.json|basketball-facility-links\.json|supplemental-clubs\.json|sport-facilities\.json|sport-facilities-preview\.json|football-map\.json|style\.css|app\.js|data\.js|venues\.json|regional\.json|assets\/[\w.-]+)$/.test(rel)){res.writeHead(404);res.end();return}
  let file=path.resolve(root,'.'+rel),bytes=await fs.readFile(file);
  const contentType=mime[path.extname(file)]||'application/octet-stream';
  const cacheControl=['/index.html','/app.js','/style.css'].includes(rel)?'no-cache':
   ['/sport-facilities.json','/sport-facilities-preview.json','/multisport-clubs.json','/multisport-meta.json','/basketball-data.json'].includes(rel)?'public, max-age=300, stale-while-revalidate=86400':'public, max-age=300';
  const compressible=/^(text\/|application\/(json|javascript|xml))/.test(contentType);
  if(compressible&&bytes.length>1024&&/\bgzip\b/i.test(req.headers['accept-encoding']||'')){
   const modified=(await fs.stat(file)).mtimeMs;
   let packed=gzipCache.get(file);
   if(!packed||packed.modified!==modified){
    packed={modified,bytes:await gzipAsync(bytes,{level:6})};
    gzipCache.set(file,packed);
   }
   res.writeHead(200,{
    'Content-Type':contentType,
    'Content-Encoding':'gzip',
    'Vary':'Accept-Encoding',
    'Cache-Control':cacheControl,
    'Content-Length':packed.bytes.length
   });
   res.end(packed.bytes);return;
  }
  res.writeHead(200,{'Content-Type':contentType,'Cache-Control':cacheControl});res.end(bytes);
 }catch(e){console.error(e.message);res.writeHead(503);res.end('Zdroj není dostupný')}
}).listen(port,process.env.HOST||'0.0.0.0',()=>{
 console.log('Sportovní atlas listening on '+(process.env.HOST||'0.0.0.0')+':'+port);
 console.log('[feed] Starting initial official data refresh');
 refreshState().catch(error=>console.error('Initial feed refresh failed:',error.message));
 // Warm the regional facility index before the first visitor requests map points.
 sportFacilityTileIndex().catch(error=>console.error('Initial facility index warm-up failed:',error.message));
});
