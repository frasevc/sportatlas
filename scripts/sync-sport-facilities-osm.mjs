import {readFile,writeFile} from 'node:fs/promises';
const multisportDirectory=JSON.parse(await readFile(new URL('../multisport-clubs.json',import.meta.url),'utf8'));
const supplementalDirectory=JSON.parse(await readFile(new URL('../supplemental-clubs.json',import.meta.url),'utf8'));
const facrDirectory=JSON.parse(await readFile(new URL('../facr-clubs.json',import.meta.url),'utf8'));
const footballMap=JSON.parse(await readFile(new URL('../football-map.json',import.meta.url),'utf8'));
const baseClubDirectory=[...multisportDirectory,...supplementalDirectory,
 ...Object.entries(facrDirectory).map(([id,club])=>({...club,id,sport:'football',sports:['football']}))];
const baseClubById=new Map(baseClubDirectory.map(club=>[club.id,club]));
const footballEntryClubById=new Map((footballMap.clubs||[]).map(entry=>{
 const mappedId=entry.match||entry.clubId||entry.id;
 const existing=baseClubById.get(mappedId)||baseClubDirectory.find(club=>club.facrId===mappedId);
 const club=existing||{id:entry.id,name:entry.name,sport:'football',sports:['football'],city:entry.city||'',
  venue:entry.venueData?.label||'',website:entry.officialWebsite||entry.sportmap||entry.source||null,
  directoryOnly:true,footballMapId:entry.id,source:entry.source||null};
 return [entry.id,club];
}));
const footballDirectory=[...new Map([...footballEntryClubById.values()].map(club=>[club.id,club])).values()];
const clubDirectory=[...baseClubDirectory,...footballDirectory];
const clubById=new Map(clubDirectory.map(club=>[club.id,club]));
// Spatially index football seats and pitch coordinates once. The previous
// implementation scanned every FAČR club for every OSM facility.
const footballSpatialCellSize=1000;
const footballSpatialIndex=new Map();
const footballSpatialEntries=(footballMap.clubs||[]).map(entry=>{
 const pitch=entry.pitch!=null&&Number.isInteger(Number(entry.pitch))?footballMap.pitches?.[Number(entry.pitch)]:null;
 const coords=[...(Array.isArray(pitch)&&pitch.length===2?[pitch]:[]),...(Array.isArray(entry.seat)&&entry.seat.length===2?[entry.seat]:[])];
 return {entry,coords};
});
function footballCell(coord){
 const lat=coord[1],x=coord[0]*111320*Math.cos(50*Math.PI/180),y=lat*111320;
 return [Math.floor(x/footballSpatialCellSize),Math.floor(y/footballSpatialCellSize)];
}
for(let i=0;i<footballSpatialEntries.length;i++)for(const coord of footballSpatialEntries[i].coords){
 const [x,y]=footballCell(coord),key=x+'|'+y,list=footballSpatialIndex.get(key)||[];
 list.push(i);footballSpatialIndex.set(key,list);
}
function nearbyFootballEntries(coord,radius=1500){
 const [x,y]=footballCell(coord),steps=Math.ceil(radius/footballSpatialCellSize),ids=new Set();
 for(let dx=-steps;dx<=steps;dx++)for(let dy=-steps;dy<=steps;dy++)
  for(const id of footballSpatialIndex.get((x+dx)+'|'+(y+dy))||[])ids.add(id);
 return [...ids].map(id=>footballSpatialEntries[id].entry);
}
const clubsBySport=new Map();
for(const club of clubDirectory)for(const sport of new Set([...(club.sports||[]),...(club.sport?[club.sport]:[])])){
 const bucket=clubsBySport.get(sport)||[];bucket.push(club);clubsBySport.set(sport,bucket);
}

