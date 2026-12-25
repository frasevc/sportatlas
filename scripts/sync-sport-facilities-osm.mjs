import {readFile,writeFile} from 'node:fs/promises';

const sports=JSON.parse(await readFile(new URL('../sports.json',import.meta.url),'utf8'));
const sportById=new Map(sports.map(s=>[s.id,s]));
const aliases={
 football:['football','soccer','association_football','futsal'],
 hockey:['ice_hockey','hockey'],
 basketball:['basketball','streetball'],
 floorball:['floorball'],
 tennis:['tennis'],
 biathlon:['biathlon'],
 triathlon:['triathlon'],
 athletics:['athletics','running','track_and_field'],
 orienteering:['orienteering'],
 cycling:['cycling','mountain_biking','bmx','road_cycling','cyclocross'],
 swimming:['swimming','diving','water_polo'],
 volleyball:['volleyball','beachvolleyball','beach_volleyball'],
 handball:['handball'],
 badminton:['badminton'],
 'table-tennis':['table_tennis','table-tennis','ping_pong'],
 climbing:['climbing','sport_climbing','bouldering'],
 canoeing:['canoe','canoeing','kayak','kayaking'],
 rowing:['rowing'],
 judo:['judo'],
 karate:['karate'],
 boxing:['boxing'],
 rugby:['rugby','rugby_union','rugby_league'],
 golf:['golf','miniature_golf'],
 baseball:['baseball'],
 softball:['softball'],
 equestrian:['equestrian','horse_racing','horse_riding'],
 sailing:['sailing'],
 skiing:['skiing','alpine_skiing','cross_country_skiing','snowboarding'],
 'figure-skating':['figure_skating','ice_skating'],
 'modern-pentathlon':['modern_pentathlon'],
 archery:['archery'],
 fencing:['fencing'],
 gymnastics:['gymnastics'],
 chess:['chess'],
 squash:['squash'],
 'table-football':['table_football','foosball','table_soccer'],
 'flying-disc':['flying_disc','ultimate','ultimate_frisbee','disc_golf','frisbee','disc_golf_course'],
 yoga:['yoga'],
 shooting:['shooting','sport_shooting','target_shooting'],
 fitness:['fitness','gym','bodybuilding','crossfit','exercise','workout','weight_training'],
 aerobics:['aerobics','aerobic'],
 motorsport:['motorsport','motor_racing','motocross','karting','kart_racing','speedway'],
 curling:['curling'],
 boccia:['boccia'],
 korfball:['korfball'],
 lacrosse:['lacrosse'],
 armwrestling:['armwrestling','arm_wrestling'],
 powerlifting:['powerlifting','power_lifting'],
 taekwondo:['taekwondo','tae_kwon_do'],
 kickboxing:['kickboxing','kick_boxing'],
 wrestling:['wrestling','greco_roman_wrestling','freestyle_wrestling'],
 'american-football':['american_football'],
 hockeyball:['field_hockey','roller_hockey','inline_hockey','hockeyball'],
 'roller-sports':['roller_skating','skateboarding','speed_skating'],
 'dog-sled':['dog_sled'],
 'paddle-surf':['surfing','stand_up_paddling','sup','wakeboarding','wakeboard','waterskiing'],
 parkour:['parkour'],
 padel:['padel'],
 pickleball:['pickleball'],
 mma:['mma','mixed_martial_arts'],
 bowling:['bowling','tenpin_bowling','nine_pin_bowling'],
 hiking:['hiking','walking','trail_running'],
 'water-polo':['water_polo'],
 nohejbal:['nohejbal'],
 kiting:['kitesurfing','kiteboarding','windsurfing']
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
 bowling_alley:'Bowlingová herna'
};
const inherentSport={
 golf_course:'golf',
 miniature_golf:'golf',
 fitness_centre:'fitness',
 swimming_pool:'swimming',
 horse_riding:'equestrian',
 bowling_alley:'bowling'
};
const query=`[out:json][timeout:240];
area["ISO3166-1"="CZ"]["admin_level"="2"]->.cz;
(
  nwr["leisure"~"^(pitch|sports_centre|sports_hall|stadium|track|ice_rink|swimming_pool|golf_course|miniature_golf|fitness_centre|horse_riding|bowling_alley)$"](area.cz);
  nwr["amenity"~"^(ice_rink|gymnasium)$"](area.cz);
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
const validHttp=value=>{
 const v=String(value||'').trim();
 return /^https?:\/\//i.test(v)?v:null;
};
function sportIdsFor(tags){
 const raw=String(tags.sport||'').split(/[;,]/).map(s=>s.trim().toLowerCase().replace(/\s+/g,'_')).filter(Boolean);
 const ids=[...new Set(raw.map(token=>tokenToSport.get(token)).filter(Boolean))];
 if(!ids.length&&inherentSport[tags.leisure])ids.push(inherentSport[tags.leisure]);
 if(!ids.length&&inherentSport[tags.amenity])ids.push(inherentSport[tags.amenity]);
 return {ids,raw};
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
 if(name==='antukove tenisove kurty sk ricany'||name==='sal pro stolni tenis sk ricany'||name==='mareckova louka')return true;
 return city==='ricany'&&(/antukove tenisove kurty sk ricany|sal pro stolni tenis sk ricany|mareckova louka/.test(name));
}
function makeFacility(element,unknownTokens){
 const tags=element.tags||{};
 if(isExcluded(tags))return null;
 const coord=coordinates(element);if(!coord)return null;
 const leisure=tags.leisure||'',amenity=tags.amenity||'';
 let type=facilityTypes[leisure]||(amenity==='gymnasium'?'Sportovní tělocvična':amenity==='ice_rink'?'Ledová plocha':'Sportoviště');
 const {ids,raw}=sportIdsFor(tags);
 const pitchTypes={football:'Fotbalové hřiště',tennis:'Tenisový kurt',basketball:'Basketbalové hřiště',floorball:'Florbalové hřiště',volleyball:'Volejbalové hřiště',handball:'Házenkářské hřiště',baseball:'Baseballové hřiště',softball:'Softballové hřiště',nohejbal:'Nohejbalové hřiště',hockeyball:'Hokejbalové hřiště'};
 if(leisure==='pitch'&&ids.length===1&&pitchTypes[ids[0]])type=pitchTypes[ids[0]];
 if(leisure==='track'&&ids.includes('athletics'))type='Atletická dráha';
 for(const token of raw)if(!tokenToSport.has(token)&&unknownTokens.size<100)unknownTokens.add(token);
 const explicit=raw.length>0;
 const known=ids.length>0;
 const primary=ids[0]||'unclassified';
 const sportLabels=ids.map(id=>sportById.get(id)?.label).filter(Boolean);
 let confidence=explicit&&known?'high':known?'medium':'low';
 let method=explicit&&known?'osm-sport-tag':known?'osm-facility-type':'unclassified';
 let classificationNote=explicit&&known
  ?'Sport je převzat z výslovného označení sport=* v OpenStreetMap.'
  :known?'Druh sportu je odvozen ze specializovaného typu zařízení v OpenStreetMap, nikoli z fotografie.'
  :'Dostupné mapové údaje neupřesňují druh sportu. Zobrazeno jako nezařazené sportoviště.';
 const fallbackName=known&&sportLabels.length?type+' · '+sportLabels.join(', '):type+' · druh sportu neurčen';
 const id='osm-'+element.type+'-'+element.id;
 const osmType=element.type==='node'?'node':element.type==='way'?'way':'relation';
 const title=String(tags.name||fallbackName).trim();
 return {
  id,name:title,type,
  sport:primary,sports:ids.length?ids:['unclassified'],
  sportLabel:sportLabels.join(', ')||'Nezařazeno',
  coord,approximate:false,
  address:address(tags)||null,
  city:tags['addr:city']||tags['addr:town']||tags['addr:village']||null,
  website:validHttp(tags.website||tags['contact:website']),
  operator:tags.operator||null,
  phone:tags.phone||tags['contact:phone']||null,
  openingHours:tags.opening_hours||null,
  source:'https://www.openstreetmap.org/'+osmType+'/'+element.id,
  sourceLabel:'OpenStreetMap',
  osmId:String(element.id),osmType,
  classificationMethod:method,
  classificationConfidence:confidence,
  classificationNote,
  aerialReviewStatus:'not-reviewed',
  access:tags.access||null
 };
}
const {data,endpoint}=await fetchOverpass();
const unknownTokens=new Set(),byId=new Map();
for(const element of data.elements){
 const facility=makeFacility(element,unknownTokens);
 if(facility)byId.set(facility.id,facility);
}
const compactFacility=facility=>Object.fromEntries(Object.entries(facility).filter(([key,value])=>
 value!==null&&value!==undefined&&!(typeof value==='string'&&!value.trim())&&!(Array.isArray(value)&&!value.length)
));
const facilities=[...byId.values()].map(compactFacility).sort((a,b)=>
 (a.city||'').localeCompare(b.city||'','cs')||a.name.localeCompare(b.name,'cs')
);
if(facilities.length<100)throw Error('Only '+facilities.length+' sport facilities were found; refusing to replace the current dataset with a likely incomplete extract.');
const bySport={};
for(const f of facilities)for(const id of f.sports)bySport[id]=(bySport[id]||0)+1;
const metadata={
 source:'OpenStreetMap contributors',
 sourceUrl:'https://www.openstreetmap.org/copyright',
 endpoint,
 fetchedAt:new Date().toISOString(),
 queryVersion:1,
 facilities:facilities.length,
 classified:facilities.filter(f=>f.sport!=='unclassified').length,
 unclassified:facilities.filter(f=>f.sport==='unclassified').length,
 bySport,
 unknownSportTags:[...unknownTokens].sort()
};
await writeFile(new URL('../sport-facilities.json',import.meta.url),JSON.stringify(facilities)+'\n');
await writeFile(new URL('../sport-facilities-meta.json',import.meta.url),JSON.stringify(metadata,null,2)+'\n');
console.log(JSON.stringify(metadata,null,2));
