import {readFile,writeFile} from 'node:fs/promises';
const clubDirectory=JSON.parse(await readFile(new URL('../multisport-clubs.json',import.meta.url),'utf8'));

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
const query=`[out:json][timeout:240];
area["ISO3166-1"="CZ"]["admin_level"="2"]->.cz;
(
  nwr["leisure"~"^(pitch|sports_centre|sports_hall|stadium|track|ice_rink|swimming_pool|golf_course|miniature_golf|fitness_centre|horse_riding|bowling_alley|shooting_range|disc_golf_course)$"](area.cz);
  nwr["amenity"~"^(ice_rink|gymnasium|dojo|shooting_range)$"](area.cz);
);
out center tags;`;
const endpoints=[
 'https://overpass-api.de/api/interpreter',
 'https://overpass.kumi.systems/api/interpreter',
 'https://overpass.private.coffee/api/interpreter'
];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchOverpass(){
 let lastError;
 for(const endpoint of endpoints){
  for(let attempt=0;attempt<2;attempt++){
   try{
    const response=await fetch(endpoint,{
     method:'POST',
     headers:{
      'User-Agent':'Sportatlas public sports directory/1.0 (OpenStreetMap data sync)',
      'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8',
      'Accept':'application/json'
     },
     body:new URLSearchParams({data:query}),
     signal:AbortSignal.timeout(260000)
    });
    const body=await response.text();
    if(!response.ok)throw Error('HTTP '+response.status+' from '+endpoint+': '+body.slice(0,250));
    const data=JSON.parse(body);
    if(!Array.isArray(data.elements))throw Error('Overpass response has no elements array');
    return {data,endpoint};
   }catch(error){lastError=error;if(attempt===0)await sleep(1200)}
  }
 }
 throw lastError||Error('All Overpass endpoints failed');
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
 const ids=[...new Set(raw.map(token=>tokenToSport.get(token)).filter(Boolean))];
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
function isExcluded(tags){
 const name=normalize(tags.name||'');
 const city=normalize(tags['addr:city']||tags['addr:town']||tags['addr:village']||'');
 const access=normalize(tags.access||'');
 if(['private','no','restricted','customers','members','permit'].includes(access))return true;
 if(tags.location==='private')return true;
 if(name==='antukove tenisove kurty sk ricany'||name==='sal pro stolni tenis sk ricany'||name==='mareckova louka')return true;
 return city==='ricany'&&(/antukove tenisove kurty sk ricany|sal pro stolni tenis sk ricany|mareckova louka/.test(name));
}
function distanceMeters(a,b){
 const rad=v=>v*Math.PI/180,R=6371000;
 const dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]);
 const x=Math.sin(dLat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(dLon/2)**2;
 return 2*R*Math.asin(Math.sqrt(x));
}
function clubSports(club){return [...new Set([...(club.sports||[]),...(club.sport?[club.sport]:[])])]}
function associateClubs(facility){
 const sports=new Set(facility.sports||[facility.sport]);
 const name=normalize([facility.name,facility.operator].filter(Boolean).join(' '));
 const sameSport=clubDirectory.filter(club=>clubSports(club).some(id=>sports.has(id)));
 const named=sameSport.filter(club=>{
  const clubName=normalize(club.name);
  return clubName.length>5&&(name.includes(clubName)||clubName.includes(name));
 });
 if(named.length===1)return {clubs:named,confidence:'name-or-operator'};
 const city=normalize(facility.city||'');
 const sameCity=city?sameSport.filter(club=>normalize(club.city)===city):[];
 if(sameCity.length===1&&!/bazen|plavecky/.test(normalize(facility.type||'')))return {clubs:sameCity,confidence:'unique-club-in-municipality'};
 const located=/bazen|plavecky/.test(normalize(facility.type||''))?[]:(sameCity.length?sameCity:sameSport.filter(club=>Array.isArray(club.location?.coord)));
 const ranked=located.map(club=>({club,distance:club.location?.coord?distanceMeters(facility.coord,club.location.coord):Infinity}))
  .filter(x=>x.distance<=1200).sort((a,b)=>a.distance-b.distance);
 if(ranked.length&&(!ranked[1]||ranked[1].distance-ranked[0].distance>=250))
  return {clubs:[ranked[0].club],confidence:'nearest-club'};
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
  :'Dostupné mapové údaje neupřesňují druh sportu. Zobrazeno jako nezařazené sportoviště.';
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
 (element.type==='node'?'node':element.type==='way'?'way':'relation')+'-'+element.id,
 element.tags||{}
]));
const facilities=[];
let privateExcluded=0,unlinkedExcluded=0;
for(const facility of allFacilities){
 const tags=elementTags.get(facility.id)||{};
 if(isExcluded(tags)){privateExcluded++;continue}
 const association=associateClubs(facility);
 if(!association.clubs.length){unlinkedExcluded++;continue}
 const access=normalize(tags.access||'');
 const explicitPublic=['public','yes','permissive'].includes(access);
 const namedPublicVenue=!!(tags.name&&(tags.website||tags.operator||tags.phone||tags.opening_hours));
 const isPool=/bazen|plavecky/.test(normalize(facility.type||''));
 if(!explicitPublic&&!namedPublicVenue){unlinkedExcluded++;continue}
 if(isPool&&!explicitPublic&&association.confidence!=='name-or-operator'){unlinkedExcluded++;continue}
 facility.clubIds=association.clubs.map(club=>club.id);
 facility.clubId=facility.clubIds[0];
 facility.clubNames=association.clubs.map(club=>club.name);
 facility.clubMatch=association.confidence;
 facility.publicAccess=true;
 facilities.push(facility);
}
facilities.sort((a,b)=>(a.city||'').localeCompare(b.city||'','cs')||a.name.localeCompare(b.name,'cs'));
if(facilities.length<100)throw Error('Only '+facilities.length+' sport facilities were found; refusing to replace the current dataset with a likely incomplete extract.');
const bySport={};
for(const f of facilities)for(const id of f.sports)bySport[id]=(bySport[id]||0)+1;
const metadata={
 source:'OpenStreetMap contributors',
 sourceUrl:'https://www.openstreetmap.org/copyright',
 endpoint,
 fetchedAt:new Date().toISOString(),
 queryVersion:2,
 inclusionPolicy:'Only non-private facilities with a defensible public club association; unlinked and private facilities are excluded.',
 facilities:facilities.length,
 sourceFacilities:allFacilities.length,
 excludedPrivate:privateExcluded,
 excludedWithoutVerifiedClub:unlinkedExcluded,
 linkedToClubs:facilities.length,
 classified:facilities.filter(f=>f.sport!=='unclassified').length,
 unclassified:facilities.filter(f=>f.sport==='unclassified').length,
 bySport,
 unknownSportTags:[...unknownTokens].sort()
};
const compactFacilities=facilities.map(f=>Object.fromEntries(Object.entries(f).filter(([,value])=>value!==null&&value!==undefined&&value!=='')));
await writeFile(new URL('../sport-facilities.json',import.meta.url),JSON.stringify(compactFacilities)+'\n');
await writeFile(new URL('../sport-facilities-meta.json',import.meta.url),JSON.stringify(metadata,null,2)+'\n');
console.log(JSON.stringify(metadata,null,2));