const sports=JSON.parse(await readFile(new URL('../sports.json',import.meta.url),'utf8'));
const sportById=new Map(sports.map(s=>[s.id,s]));
const aliases={
 football:['football','soccer','association_football','futsal','beachsoccer','five-a-side','footbal','fotbal','minisoccer'],
 hockey:['ice_hockey','hockey'],
 basketball:['basketball','streetball','basketbal'],
 floorball:['floorball','florbal','florball'],
 tennis:['tennis','tenis','tennis_wall'],
 biathlon:['biathlon'],
 triathlon:['triathlon'],
 athletics:['athletics','running','track_and_field','improving_running','improving_standing','improving_throwing','improving_walking'],
 orienteering:['orienteering'],
 cycling:['cycling','mountain_biking','bmx','road_cycling','cyclocross','biking'],
 swimming:['swimming','diving','water_polo'],
 volleyball:['volleyball','beachvolleyball','beach_volleyball'],
 handball:['handball','czech_handball'],
 badminton:['badminton'],
 'table-tennis':['table_tennis','table-tennis','ping_pong'],
 climbing:['climbing','sport_climbing','bouldering'],
 canoeing:['canoe','canoeing','kayak','kayaking'],
 rowing:['rowing'],
 judo:['judo'],
 karate:['karate'],
 boxing:['boxing','box'],
 rugby:['rugby','rugby_union','rugby_league'],
 golf:['golf','miniature_golf'],
 baseball:['baseball'],
 softball:['softball'],
 equestrian:['equestrian','horse_racing','horse_riding'],
 sailing:['sailing'],
 skiing:['skiing','alpine_skiing','cross_country_skiing','snowboarding','ski'],
 'figure-skating':['figure_skating','ice_skating'],
 'modern-pentathlon':['modern_pentathlon'],
 archery:['archery','lukostřelba'],
 fencing:['fencing'],
 gymnastics:['gymnastics'],
 chess:['chess'],
 squash:['squash'],
 'table-football':['table_football','foosball','table_soccer'],
 'american-football':['american_football'],
 hockeyball:['roller_hockey','inline_hockey','hockeyball','ball_hockey'], 'field-hockey':['field_hockey'],
 'roller-sports':['roller_skating','skateboarding','speed_skating','skateboard','skating'],
 'dog-sled':['dog_sled'],
 'paddle-surf':['surfing','stand_up_paddling','sup','paddleboarding'],
 parkour:['parkour'],
 padel:['padel'],
 pickleball:['pickleball'],
 mma:['mma','mixed_martial_arts'],
 bowling:['bowling','tenpin_bowling','nine_pin_bowling'],
 hiking:['hiking','walking','trail_running'],
 'water-polo':['water_polo'],
 nohejbal:['nohejbal','futnet','footballtennis'],
 kiting:['kitesurfing','kiteboarding','windsurfing'],
 'martial-arts':['martial_arts','other_martial_arts','fighting','selfdefence','krav_maga','kung_fu','shaolin_kempo','jiu-jitsu','ju-jitsu'], aikido:['aikido'], kickboxing:['kickboxing','kick_boxing'], muaythai:['muaythai','muay_thai'], taekwondo:['taekwondo'], wushu:['wushu'], jitsu:['jitsu','jiu_jitsu'], wrestling:['wrestling'],
 dance:['dance','dancing','pole_dance','poledance','dance_sport'], aerobics:['aerobic','aerobik'], armwrestling:['armwrestling'], bandy:['bandy'], bobsleigh:['bobsleigh','skeleton'], boccia:['boccia'], crossminton:['crossminton'], footgolf:['footgolf'], chanbara:['chanbara'], 'jump-rope':['jump_rope'], scootering:['scooter','scootering'],
 motorsport:['motocross','motorcycle_racing','motorcycle_sport','speedway','motor','plochá_dráha','karting'], 'automotive-sport':['auto_racing','automobile_racing','motorsport'],
 'water-sports':['rafting','water_sports'], 'water-skiing':['water_skiing','water_ski'], 'water-motor':['powerboating','water_motor'], 'underwater-sports':['scuba_diving','underwater_hockey','underwater_sports'], wakeboarding:['wakeboard','wakeboarding'],
 'dog-sports':['dog','dog_agility','canicross','kynology','dog_racing'], fitness:['aerobic','aerobik','bodybuilding','crossfit','gym','exercise','excercise','exercise_ball','fitbox','spinning','tabata','trx','workout','yoga','pilates','zumba','healthy_movement','alpinning','hypoxi','movement_literacy'],
 shooting:['shooting'],
 'aviation-sports':['free_flying','model_aerodrome','parachuting','air_sports'],
 curling:['curling','ice_stock'],
 'disc-golf':['disc_golf'], 'flying-disc':['flying_disc','ultimate'],
 billiards:['billiards','pool','snooker'],
 darts:['darts','darts_sport'],
 boules:['boules','bowls','petanque'], korfball:['korfball'], lacrosse:['lacrosse'], minigolf:['miniature_golf','minigolf'], cheerleading:['cheerleading'], racketlon:['racketlon'], ricochet:['ricochet'], 'speed-skating':['speed_skating'], powerlifting:['powerlifting'], weightlifting:['weightlifting'], metana:['ice_stock','metana'], 'fire-sport':['firefighting_sport','firefighting'], 'obstacle-sport':['obstacle_course'], 'tug-of-war':['tug_of_war'], teqball:['teqball'], tchoukball:['tchoukball'], dodgeball:['dodgeball']
};
const tokenToSport=new Map();
for(const [id,tokens] of Object.entries(aliases))for(const token of tokens)tokenToSport.set(token,id);
for(const sport of sports)tokenToSport.set(sport.id,sport.id);
const facilityTypes={
 playground:'Veřejné sportovní hřiště',
 skatepark:'Skatepark',
 fitness_station:'Venkovní fitness',
 bmx_track:'BMX dráha',
 pitch:'Sportovní hřiště',
 sports_centre:'Sportovní areál',
 sports_hall:'Sportovní hala',
 stadium:'Stadion',
 track:'Sportovní dráha',
 ice_rink:'Ledová plocha',
 swimming_pool:'Plavecký bazén',
 golf_course:'Golfové hřiště',
 miniature_golf:'Minigolf',
 fitness_centre:'Fitness centrum',
 horse_riding:'Jezdecký areál',
 bowling_alley:'Bowlingová herna',
 shooting_range:'Střelnice',
 miniature_golf:'Minigolfové hřiště',
 disc_golf_course:'Discgolfové hřiště',
 dojo:'Dojo'
};
const inherentSport={
 golf_course:'golf',
 miniature_golf:'minigolf',
 fitness_centre:'fitness',
 swimming_pool:'swimming',
 horse_riding:'equestrian',
 bowling_alley:'bowling',
 shooting_range:'shooting',
 dojo:'martial-arts'
};
const endpoints=[
 'https://overpass-api.de/api/interpreter',
 'https://overpass.kumi.systems/api/interpreter',
 'https://overpass.private.coffee/api/interpreter'
];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const areaPrefix='[out:json][timeout:120]; area["ISO3166-1"="CZ"]["admin_level"="2"]->.cz; (';
const areaQueries=[
 'nwr["leisure"~"^(pitch|sports_centre|sports_hall|stadium|track|ice_rink|swimming_pool|golf_course|miniature_golf|fitness_centre|horse_riding|bowling_alley|shooting_range|disc_golf_course|skatepark|fitness_station|bmx_track)$"](area.cz)',
 'nwr["leisure"="playground"]["sport"](area.cz)',
 'nwr["amenity"~"^(ice_rink|gymnasium|dojo|shooting_range)$"](area.cz)'
];
function queryForBounds([south,west,north,east]){
 const bbox='('+[south,west,north,east].map(value=>Number(value).toFixed(4)).join(',')+')';
 return areaPrefix+areaQueries.map(query=>query+bbox+';').join(' ')+' ); out center tags;';
}
async function fetchOverpassChunk(bounds,index){
 let lastError;
 for(let attempt=0;attempt<endpoints.length;attempt++){
  const endpoint=endpoints[(index+attempt)%endpoints.length];
  try{
   const response=await fetch(endpoint,{
    method:'POST',
    headers:{
     'User-Agent':'Sportatlas/1.0 (+https://github.com/frasevc/sportatlas)',
     'Referer':'https://github.com/frasevc/sportatlas/',
     'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8',
     'Accept':'application/json'
    },
    body:new URLSearchParams({data:queryForBounds(bounds)}),
    signal:AbortSignal.timeout(120000)
   });
   const body=await response.text();
   if(!response.ok){
    const error=new Error('HTTP '+response.status+' from '+endpoint+': '+body.slice(0,200));
    error.status=response.status;error.retryAfter=response.headers.get('retry-after');throw error;
   }
   const data=JSON.parse(body);
   if(!Array.isArray(data.elements))throw Error('Overpass response has no elements array');
   return {data,endpoint};
  }catch(error){
   lastError=error;
   const retryAfter=Number(error.retryAfter);
   const delay=Number.isFinite(retryAfter)&&retryAfter>0?Math.min(retryAfter*1000,15000):
    [429,502,503,504].includes(error.status)?3500:1200;
   console.warn('Overpass chunk '+(index+1)+' failed on '+endpoint+'; trying another mirror after '+delay+' ms: '+error.message);
   if(attempt<endpoints.length-1)await sleep(delay);
  }
 }
 throw lastError||Error('All Overpass mirrors failed for chunk '+(index+1));
}
async function fetchOverpassRegion(bounds,index,depth=0){
 try{return await fetchOverpassChunk(bounds,index)}
 catch(error){
  if(depth>=2)throw error;
  const [south,west,north,east]=bounds,midLat=(south+north)/2,midLon=(west+east)/2;
  console.warn('Overpass chunk '+(index+1)+' exceeded a mirror limit; splitting into smaller areas (level '+(depth+1)+').');
  const children=[
   [south,west,midLat,midLon],[south,midLon,midLat,east],
   [midLat,west,north,midLon],[midLat,midLon,north,east]
  ];
  const pieces=[];
  for(let child=0;child<children.length;child++){
   const part=await fetchOverpassRegion(children[child],index*4+child+1,depth+1);
   pieces.push(part);
  }
  return {data:{elements:pieces.flatMap(piece=>piece.data.elements)},endpoints:[...new Set(pieces.flatMap(piece=>piece.endpoints||[piece.endpoint]))]};
 }
}
async function fetchOverpass(){
 // A whole-country Overpass request regularly hits gateway limits. Split
 // Czechia into small overlapping-safe bounding boxes and deduplicate by OSM ID.
 const south=48.4,north=51.4,west=11.8,east=19.1,latStep=1.5,lonStep=1.825;
 const chunks=[];
 for(let lat=south;lat<north-1e-8;lat+=latStep)
  for(let lon=west;lon<east-1e-8;lon+=lonStep)
   chunks.push([lat,lon,Math.min(north,lat+latStep),Math.min(east,lon+lonStep)]);
 const results=new Array(chunks.length),usedEndpoints=new Set();
 let next=0;
 const workers=Array.from({length:1},async()=>{
  while(true){
   const index=next++;if(index>=chunks.length)return;
   const result=await fetchOverpassRegion(chunks[index],index);
   results[index]=result.data.elements;
   for(const endpoint of result.endpoints||[result.endpoint])usedEndpoints.add(endpoint);
   console.info('Overpass chunks: '+(results.filter(Boolean).length)+'/'+chunks.length);
   await sleep(3500);
  }
 });
 await Promise.all(workers);
 const elements=new Map();
 for(const group of results)for(const element of group||[]){
  const key=element.type+'-'+element.id;
  if(!elements.has(key))elements.set(key,element);
 }
 return {data:{elements:[...elements.values()]},endpoint:[...usedEndpoints].join(', ')};
}
const normalize=s=>String(s||'').toLowerCase().normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const nameHints=[
 ['football',/\b(fotbal|football|soccer|futsal)\b/],
 ['tennis',/\b(tenis|tennis)\b/],
 ['basketball',/\b(basketbal|basketball)\b/],
 ['floorball',/\b(florbal|floorball)\b/],
 ['volleyball',/\b(volejbal|volleyball)\b/],
 ['handball',/\b(hazena|handball)\b/],
 ['hockeyball',/\b(hokejbal|hockeyball)\b/],
 ['baseball',/\b(baseball)\b/],
 ['softball',/\b(softball)\b/],
 ['badminton',/\b(badminton)\b/],
 ['squash',/\b(squash)\b/],
 ['climbing',/\b(lezecka stena|bouldering|boulder)\b/],
 ['athletics',/\b(atleticka draha|atletika|athletics)\b/],
 ['swimming',/\b(plavecky bazen|plavani|swimming pool)\b/],
 ['shooting',/\b(strelnice|sportovni strelnice|shooting range)\b/],
 ['equestrian',/\b(jizdarna|jezdecky areal|horse riding)\b/],
 ['bowling',/\b(bowling|kuzelna)\b/],
 ['minigolf',/\b(minigolf)\b/],
 ['golf',/\b(golfove hriste|golf club|golf course)\b/],
 ['figure-skating',/\b(krasobrusleni)\b/],
 ['skiing',/\b(sjezdovka|lyzarska sjezdovka|lyzarsky areal|ski slope)\b/],
 ['cycling',/\b(bmx|cyklisticka draha|pumptrack|velodrom)\b/],
 ['martial-arts',/\b(karate|judo|taekwondo|dojo|bojove sporty)\b/],
 ['boxing',/\b(boxerna|boxersky klub|box)\b/],
 ['fitness',/\b(fitness centrum|posilovna|gym)\b/]
];
const validHttp=value=>{
 const v=String(value||'').trim();
 return /^https?:\/\//i.test(v)?v:null;
};
function sportIdsFor(tags){
 const raw=String(tags.sport||'').split(/[;,]/).map(s=>s.trim().toLowerCase().replace(/\s+/g,'_')).filter(Boolean);
 const ids=tags.leisure==='fitness_station'?['outdoor-fitness']:[...new Set(raw.map(token=>tokenToSport.get(token)).filter(Boolean))];
 if(!ids.length&&inherentSport[tags.leisure])ids.push(inherentSport[tags.leisure]);
 if(!ids.length&&inherentSport[tags.amenity])ids.push(inherentSport[tags.amenity]);
 let nameHint=null;
 if(!ids.length){
  const searchable=normalize([tags.name,tags['name:cs'],tags.description,tags['sport:name']].filter(Boolean).join(' '));
  const match=nameHints.find(([,pattern])=>pattern.test(searchable));
  if(match){nameHint=match[0];ids.push(nameHint)}
 }
 return {ids,raw,nameHint};
}
function coordinates(element){
 const lat=Number(element.lat??element.center?.lat),lon=Number(element.lon??element.center?.lon);
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<48.4||lat>51.4||lon<11.8||lon>19.1)return null;
 return [lon,lat];
}
function address(tags){
 return [tags['addr:street'],tags['addr:housenumber'],tags['addr:postcode'],tags['addr:city']||tags['addr:town']||tags['addr:village']]
  .filter(Boolean).join(', ');
}
const RESIDENTIAL_BUILDINGS=new Set(['house','residential','detached','semidetached_house','bungalow','apartments','static_caravan']);
function isExcluded(tags){
 const name=normalize(tags.name||'');
 const city=normalize(tags['addr:city']||tags['addr:town']||tags['addr:village']||'');
 const access=normalize(tags.access||'');
 const residentialBuildings=RESIDENTIAL_BUILDINGS;
 const publicPoolAccess=['public','yes','permissive'].includes(access);
 const residentialPool=tags.leisure==='swimming_pool'&&(
  tags.location==='private'||residentialBuildings.has(tags.building)||
  ['private','no','restricted','customers','members','permit'].includes(access)||
  (!publicPoolAccess&&tags.sport!=='swimming'&&!(tags.name&&tags.operator))||
  (publicPoolAccess&&!tags.name&&!tags.operator&&tags.sport!=='swimming')
 );
 if(residentialPool)return true;
 if(['private','no','restricted','customers','members','permit'].includes(access))return true;
 if(tags.location==='private')return true;
 if(name==='antukove tenisove kurty sk ricany'||name==='sal pro stolni tenis sk ricany'||name==='mareckova louka')return true;
 return city==='ricany'&&(/antukove tenisove kurty sk ricany|sal pro stolni tenis sk ricany|mareckova louka/.test(name));
}
function publicAccessStatus(tags,facility){
 const access=normalize(tags.access||'');
 if(access==='public'||access==='yes')return 'Veřejně přístupné';
 if(access==='permissive')return 'Přístup po dohodě se správcem nebo provozovatelem';
 // Explicitly restricted access is rejected by isExcluded(). For untagged
 // venues, only retain recognizable sports facilities with public-use signals.
 const publicTypes=new Set(['pitch','playground','skatepark','fitness_station','bmx_track','track','sports_centre','stadium','sports_hall','ice_rink','swimming_pool','golf_course','fitness_centre']);
 const publicAmenities=new Set(['gymnasium','ice_rink','sports_centre','sports_hall','shooting_range']);
 const publicType=publicTypes.has(tags.leisure)||publicAmenities.has(tags.amenity)||
  (tags.building==='sports_hall'||tags.building==='stadium');
 const hasIdentity=!!(tags.name||tags.operator||tags.website||tags['contact:website']||
  tags.opening_hours||tags.phone||tags['contact:phone']);
 const hasSport=!!(tags.sport||facility.sport!=='unclassified');
 if(publicType&&(hasIdentity||hasSport))
  return 'Pravděpodobně veřejné nebo přístupné po dohodě – podmínky ověřte u provozovatele';
 return null;
}
function distanceMeters(a,b){
 const rad=v=>v*Math.PI/180,R=6371000;
 const dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]);
 const x=Math.sin(dLat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(dLon/2)**2;
 return 2*R*Math.asin(Math.sqrt(x));
}
function clubSports(club){return [...new Set([...(club.sports||[]),...(club.sport?[club.sport]:[])])]}
function clubNameKey(value){
 return normalize(value).replace(/\b(telovychovna jednota|sportovni klub|sportovni spolek|fotbalovy klub|fc|fk|sk|tj|afc|mfk|sokol|fotbalovy|fotbalova|klub|zs|z s|zapsany spolek|spolek|oddil)\b/g,' ').replace(/\s+/g,' ').trim();
}
function associateClubs(facility){
 const sports=new Set([...(facility.sports||[]),...(facility.sport?[facility.sport]:[])]);
 const name=clubNameKey([facility.name,facility.operator].filter(Boolean).join(' '));
 const sameSport=[...new Set([...sports].flatMap(id=>clubsBySport.get(id)||[]))];
 const swimmingPool=sports.has('swimming');
 if(swimmingPool){
  const aquaticSports=new Set(['swimming','water-sports','water-polo','triathlon']);
  const namedAquatic=sameSport.filter(club=>{
   if(!clubSports(club).some(id=>aquaticSports.has(id)))return false;
   const key=clubNameKey(club.name);
   return name.length>5&&key.length>5&&(name.includes(key)||key.includes(name));
  });
  if(namedAquatic.length){
   const preferred=namedAquatic.find(club=>club.website)||namedAquatic.find(club=>club.id.startsWith('cus-'))||namedAquatic[0];
   return {clubs:[preferred],confidence:'name-or-operator'};
  }
  return {clubs:[],confidence:null};
 }
 const named=sameSport.filter(club=>{
  const key=clubNameKey(club.name);
  return name.length>5&&key.length>5&&(name.includes(key)||key.includes(name));
 });
 if(named.length){
  const sameNamedClub=[...new Map(named.map(club=>[clubNameKey(club.name),club])).values()];
  if(sameNamedClub.length===1){
   const candidates=named.filter(club=>clubNameKey(club.name)===clubNameKey(sameNamedClub[0].name));
   const preferred=candidates.find(club=>club.website)||candidates.find(club=>club.id.startsWith('cus-'))||candidates[0];
   return {clubs:[preferred],confidence:'name-or-operator'};
  }
 }
 const footballSpecific=sports.has('football')&&facility.sport==='football'&&
  ((facility.sports||[]).length===1||/fotbal|football/i.test(facility.type||''));
 if(footballSpecific){
  const resolveEntry=entry=>{
   const mapped=footballEntryClubById.get(entry.id)||clubById.get(entry.match)||clubById.get(entry.clubId)||clubById.get(entry.id)||null;
   if(!mapped)return null;
   // Prefer the matching ČUS record when the mapped FAČR/football-map entry
   // refers to the same real-world club. This keeps one consistent club ID
   // across sport facilities and the multisport club directory.
   const key=clubNameKey(mapped.name);
   if(key.length>5){
    const equivalents=sameSport.filter(club=>String(club.id).startsWith('cus-')&&clubNameKey(club.name)===key);
    if(equivalents.length===1)return equivalents[0];
   }
   return mapped;
  };
  const nearby=nearbyFootballEntries(facility.coord).map(entry=>{
   const pitch=entry.pitch!=null&&Number.isInteger(Number(entry.pitch))?footballMap.pitches?.[Number(entry.pitch)]:null;
   const pitchValid=Array.isArray(pitch)&&pitch.length===2;
   const pitchDistance=pitchValid?distanceMeters(facility.coord,pitch):Infinity;
   const usePitch=pitchValid&&pitchDistance<=650;
   const anchor=usePitch?pitch:entry.seat;
   return {entry,club:resolveEntry(entry),anchor,hasPitch:usePitch,distance:Array.isArray(anchor)?distanceMeters(facility.coord,anchor):Infinity};
  }).filter(item=>item.club&&item.distance<=(item.hasPitch?650:1500))
   .sort((a,b)=>(a.hasPitch===b.hasPitch?0:a.hasPitch?-1:1)||a.distance-b.distance);
  // A mapped football club seat within 100 m of the facility is a strong
  // home-ground signal. Do not reject it just because another club has a
  // similarly close municipality-centre estimate.
  const mappedHomeGrounds=nearby.filter(x=>!x.hasPitch&&x.distance<=100);
  if(mappedHomeGrounds.length){
   const best=mappedHomeGrounds[0];
   const sameGround=mappedHomeGrounds.filter(x=>x.distance<=Math.max(35,best.distance+20));
   const unique=[...new Map(sameGround.map(x=>[x.club.id,x.club])).values()];
   if(unique.length)return {clubs:unique,confidence:'football-map-home-ground'};
  }
  const pitchCandidates=nearby.filter(x=>x.hasPitch&&x.distance<=650);
  if(pitchCandidates.length){
   const best=pitchCandidates[0];
   const sameGround=pitchCandidates.filter(x=>x.distance<=Math.max(90,best.distance+45));
   const unique=[...new Map(sameGround.map(x=>[x.club.id,x.club])).values()];
   if(unique.length)return {clubs:unique,confidence:'football-map-pitch'};
  }
  const seatCandidates=nearby.filter(x=>!x.hasPitch&&x.distance<=400).sort((a,b)=>a.distance-b.distance);
  if(seatCandidates.length){
   const best=seatCandidates[0],second=seatCandidates[1];
   if(!second||second.distance-best.distance>=180)
    return {clubs:[best.club],confidence:'nearest-football-club-estimate'};
  }
 }
 const city=normalize(facility.city||'');
 const sameCity=city?sameSport.filter(club=>normalize(club.city)===city):[];
 if(sameCity.length===1)return {clubs:sameCity,confidence:'unique-club-in-municipality'};
 const precise=sameSport.filter(club=>Array.isArray(club.location?.coord)&&!club.location?.approximate&&club.locationAccuracy!=='municipality-centroid');
 const ranked=precise.map(club=>({club,distance:distanceMeters(facility.coord,club.location.coord)}))
  .filter(x=>x.distance<=350).sort((x,y)=>x.distance-y.distance);
 if(ranked.length&&(!ranked[1]||ranked[1].distance-ranked[0].distance>=100))
  return {clubs:[ranked[0].club],confidence:'precise-nearest-club'};
 return {clubs:[],confidence:null};
}
function makeFacility(element,unknownTokens){
 const tags=element.tags||{};
 if(isExcluded(tags))return null;
 const coord=coordinates(element);if(!coord)return null;
 const leisure=tags.leisure||'',amenity=tags.amenity||'';
 let type=facilityTypes[leisure]||(amenity==='gymnasium'?'Sportovní tělocvična':amenity==='ice_rink'?'Ledová plocha':'Sportoviště');
 const {ids,raw,nameHint}=sportIdsFor(tags);
 const pitchTypes={football:'Fotbalové hřiště',tennis:'Tenisový kurt',basketball:'Basketbalové hřiště',floorball:'Florbalové hřiště',volleyball:'Volejbalové hřiště',handball:'Házenkářské hřiště',baseball:'Baseballové hřiště',softball:'Softballové hřiště',nohejbal:'Nohejbalové hřiště',hockeyball:'Hokejbalové hřiště',rugby:'Ragbystické hřiště','american-football':'Hřiště amerického fotbalu','disc-golf':'Discgolfové hřiště','roller-sports':'Hřiště pro kolečkové sporty',badminton:'Badmintonové hřiště',padel:'Padelový kurt',pickleball:'Pickleballové hřiště',squash:'Squashový kurt',lacrosse:'Lakrosové hřiště','field-hockey':'Pozemní hokejové hřiště','flying-disc':'Hřiště pro létající disk'};
 if(leisure==='pitch'&&ids.length===1&&pitchTypes[ids[0]])type=pitchTypes[ids[0]];
 if(leisure==='track'&&ids.includes('athletics'))type='Atletická dráha';
 if(leisure==='track'&&ids.includes('cycling'))type='Cyklistická dráha';
 if(leisure==='track'&&ids.includes('skiing'))type='Lyžařská trať';
 if(leisure==='shooting_range'||tags.amenity==='shooting_range')type='Střelnice';
 if(leisure==='disc_golf_course')type='Discgolfové hřiště';
 if(tags.amenity==='dojo')type='Dojo';
 if(leisure==='miniature_golf')type='Minigolfové hřiště';
 for(const token of raw)if(!tokenToSport.has(token)&&unknownTokens.size<100)unknownTokens.add(token);
 const explicit=raw.length>0;
 const known=ids.length>0;
 const primary=ids[0]||'unclassified';
 const sportLabels=ids.map(id=>sportById.get(id)?.label).filter(Boolean);
 let confidence=explicit&&known?'high':nameHint?'medium':known?'medium':'low';
 let method=explicit&&known?'osm-sport-tag':nameHint?'osm-name-hint':known?'osm-facility-type':'unclassified';
 let classificationNote=explicit&&known
  ?'Sport je převzat z výslovného označení sport=* v OpenStreetMap.'
  :nameHint?'Sport je odvozen z názvu zařízení v OpenStreetMap. Doporučujeme vizuální kontrolu na ortofotu.'
  :known?'Druh sportu je odvozen ze specializovaného typu zařízení v OpenStreetMap, nikoli z fotografie.'
  :'Dostupné mapové údaje neupřesňují druh sportu. Jde o orientační zařazení podle typu a popisu objektu; ověř si jeho využití na leteckém snímku.';
 const fallbackName=known&&sportLabels.length?type+' · '+sportLabels.join(', '):type+' · druh sportu neurčen';
 const id='osm-'+element.type+'-'+element.id;
 const osmType=element.type==='node'?'node':element.type==='way'?'way':'relation';
 const title=String(tags.name||fallbackName).trim();
 return {
  id,name:title,type,
  sport:primary,sports:ids.length?ids:['unclassified'],
  sportLabel:sportLabels.join(', ')||null,
  coord,
  address:address(tags)||null,
  city:tags['addr:city']||tags['addr:town']||tags['addr:village']||null,
  website:validHttp(tags.website||tags['contact:website']),
  operator:tags.operator||null,
  phone:tags.phone||tags['contact:phone']||null,
  openingHours:tags.opening_hours||null,
  access:tags.access||null,
  source:'https://www.openstreetmap.org/'+osmType+'/'+element.id,
  classificationMethod:method,
  classificationConfidence:confidence,
  aerialReviewStatus:'not-reviewed'
 };
}
const {data,endpoint}=await fetchOverpass();
const unknownTokens=new Set(),byId=new Map();
for(const element of data.elements){
 const facility=makeFacility(element,unknownTokens);
 if(facility)byId.set(facility.id,facility);
}
const allFacilities=[...byId.values()];
const elementTags=new Map(data.elements.map(element=>[
 'osm-'+element.type+'-'+element.id,
 element.tags||{}
]));
const facilities=[];
let privateExcluded=0,unlinkedExcluded=0;
for(const facility of allFacilities){
 const tags=elementTags.get(facility.id)||{};
 if(isExcluded(tags)){privateExcluded++;continue}
 const association=associateClubs(facility);
 const accessStatus=publicAccessStatus(tags,facility);
 if(!association.clubs.length&&!accessStatus){unlinkedExcluded++;continue}
 facility.clubIds=association.clubs.map(club=>club.id);
 facility.clubId=facility.clubIds[0]||null;
 facility.clubNames=association.clubs.map(club=>club.name);
 facility.clubMatch=association.confidence||null;
 facility.publicAccess=true;
 facility.accessStatus=accessStatus||(association.clubs.length
  ?'Využití ověřte u klubu nebo provozovatele'
  :'Dostupnost ověřte u provozovatele');
 if(facility.sport==='swimming'&&/baz[eé]n|plaveck/i.test(facility.type||''))facility.poolAccessEvidence=tags.access==='public'||tags.access==='yes'||tags.access==='permissive'?'explicit-public-access':'named-and-operated-public-pool';
 facilities.push(facility);
}
// Collapse adjacent courts/fields of the same sport into one map point.
function groupNearbyFacilities(records){
 // 35 m spatial buckets replace the old all-pairs scan (O(n²)), which
 // could keep a 30k-facility import busy for tens of minutes.
 const cellSize=35,latScale=111320,lonScale=111320*Math.cos(50*Math.PI/180);
 const cell=(coord)=>[Math.floor(coord[0]*lonScale/cellSize),Math.floor(coord[1]*latScale/cellSize)];
 const buckets=new Map(),cells=new Array(records.length);
 for(let i=0;i<records.length;i++){
  const item=records[i],[x,y]=cell(item.coord),prefix=item.sport+'|'+item.type;
  cells[i]={x,y,prefix};
  const key=prefix+'|'+x+'|'+y,list=buckets.get(key)||[];
  list.push(i);buckets.set(key,list);
 }
 const visited=new Uint8Array(records.length),groups=[];
 const unitFor=type=>/kurt|tenis|padel|squash|badminton/i.test(type)?'kurtů':
  /baz[eé]n/i.test(type)?'bazénů':
  /dráh|dráha/i.test(type)?'dráhy':
  /hřišt|hřiště/i.test(type)?'hřišť':'částí areálu';
 for(let first=0;first<records.length;first++){
  if(visited[first])continue;
  const queue=[first],members=[];visited[first]=1;
  while(queue.length){
   const index=queue.pop(),current=records[index],position=cells[index];members.push(current);
   for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    const nearby=buckets.get(position.prefix+'|'+(position.x+dx)+'|'+(position.y+dy))||[];
    for(const candidateIndex of nearby){
     if(visited[candidateIndex])continue;
     const candidate=records[candidateIndex];
     if(distanceMeters(current.coord,candidate.coord)<=35){
      visited[candidateIndex]=1;queue.push(candidateIndex);
     }
    }
   }
  }
  const base=members[0],clubIds=[...new Set(members.flatMap(x=>x.clubIds||[]))];
  const uniqueClubs=clubIds.map(id=>clubById.get(id)).filter(Boolean);
  const count=members.length;
  const coord=[members.reduce((n,x)=>n+x.coord[0],0)/count,members.reduce((n,x)=>n+x.coord[1],0)/count];
  groups.push({...base,coord,facilityCount:count,facilityUnit:unitFor(base.type),
   clubIds:uniqueClubs.map(c=>c.id),clubId:uniqueClubs[0]?.id||null,clubNames:uniqueClubs.map(c=>c.name),
   groupedFacilityIds:members.map(x=>x.id)});
 }
 return groups;
}
const groupedFacilities=groupNearbyFacilities(facilities);
// Curated home-ground correction: this OSM pitch is the home ground of
// SK Říčany u Brna, not FK Říčany from Říčany near Prague. The latter was
// incorrectly attached by an earlier proximity-based football-map import.
const ricanyBrnoGround=groupedFacilities.find(f=>
 f.id==='osm-way-146491723'||(f.groupedFacilityIds||[]).includes('osm-way-146491723'));
