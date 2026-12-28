import {readFile,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const evidence='https://evidence.biatlon.cz/';
const clubDirectoryUrl='https://www.biatlon.cz/o-svazu/kluby';
const normalize=value=>String(value||'').toLowerCase().normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
const nameKey=value=>normalize(value)
 .replace(/\b(klub biatlonu|biatlonovy klub|biatlon|klub|sportovni klub|sportovni|kb|tj|sk|p s|z s|spolek|oddil)\b/g,' ')
 .replace(/\s+/g,' ').trim();
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fetchWithRetry(url,headers,timeout,label){
 let lastError;
 for(let attempt=0;attempt<4;attempt++){
  try{
   const response=await fetch(url,{headers,signal:AbortSignal.timeout(timeout)});
   if(!response.ok)throw Error(label+' HTTP '+response.status+' for '+url);
   return response;
  }catch(error){
   lastError=error;
   if(attempt===3)break;
   const delay=1500*Math.pow(2,attempt);
   console.warn(label+' request failed; retrying in '+delay+' ms: '+error.message);
   await pause(delay);
  }
 }
 throw lastError||Error(label+' request failed');
}
async function getJson(url){
 const response=await fetchWithRetry(url,{'User-Agent':'Sportatlas Czech Biathlon Evidence sync/1.0','Accept':'application/json','x-lang':'cs'},20000,'Evidence');
 const body=await response.json();
 if(body.result!=='OK')throw Error(body.message||'Evidence API returned a non-OK result.');
 return body.data;
}
async function fetchText(url){
 const response=await fetchWithRetry(url,{'User-Agent':'Sportatlas Czech Biathlon Evidence sync/1.0','Accept':'text/csv'},25000,'Municipality data');
 return response.text();
}
function parseCsvRow(line){
 const out=[];let value='',quoted=false;
 for(let i=0;i<line.length;i++){
  const ch=line[i];
  if(ch==='"'&&quoted&&line[i+1]==='"'){value+='"';i++}
  else if(ch==='"')quoted=!quoted;
  else if(ch===','&&!quoted){out.push(value);value=''}
  else value+=ch;
 }
 out.push(value);return out;
}
function municipalityIndex(csv){
 const [header,...lines]=csv.trim().split(/\r?\n/),fields=parseCsvRow(header),idx=Object.fromEntries(fields.map((x,i)=>[x,i]));
 const byCity=new Map(),byPostcode=new Map();
 for(const line of lines){
  const row=parseCsvRow(line),city=row[idx.obec],lat=Number(row[idx.lat]),lon=Number(row[idx.lon]);
  if(!city||!Number.isFinite(lat)||!Number.isFinite(lon))continue;
  const item={city,coord:[lon,lat]};
  if(!byCity.has(normalize(city)))byCity.set(normalize(city),item);
  for(const psc of String(row[idx.psc]||'').split(';').map(x=>x.replace(/\s/g,'')))
   if(/^\d{5}$/.test(psc)&&!byPostcode.has(psc))byPostcode.set(psc,item);
 }
 return {byCity,byPostcode};
}
const directory=JSON.parse(await readFile(new URL('../multisport-clubs.json',import.meta.url),'utf8'));
if(!Array.isArray(directory))throw Error('multisport-clubs.json is not an array.');
const verifiedMapLocations={
 '114':{coord:[16.9863539,49.5144450],label:'Střelnice Zdětín · tréninkový areál',approximate:false,source:'https://biatlon-prostejov.webnode.cz/nas-tym/mapa-/',coordinateSource:'https://vikendo.cz/events/orientacni-beh-hanacka-oblast',city:'Zdětín',address:'Zdětín 65, 798 43 Zdětín',description:'Areál střelnice ve Zdětíně není volně přístupný veřejnosti. Vstup a využívání střelnice jsou přísně zakázány bez předchozí dohody s Klubem biatlonu Prostějov.'},
 '141':{coord:[17.988613888889,49.328945555556],label:'Rokytnice 439 · Vsetín',approximate:false,source:clubDirectoryUrl,coordinateSource:'https://firmy.euro.cz/misto-vsetin-michala-urbanka-439-0-24291676',city:'Vsetín',address:'Rokytnice 439, 755 01 Vsetín'},
 '214':{coord:[17.992096499957086,49.3307829924649],label:'Rokytnice 490 · Vsetín',approximate:false,source:clubDirectoryUrl,coordinateSource:'https://regiony.kurzy.cz/vsetin/rokytnice-cast/490/',city:'Vsetín',address:'Rokytnice 490, 755 01 Vsetín'},
 '133':{coord:[17.4705425,49.169328333333],label:'Halenkovice 470 · sídlo klubu',approximate:false,source:clubDirectoryUrl,coordinateSource:'https://firmy.euro.cz/misto-halenkovice-470-0-3923975',city:'Halenkovice',address:'Halenkovice 470, 763 63 Halenkovice'},
 '63':{coord:[16.395789166667,49.2129075],label:'Zahradní 525 · Říčany u Brna',approximate:false,source:'https://www.ricanyubrna.cz/organizace/klub-biatlonu/',coordinateSource:'https://firmy.euro.cz/misto-ricany-zahradni-525-0-13246682',city:'Říčany',address:'Zahradní 525, 664 82 Říčany'}
};
const count=Number(await getJson(evidence+'rest/club/count'));
if(!Number.isFinite(count)||count<100||count>2000)throw Error('Unexpected Czech Biathlon Evidence club count: '+count);
const pageSize=100,starts=[];
for(let start=0;start<count;start+=pageSize)starts.push(start);
const pages=await Promise.all(starts.map(start=>getJson(evidence+'rest/club/list?start='+start+'&rows='+pageSize)));
const records=pages.flat();
if(records.length<count)throw Error('Evidence pagination incomplete: '+records.length+'/'+count);
const active=records.filter(c=>Number(c.clubId)>0&&c.countryCode==='CZE'&&c.status==='ACTIVE');
if(active.length<60)throw Error('Too few active Czech biathlon clubs returned: '+active.length);
let municipalities={byCity:new Map(),byPostcode:new Map()};
try{
 municipalities=municipalityIndex(await fetchText('https://raw.githubusercontent.com/sth3no/czech-open-data/main/data/obce-cr.csv'));
}catch(error){
 console.warn('Municipality geocoding source is temporarily unavailable; preserving existing coordinates and leaving new addresses unlocated:',error.message);
}
const exact=new Map(),byName=new Map();
for(const club of directory){
 const key=normalize(club.name)+'|'+normalize(club.city),list=exact.get(key)||[];
 list.push(club);exact.set(key,list);
 const nk=nameKey(club.name),names=byName.get(nk)||[];names.push(club);byName.set(nk,names);
}
let matched=0,created=0,located=0;
for(const item of active){
 const title=String(item.title||item.abbr||'').trim();
 const city=String(item.city||'').trim();
 const key=normalize(title)+'|'+normalize(city);
 let candidates=exact.get(key)||[];
 if(candidates.length!==1){
  candidates=(byName.get(nameKey(title))||[]).filter(club=>!city||normalize(club.city)===normalize(city));
 }
 const club=candidates.length===1?candidates[0]:null;
 const zip=String(item.zip||'').replace(/\s/g,'');
 const verifiedLocation=verifiedMapLocations[String(item.clubId)]||null;
 const address=verifiedLocation?.address||[item.street,zip,city].filter(Boolean).join(', ');
 const clubCity=verifiedLocation?.city||city;
 // Prefer the registered municipality. Postal codes may be shared by nearby
 // towns (or mapped to a larger post office), which can move a club marker
 // several kilometres away from the city supplied by the federation.
 const cityKey=normalize(clubCity).replace(/\s+\d+$/,'');
 const cityAliases={'bystrice p h':'bystrice pod hostynem','hlinsko v c':'hlinsko','mor beroun':'moravsky beroun','jablonec n nisou':'jablonec nad nisou'};
 const cityPlace=municipalities.byCity.get(normalize(clubCity))||municipalities.byCity.get(cityKey)||municipalities.byCity.get(cityAliases[cityKey]||'')||null;
 const postcodePlace=zip?municipalities.byPostcode.get(zip):null;
 const postcodeCity=normalize(postcodePlace?.city),requestedCity=normalize(city);
 const postcodeMatchesCity=!!postcodePlace&&(requestedCity===postcodeCity||requestedCity.startsWith(postcodeCity+' ')||postcodeCity.startsWith(requestedCity+' '));
 const municipality=cityPlace||(postcodeMatchesCity?postcodePlace:null);
 const exactExistingLocation=!!club?.location?.coord&&club.location.approximate!==true&&!club.location.municipalityCentroid;
 const location=verifiedLocation?{
  coord:verifiedLocation.coord,label:verifiedLocation.label,approximate:false,
  source:verifiedLocation.source,coordinateSource:verifiedLocation.coordinateSource
 }:exactExistingLocation?club.location:municipality?{
  coord:municipality.coord,label:'Orientační poloha sídla · '+municipality.city,
  approximate:true,source:'https://raw.githubusercontent.com/sth3no/czech-open-data/main/data/obce-cr.csv'
 }:club?.location||null;
 const target=club||{
  id:'csb-'+item.clubId,name:title,city:clubCity,address,venue:address,location,multisportOnly:true,
  sports:['biathlon'],sport:'biathlon',disciplines:['Biatlon'],
  website:null,officialWebsite:null,source:'ČSB Evidence',sourceUrl:evidence,
  profileUrl:clubDirectoryUrl,locationAccuracy:location?'municipality-centroid':'address-only'
 };
 if(club)matched++;else{directory.push(target);created++}
 target.name=title||target.name;
 target.city=clubCity||target.city;
 target.address=address||target.address;
 target.venue=target.venue||target.address;
 target.sports=[...new Set([...(target.sports||[target.sport]).filter(Boolean),'biathlon'])];
 target.disciplines=[...new Set([...(target.disciplines||[]),'Biatlon'])];
 target.sport=target.sport||'biathlon';
 target.biathlonEvidenceId=Number(item.clubId);
 if(verifiedLocation?.description)target.description=verifiedLocation.description;
 target.biathlonEvidenceStatus=item.status;
 target.biathlonEvidenceAddress=address;
 target.biathlonEvidenceSource=evidence;
 target.source='ČSB Evidence';
 target.sourceUrl=evidence;
 target.cusProfileUrl=target.cusProfileUrl||target.profileUrl||null;
 target.profileUrl=clubDirectoryUrl;
 target.officialWebsite=target.officialWebsite||target.website||null;
 if(location)target.location=location;
 if(target.location?.coord){
  target.locationAccuracy=target.location.approximate?'municipality-centroid':'exact-club-coordinate';
  located++;
 }
}
const unique=new Map();
for(const club of directory)unique.set(club.id,club);
const output=[...unique.values()].sort((a,b)=>a.name.localeCompare(b.name,'cs'));
const evidenceCount=output.filter(c=>c.biathlonEvidenceId).length;
if(evidenceCount!==active.length)throw Error('Not all active Evidence clubs were merged: '+evidenceCount+'/'+active.length);
await writeFile(new URL('../multisport-clubs.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
const metaPath=new URL('../multisport-meta.json',import.meta.url);
let meta={};try{meta=JSON.parse(await readFile(metaPath,'utf8'))}catch{}
const lastCusFetchedAt=meta.cusFetchedAt||meta.fetchedAt||null;
meta.fetchedAt=new Date().toISOString();
meta.cusFetchedAt=lastCusFetchedAt;
meta.clubs=output.length;
meta.federationSources={...(meta.federationSources||{}),biathlon:{
 source:'Český svaz biatlonu – Evidence',
 sourceUrl:evidence,clubDirectoryUrl,
 fetchedAt:new Date().toISOString(),clubs:active.length,matched,created,located
}};
await writeFile(metaPath,JSON.stringify(meta,null,2)+'\n');
console.log(JSON.stringify({totalEvidenceRecords:records.length,activeCzechClubs:active.length,matched,created,located,totalDirectory:output.length},null,2));
