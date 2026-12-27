import {readFile,writeFile} from 'node:fs/promises';
const [facilities,clubs,basketball,dataJs]=await Promise.all([
 readFile(new URL('../sport-facilities.json',import.meta.url),'utf8').then(JSON.parse),
 readFile(new URL('../multisport-clubs.json',import.meta.url),'utf8').then(JSON.parse),
 readFile(new URL('../basketball-data.json',import.meta.url),'utf8').then(JSON.parse),
 readFile(new URL('../data.js',import.meta.url),'utf8')
]);
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/^\s*\d+\s*/,'').replace(/\b(telovychovna jednota|sportovni klub|sportovni spolek|fotbalovy klub|fc|fk|sk|tj|afc|mfk|sokol|fotbalovy|fotbalova|klub|z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ').replace(/\s+/g,' ').trim();
const clubKey=s=>norm(s).replace(/\b(basketbalovy|basketbalova|basketbalove|basketball|basket|bk|bc|ba|academy|klub|club|sportovni|sk|tj|sokol|z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ').replace(/\s+/g,' ').trim();
const clubMap=new Map(clubs.map(c=>[c.id,c])),bClubs=clubs.filter(c=>(c.sports||[c.sport]).includes('basketball')),facilityMap=new Map(facilities.map(f=>[f.id,f]));
const out=new Map();
function add(cid,fid,method,evidence){
 const c=clubMap.get(cid),f=facilityMap.get(fid);
 if(!c||!(c.sports||[c.sport]).includes('basketball')||!f)throw Error('Invalid map link '+cid+' -> '+fid);
 const v=out.get(fid)||{facilityId:fid,clubIds:[],clubNames:[],method,evidence:[]};
 if(!v.clubIds.includes(cid))v.clubIds.push(cid);if(!v.clubNames.includes(c.name))v.clubNames.push(c.name);
 if(method==='cbf-home-venue')v.method=method;v.evidence.push(evidence);out.set(fid,v);
}
const appearance=(team,place)=>Object.values(basketball.competitions||{}).reduce((n,c)=>n+(c.fixtures||[]).filter(g=>g.home?.name===team&&norm(g.place)===norm(place)).length,0);
const manual=[
 ['cus-3102208','osm-way-8663197','USK Praha','SH Folimanka'],
 ['cus-3102208','osm-node-7273871311','USK Praha','SH Královka'],
 ['cus-3814518','osm-way-1493714707','BASKET Brno','STAREZ ARÉNA VODOVA hala 3'],
 ['cus-3506043','osm-way-178072770','BK Lvice Litoměřice','Kalich aréna'],
 ['cus-3702059','osm-way-50171109','VSK Univerzita Brno','Hala Pod Hradem'],
 ['cus-3814683','osm-node-3744651742','Vsetínský Basket','Sportovní hala Na Lapači Vsetín'],
 ['cus-3201100','osm-way-50053601','BC Benešov','SH Benešov'],
 ['cus-3812745','osm-way-83025140','BK Kladno','SH BIOS Kladno'],
 ['cus-3802167','osm-way-199566538','BK Frýdek-Místek','7. ZŠ Frýdek-Místek'],
 ['cus-3606195','osm-way-1267900069','BK VIVIDBOOKS Pardubice','Nafukovací hala Mozartova'],
 ['cus-3702370','osm-way-44688006','KP Brno','STAREZ ARÉNA VODOVA hala 1'],
 ['cus-3702041','osm-way-51792550','SK Žabovřesky','SH Rosnička Brno'],
 ['cus-3705018','osm-way-56434963','SKB FASTAV Zlín','Městská SH Zelené'],
 ['cus-3803106','osm-way-270496048','TJ Start Havířov','Městská SH ZŠ Žákovská'],
 ['cus-3709153','osm-way-143553425','K2 Prostějov','Sportcentrum DDM 2'],
 ['cus-3508073','osm-way-50923055','BK Baník Most','Sportovní hala Most - malá hala']
];
for(const [cid,fid,team,place] of manual)add(cid,fid,'cbf-home-venue',{source:'ČBF · oficiální rozpis 2026/27',team,homeVenue:place,appearances:appearance(team,place),city:clubMap.get(cid).city});
const centers={};for(const m of dataJs.matchAll(/'([^']+)':\[([0-9.]+),([0-9.]+)\]/g))centers[m[1]]=[+m[2],+m[3]];
const cityNames=Object.keys(centers).sort((a,b)=>b.length-a.length);
const distance=(a,b)=>{const r=x=>x*Math.PI/180,R=6371000,dl=r(b[1]-a[1]),dn=r(b[0]-a[0]),z=Math.sin(dl/2)**2+Math.cos(r(a[1]))*Math.cos(r(b[1]))*Math.sin(dn/2)**2;return 2*R*Math.atan2(Math.sqrt(z),Math.sqrt(1-z))};
for(const c of bClubs){
 const key=clubKey(c.name);if(key.length<7)continue;
 const town=cityNames.find(x=>norm(c.city).includes(norm(x))),center=c.location?.coord||centers[town];if(!center)continue;
 for(const f of facilities){
  if(clubKey(f.name)!==key||!/(sportovni areal|sportovni hala|sportovni hriste|stadion)/.test(norm(f.type||'')))continue;
  const sports=f.sports||[f.sport];if(sports.some(x=>['football','hockey','swimming','disc-golf','golf'].includes(x)))continue;
  if(sports.length&&!sports.includes('unclassified')&&!sports.includes('basketball'))continue;
  if(distance(center,f.coord)>15000)continue;
  add(c.id,f.id,'exact-club-facility-name',{source:'OpenStreetMap · přesná shoda názvu',club:c.name,facility:f.name,city:c.city});
 }
}
const output={version:1,season:basketball.season||'2026/27',source:'ČBF · domácí utkání; OpenStreetMap · názvy a poloha sportovišť',generatedAt:new Date().toISOString(),links:[...out.values()].sort((a,b)=>a.facilityId.localeCompare(b.facilityId))};
if(output.links.length<10)throw Error('Too few basketball facility links: '+output.links.length);
await writeFile(new URL('../basketball-facility-links.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({links:output.links.length,season:output.season},null,2));