if(ricanyBrnoGround){
 const brnoClub=clubById.get('cus-3703079');
 if(!brnoClub)throw Error('SK Říčany u Brna (cus-3703079) is missing from the club directory');
 ricanyBrnoGround.clubIds=[brnoClub.id];
 ricanyBrnoGround.clubId=brnoClub.id;
 ricanyBrnoGround.clubNames=[brnoClub.name];
 ricanyBrnoGround.clubMatch='curated-exact-home-ground';
}
facilities.length=0;facilities.push(...groupedFacilities);
facilities.sort((a,b)=>(a.city||'').localeCompare(b.city||'','cs')||a.name.localeCompare(b.name,'cs'));
if(facilities.length<100)throw Error('Only '+facilities.length+' sport facilities were found; refusing to replace the current dataset with a likely incomplete extract.');
const bySport={};
for(const f of facilities)for(const id of f.sports)bySport[id]=(bySport[id]||0)+1;
const metadata={
 source:'OpenStreetMap contributors',
 sourceUrl:'https://www.openstreetmap.org/copyright',
 endpoint,
 fetchedAt:new Date().toISOString(),
 queryVersion:6,
 inclusionPolicy:'Retain public or plausibly public non-private facilities with or without a linked club; include tagged public recreation/sports areas, label access conditions, and group adjacent facilities.',
 facilities:facilities.length,
 sourceFacilities:allFacilities.length,
 groupedSourceFacilities:facilities.reduce((n,f)=>n+(f.facilityCount||1),0),
 excludedPrivate:privateExcluded,
 excludedWithoutPublicAccessEvidence:unlinkedExcluded,
 linkedToClubs:facilities.filter(f=>(f.clubIds||[]).length>0).length,
 withoutLinkedClub:facilities.filter(f=>(f.clubIds||[]).length===0).length,
 classified:facilities.filter(f=>f.sport!=='unclassified').length,
 unclassified:facilities.filter(f=>f.sport==='unclassified').length,
 bySport,
 unknownSportTags:[...unknownTokens].sort()
};
const compactFacilities=facilities.map(f=>Object.fromEntries(Object.entries(f).filter(([,value])=>value!==null&&value!==undefined&&value!=='')));
await writeFile(new URL('../sport-facilities.json',import.meta.url),JSON.stringify(compactFacilities)+'\n');
await writeFile(new URL('../sport-facilities-meta.json',import.meta.url),JSON.stringify(metadata,null,2)+'\n');
console.log(JSON.stringify(metadata,null,2));
