import {clubs,leagues,cities} from './data.js';
let supabaseClient=null,accountUser=null,accountNickname='',accountAvatarPath='',accountAvatarUrl='',accountPoints=0,accountSupporter=false;
const PAYPAL_ME_URL='https://www.paypal.com/paypalme/sportovniatlas';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const clubKey=s=>norm(s).replace(/[^a-z0-9]+/g,' ').replace(/^\s*\d+\s*/,'').replace(/\b(telovychovna jednota|sportovni klub|sportovni spolek|fotbalovy klub|fc|fk|sk|tj|afc|mfk|sokol|fotbalovy|fotbalova|klub|z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ').replace(/\s+/g,' ').trim();
const basketballTeamKey=s=>norm(s).replace(/[^a-z0-9]+/g,' ').replace(/\b(basketbalovy|basketbalova|basketbalove|basketball|basket|bk|bc|ba|academy|klub|club|sportovni|sk|tj|sokol|z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ').replace(/\s+/g,' ').trim();
const matchesSportFilter=sport=>filter==='all'||sport===filter;
const clubMatchesFilter=club=>filter==='all'||club.sport===filter||(club.sports||[]).includes(filter);
let venues={},feed=null,selected=clubs.find(c=>c.name==='FC Zbrojovka Brno')||clubs[0],filter='all',map=null,baseStyle=null,mode='auto',night=false,sound=(()=>{const desktop=()=>matchMedia('(hover: hover) and (pointer: fine)').matches;try{const saved=localStorage.getItem('atlasSoundPreferenceV2');return saved===null?desktop():saved==='1'}catch{return desktop()}})(),catalog={},facrCatalog={},facrFeed={},europeFixtures=[],ticketCache={},ticketRequests={},regionalFeed={},openLeague=null,focusUntil=0,sportFacilities=[],sportTypes=[],multisportEvents={},multisportEventRequests={},multisportMeta={},multisportBasketball={},basketballRequests={},basketballCompetitionIndex=null,basketballCompetitionIndexRequest=null,basketballCompetitionCache={},basketballCompetitionRequests={};let footballPitchDataLoaded=false,clubsDataVersion=0,lastVenueDataKey='',lastMarkerSelection=null,lastFacilityDataKey='',lastBiathlonDataKey='',orthophotoVisible=false;
let clubLookupIndex=new Map(),facilitiesByClub=new Map(),linkedClubIds=new Set(),facilitySpatialIndex=new Map(),facilityClubIdsById=new Map(),facilitySpatialIndexReady=false;
let clubCityCentroids=new Map(),clubMapLocationVersion='',clubMapLocationStats=null;
let facrDirectoryByNameCity=new Map(),facrDirectoryByName=new Map();
function rebuildClubLookupIndex(){
 const index=new Map();
 for(const club of clubs)for(const id of [club.id,club.facrId,club.cusDirectoryId,club.cusId,...(club.aliases||[])])
  if(id!=null&&!index.has(String(id)))index.set(String(id),club);
 clubLookupIndex=index;
}
let lookup=id=>id==null?undefined:(clubLookupIndex.get(String(id))||clubs.find(c=>c.id===id||c.facrId===id||c.cusDirectoryId===id||c.cusId===id||c.aliases?.includes(id)));
async function rebuildFacilityClubIndex(){
 const byId=new Map(),byName=new Map(),byCity=new Map(),byVenueName=new Map();
 for(let i=0;i<clubs.length;i++){
  await yieldForLargeData(i);
  const club=clubs[i];
  const key=clubKey(club.name),list=byName.get(key)||[];list.push(club);byName.set(key,list);
  const city=norm(club.city).replace(/\s+/g,' ').trim(),cityList=byCity.get(city)||[];
  if(city)cityList.push(club);
  if(city)byCity.set(city,cityList);
  const venueKey=clubKey(club.venue||'');
  if(venueKey.length>=8){const venues=byVenueName.get(venueKey)||[];venues.push(club);byVenueName.set(venueKey,venues)}
 }
 const compatible=(club,facility)=>sportsForClub(club).some(id=>(facility.sports||[facility.sport]).includes(id));
 // This OSM rink is in Nový Jičín; its legacy CUS relation pointed to a
 // different club in Nový Bydžov. Never restore that cross-city association.
 const invalidHockeyFacilityLinks=new Set(['osm-way-57392317|cus-3602244','osm-way-52213600|cus-3602244']);
 const hockeyFacilityIsLocal=(club,facility)=>{
  if(!sportsForClub(club).includes('hockey')||!(facility.sports||[facility.sport]).includes('hockey'))return true;
  const clubCoord=venues[club.id]?.coord||cities[club.city];
  return Array.isArray(clubCoord)&&Array.isArray(facility.coord)&&distance(clubCoord,facility.coord)<=15000;
 };
 const add=(club,facility)=>{
  if(!club||!compatible(club,facility))return;
  const list=byId.get(club.id)||[];
  if(!list.some(item=>item.id===facility.id))list.push(facility);
  byId.set(club.id,list);
 };
  // Link only explicitly biathlon-tagged shooting ranges. Generic hunting or
  // target-shooting venues are never assumed to be biathlon training sites.
  const isBiathlonShootingRange=facility=>{
   const sports=facility.sports||[facility.sport];
   const identity=norm([facility.name,facility.operator,facility.type,facility.sportLabel].filter(Boolean).join(' '));
   return sports.includes('biathlon')&&(sports.includes('shooting')||/\b(strelnice|strelna|strelby|shooting)\b/.test(identity));
  };
  const officialBiathlonClubs=clubs.filter(isOfficialBiathlonClub);
  for(let i=0;i<sportFacilities.length;i++){
   await yieldForLargeData(i);
   const facility=sportFacilities[i];
   if(!isBiathlonShootingRange(facility)||(facility.clubIds||[]).length||facility.clubId||(facility.clubNames||[]).length)continue;
   let candidate=null,matchType='';
   const cityKey=norm(facility.city).replace(/\s+/g,' ').trim();
   if(cityKey){
    const cityMatches=officialBiathlonClubs.filter(club=>norm(club.city).replace(/\s+/g,' ').trim()===cityKey);
    if(cityMatches.length===1){candidate=cityMatches[0];matchType='biathlon-range-in-municipality'}
   }
   if(!candidate){
    const genericTokens=new Set(['biatlon','biatlonu','biatlonovy','biatlonova','biatlonove','strelnice','strelnici','strelna','strelby','shooting','range','sportovni','areal','sport','hriste']);
    const facilityTokens=clubKey([facility.name,facility.operator].filter(Boolean).join(' ')).split(' ').filter(token=>token.length>=5&&!genericTokens.has(token));
    const nameMatches=officialBiathlonClubs.filter(club=>facilityTokens.some(token=>clubKey(club.name).split(' ').includes(token)));
    if(facilityTokens.length&&nameMatches.length===1){candidate=nameMatches[0];matchType='biathlon-range-name-match'}
   }
   if(!candidate&&Array.isArray(facility.coord)){
    const nearby=officialBiathlonClubs.map(club=>({club,coord:venues[club.id]?.coord||club.location?.coord}))
     .filter(item=>Array.isArray(item.coord)&&item.coord.length===2)
     .map(item=>({...item,distance:distance(facility.coord,item.coord)}))
     .filter(item=>item.distance<=1500);
    if(nearby.length===1){candidate=nearby[0].club;matchType='biathlon-range-unique-nearby'}
   }
   if(!candidate)continue;
   facility.clubIds=[candidate.id];facility.clubId=candidate.id;facility.clubNames=[candidate.name];facility.clubMatch=matchType;
   facility._atlasClubIds=[...(facility._atlasClubIds||[]),candidate.id];
   facility._atlasClubNames=[...(facility._atlasClubNames||[]),candidate.name];
   facility._atlasClubMatch=matchType;
   add(candidate,facility);
  }
 // Exact hockey rink relationships are maintained next to their verified
 // venue coordinates in venues.json. This covers rinks whose OSM sport tag is
 // missing or incorrectly says figure skating, and clubs sharing one rink.
 const facilitiesById=new Map(sportFacilities.map(facility=>[String(facility.id),facility]));
 // Additional exact-address matches from the ČUS directory. These are
 // deliberately explicit; other clubs are not assigned to a rink by proximity.
 const additionalHockeyFacilityIds={
  'cus-3509121':'osm-way-85425116',       // Draci Bílina · Litoměřická 904
  'cus-3109974':'osm-way-16277279',       // HC Letci Letňany · Tupolevova 669
  'cus-3812422':'osm-way-52213600',       // Hokejový klub Jičín · Kollárova 356
  'cus-3813780':'osm-way-38597651',       // HK Kralupy · Mostní 812
  'cus-3503077':'osm-way-187865333',      // Piráti Chomutov · Mostecká 5773
  'cus-3505039':'osm-node-2080175675',    // Bílí Tygři · Jeronýmova 494/20
  'cus-3209071':'osm-way-181169806'       // TJ Slavoj Velké Popovice · Ringhofferova 336
 };
 const hockeyClubs=clubs.filter(item=>sportsForClub(item).includes('hockey'));
 for(let i=0;i<hockeyClubs.length;i++){
  await yieldForLargeData(i);
  const club=hockeyClubs[i];
  const facilityId=venues[club.id]?.facilityId||additionalHockeyFacilityIds[club.id];
  const facility=facilityId?facilitiesById.get(String(facilityId)):null;
  if(!facility||!Array.isArray(facility.coord))continue;
  const existingHockeyIds=[...(facility.clubIds||[]),...(facility.clubId?[facility.clubId]:[])].filter(rawId=>{
   if(invalidHockeyFacilityLinks.has(String(facility.id)+'|'+String(rawId)))return false;
   const linkedClub=lookup(rawId);
   return !linkedClub||!sportsForClub(linkedClub).includes('hockey')||hockeyFacilityIsLocal(linkedClub,facility);
  });
  const hockeyIds=[...new Set([...existingHockeyIds,club.id])];
  const localNames=(facility.clubNames||[]).filter(name=>(byName.get(clubKey(name))||[])
   .some(candidate=>sportsForClub(candidate).includes('hockey')&&hockeyFacilityIsLocal(candidate,facility)));
  facility.sport='hockey';
  facility.sports=[...new Set([...(facility.sports||[]).filter(sport=>sport!=='unclassified'),'hockey'])];
  facility.sportLabel='Lední hokej';
  facility.classificationMethod='curated-hockey-rink';
  facility.classificationConfidence='high';
  facility.classificationNote='Domovský zimní stadion hokejového klubu přiřazen podle ověřené adresy klubu a polohy stadionu.';
  facility._searchText=norm([facility.name,facility.city,facility.address,facility.type,facility.sportLabel,(facility.sports||[]).join(' ')].join(' '));
  facility.clubIds=hockeyIds;
  if(hockeyIds.length===1)facility.clubId=hockeyIds[0];else delete facility.clubId;
  facility.clubNames=[...new Set([...localNames,club.name])];
  facility._atlasClubIds=[...new Set([...(facility._atlasClubIds||[]),club.id])];
  facility._atlasClubNames=[...new Set([...(facility._atlasClubNames||[]),club.name])];
  facility._atlasClubMatch='curated-hockey-home-rink';
  add(club,facility);
 }
 // Recognize clubs and associations embedded in facility names or OSM operators.
 // Use an inverted token index so the match remains fast with tens of thousands
 // of facilities and thousands of clubs.
 const identityStop=new Set(['tělovýchovná','telovychovna','jednota','sportovní','sportovni','oddíl','oddil','klub','spolek','areál','areal','hřiště','hriste','stadion','hala','fotbalové','fotbalovy','atletický','atleticka','basketbalové','tenisové','volejbalové','ledový','zimní','centrum','center','z','s','zs','tj','sk','fk','fc','hc','hk']);
 const identityTokens=value=>[...new Set(clubKey(value||'').split(' ').filter(token=>token.length>=4&&!identityStop.has(token)))];
 const associationMarker=value=>/\b(tj|sk|fk|fc|hc|hk|sokol|spolek|klub|association|club|tělovýchovná|jednota)\b/i.test(String(value||''));
 const clubsByIdentityToken=new Map();
 for(let i=0;i<clubs.length;i++){
  await yieldForLargeData(i);
  const club=clubs[i];
  for(const token of identityTokens(club.name)){
   const bucket=clubsByIdentityToken.get(token)||[];
   bucket.push(club);clubsByIdentityToken.set(token,bucket);
  }
 }
 for(let i=0;i<sportFacilities.length;i++){
  await yieldForLargeData(i);
  const facility=sportFacilities[i];
  const facilityIdentity=[facility.name,associationMarker(facility.operator)?facility.operator:''].filter(Boolean).join(' ');
  const facilityTokens=identityTokens(facilityIdentity);
  if(facilityTokens.length<2)continue;
  const seed=facilityTokens.map(token=>clubsByIdentityToken.get(token)||[]).filter(Boolean).sort((a,b)=>a.length-b.length)[0]||[];
  const identityMatches=[];
  for(const club of seed){
   if(!compatible(club,facility)||!hockeyFacilityIsLocal(club,facility))continue;
   const clubTokens=identityTokens(club.name);
   const overlap=clubTokens.filter(token=>facilityTokens.includes(token));
   const coverage=overlap.length/Math.max(1,Math.min(clubTokens.length,facilityTokens.length));
   if(overlap.length>=2&&coverage>=.66)identityMatches.push(club);
  }
  if(identityMatches.length!==1)continue;
  const club=identityMatches[0];
  add(club,facility);
  facility.clubIds=[...new Set([...(facility.clubIds||[]),club.id])];
  if(facility.clubIds.length===1)facility.clubId=facility.clubIds[0];else delete facility.clubId;
  facility.clubNames=[...new Set([...(facility.clubNames||[]),club.name])];
  facility.clubMatch='name-or-operator';
  facility._atlasClubIds=[...new Set([...(facility._atlasClubIds||[]),club.id])];
  facility._atlasClubNames=[...new Set([...(facility._atlasClubNames||[]),club.name])];
  facility._atlasClubMatch='name-or-operator';
 }
 // Conservative municipality fallback: when a registered club has no explicit
 // venue link, connect it to the one compatible sports facility in its
 // municipality. This deliberately avoids choosing between multiple venues.
 const validMapCoord=value=>Array.isArray(value)&&value.length===2&&value.every(Number.isFinite);
 const genericFacilityTypes=new Set(['sportovni hriste','sportovni hala','sportovni areal','stadion','sportovni telocvicna']);
 const normalizedCity=value=>norm(value||'').replace(/[^a-z0-9]+/g,' ').trim();
 // Build a small spatial grid so this fallback stays fast with tens of
 // thousands of facilities and thousands of registered clubs.
 const fallbackCellSize=.015,fallbackGrid=new Map();
 const fallbackCell=coord=>[Math.floor(coord[0]/fallbackCellSize),Math.floor(coord[1]/fallbackCellSize)];
 for(let i=0;i<sportFacilities.length;i++){
  await yieldForLargeData(i);
  const facility=sportFacilities[i];
  if(!validMapCoord(facility.coord))continue;
  const [x,y]=fallbackCell(facility.coord),key=x+'|'+y,list=fallbackGrid.get(key)||[];
  list.push(facility);fallbackGrid.set(key,list);
 }
 const clubCountBySportCity=new Map();
 for(let i=0;i<clubs.length;i++){
  await yieldForLargeData(i);
  const club=clubs[i];
  const city=normalizedCity(club.city);if(!city)continue;
  for(const sport of sportsForClub(club)){
   const key=sport+'|'+city;clubCountBySportCity.set(key,(clubCountBySportCity.get(key)||0)+1);
  }
 }
 const nearbyFallbackFacilities=(coord,radius)=>{
  const [x,y]=fallbackCell(coord);
  const xSteps=Math.ceil(radius/(111000*Math.cos(50*Math.PI/180)*fallbackCellSize));
  const ySteps=Math.ceil(radius/(111000*fallbackCellSize));
  const found=[];
  for(let dx=-xSteps;dx<=xSteps;dx++)for(let dy=-ySteps;dy<=ySteps;dy++)
   found.push(...(fallbackGrid.get((x+dx)+'|'+(y+dy))||[]));
  return found;
 };
 for(let i=0;i<clubs.length;i++){
  await yieldForLargeData(i);
  const club=clubs[i];
  if(byId.has(club.id))continue;
  const clubSports=sportsForClub(club);
  if(!clubSports.length)continue;
  const location=venues[club.id]||club.location,coord=location?.coord;
  if(!validMapCoord(coord)||location?.locationAccuracy==='unresolved')continue;
  const city=normalizedCity(club.city);
  const approximate=!!(location.approximate||location.municipalityCentroid||location.locationAccuracy==='municipality-centroid');
  const radius=approximate?2800:900,candidates=[];
  for(const facility of nearbyFallbackFacilities(coord,radius)){
   if(!validMapCoord(facility.coord))continue;
   const facilitySports=facility.sports||[facility.sport];
   const explicitCompatible=clubSports.some(id=>facilitySports.includes(id));
   const generic=facilitySports.includes('unclassified')&&genericFacilityTypes.has(normalizedCity(facility.type));
   if(!explicitCompatible&&!generic)continue;
   const facilityCity=normalizedCity(facility.city);
   const sameMunicipality=!!(city&&facilityCity&&city===facilityCity);
   const metres=distance(coord,facility.coord);
   const maxDistance=approximate?(sameMunicipality?2800:1500):900;
   if(metres>maxDistance)continue;
   candidates.push({facility,metres,sameMunicipality,explicitCompatible});
  }
  if(!candidates.length)continue;
  candidates.sort((a,b)=>(b.sameMunicipality-a.sameMunicipality)||(a.metres-b.metres));
  const local=candidates.filter(item=>item.sameMunicipality),pool=local.length?local:candidates;
  let chosen=pool.length===1?pool[0]:null;
  if(!chosen&&!approximate&&pool[1].metres-pool[0].metres>=220)chosen=pool[0];
  if(!chosen)continue;
  const facility=chosen.facility;
  // Generic OSM pitches are only a fallback when they are the sole venue
  // and the municipality has a single club in that sport (football teams
  // may legitimately share the village pitch).
  if(!chosen.explicitCompatible){
   const hasOtherSameSportClub=clubSports.some(id=>(clubCountBySportCity.get(id+'|'+city)||0)>1);
   if(!clubSports.includes('football')&&hasOtherSameSportClub)continue;
  }
  const match=approximate?'unique-compatible-facility-in-municipality':'nearest-compatible-facility';
  add(club,facility);
  facility.clubIds=[...new Set([...(facility.clubIds||[]),...(facility.clubId?[facility.clubId]:[]),club.id])];
  if(facility.clubIds.length===1)facility.clubId=facility.clubIds[0];else delete facility.clubId;
  facility.clubNames=[...new Set([...(facility.clubNames||[]),club.name])];
  facility.clubMatch=match;
  facility._atlasClubIds=[...new Set([...(facility._atlasClubIds||[]),club.id])];
  facility._atlasClubNames=[...new Set([...(facility._atlasClubNames||[]),club.name])];
  facility._atlasClubMatch=match;
 }
 for(let i=0;i<sportFacilities.length;i++){
  await yieldForLargeData(i);
  const facility=sportFacilities[i];
  for(const rawId of facility.clubIds||(facility.clubId?[facility.clubId]:[])){
   if(invalidHockeyFacilityLinks.has(String(facility.id)+'|'+String(rawId)))continue;
   const club=lookup(rawId);
   if(club&&!hockeyFacilityIsLocal(club,facility))continue;
   add(club,facility);
  }
  for(const name of facility.clubNames||[]){
   let matches=(byName.get(clubKey(name))||[]).filter(club=>compatible(club,facility)&&hockeyFacilityIsLocal(club,facility));
   if(matches.length>1&&facility.city){
    const city=norm(facility.city).replace(/\s+/g,' ').trim();
    const local=matches.filter(club=>norm(club.city).replace(/\s+/g,' ').trim()===city);
    if(local.length)matches=local;
   }
   if(matches.length===1)add(matches[0],facility);
  }
  // Also match a club's published home-ground name to an OSM facility in
  // the same municipality. This links venues such as "Zimní stadion" even
  // when the club is named differently, without matching venues elsewhere.
  const city=norm(facility.city).replace(/\s+/g,' ').trim();
  const facilityName=clubKey(facility.name||facility.operator||'');
  if(facilityName.length>=8){
   const venueMatches=(byVenueName.get(facilityName)||[]).filter(club=>compatible(club,facility)&&hockeyFacilityIsLocal(club,facility));
   if(city){
    const local=venueMatches.filter(club=>norm(club.city).replace(/\s+/g,' ').trim()===city);
    for(const club of local)add(club,facility);
   }else if(venueMatches.length===1){
    // No address: accept only a globally unique exact home-venue name.
    add(venueMatches[0],facility);
   }
  }
  // Exact facility-name ↔ club-name matching. Require the same sport and
  // municipality; without a municipality, accept only one global candidate.
  // Exact club-name matches may be recorded in either the facility name
  // or its operator field. Require the same sport and municipality.
  const identityNames=[facility.name,facility.operator].map(value=>clubKey(value||'')).filter(value=>value.length>=8);
  for(const identityName of new Set(identityNames)){
   const nameMatches=(byName.get(identityName)||[]).filter(club=>compatible(club,facility)&&hockeyFacilityIsLocal(club,facility));
   const identityMatches=city
    ?nameMatches.filter(club=>norm(club.city).replace(/\s+/g,' ').trim()===city)
    :nameMatches.length===1?nameMatches:[];
   if(identityMatches.length===1){
    const club=identityMatches[0];
    add(club,facility);
    facility._atlasClubIds=[...new Set([...(facility._atlasClubIds||[]),club.id])];
    facility._atlasClubNames=[...new Set([...(facility._atlasClubNames||[]),club.name])];
    facility._atlasClubMatch='exact-club-name-in-municipality';
   }
  }
 }
 // The senior men's teams of Zbrojovka and Artis share the Srbská stadium.
 // Link both legacy club records to the same physical facility marker.
 const sharedSrbská=sportFacilities.find(f=>f.id==='osm-way-1483322104');
 if(sharedSrbská){
  for(const id of ['club-6','club-7']){
   const club=clubs.find(c=>c.id===id);if(!club)continue;
   add(club,sharedSrbská);
   sharedSrbská.clubIds=[...new Set([...(sharedSrbská.clubIds||[]),id])];
   sharedSrbská.clubNames=[...new Set([...(sharedSrbská.clubNames||[]),club.name])];
   sharedSrbská._atlasClubIds=[...new Set([...(sharedSrbská._atlasClubIds||[]),id])];
   sharedSrbská._atlasClubNames=[...new Set([...(sharedSrbská._atlasClubNames||[]),club.name])];
  }
 }
 facilitiesByClub=byId;linkedClubIds=new Set(byId.keys());
 const byFacilityId=new Map();
 for(const [clubId,items] of byId){
  for(const facility of items){
   const key=String(facility.id),ids=byFacilityId.get(key)||[];
   if(!ids.includes(clubId))ids.push(clubId);
   byFacilityId.set(key,ids);
  }
 }
 facilityClubIdsById=byFacilityId;
}
async function rebuildFacilitySpatialIndex(records=sportFacilities){
 // Add only newly received facilities to the existing spatial index.
 // Re-scanning every previously loaded area after each map pan caused
 // cumulative work and unnecessary pauses on mobile devices.
 const index=facilitySpatialIndexReady?facilitySpatialIndex:new Map(),cellSize=.1;
 for(let i=0;i<records.length;i++){
  if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
  const facility=records[i];
  if(!Array.isArray(facility.coord)||facility.coord.length!==2)continue;
  const x=Math.floor(facility.coord[0]/cellSize),y=Math.floor(facility.coord[1]/cellSize),key=x+'|'+y;
  const bucket=index.get(key);
  if(bucket)bucket.push(facility);else index.set(key,[facility]);
 }
 facilitySpatialIndex=index;
 facilitySpatialIndexReady=true;
}
let basketballFacilityLinksData=null,basketballFacilityLinksRequest=null,basketballFacilityLinksAppliedVersion='';
async function applyBasketballFacilityLinks(){
 if(!sportFacilities.length)return;
 try{
  if(!basketballFacilityLinksData){
   if(!basketballFacilityLinksRequest){
    basketballFacilityLinksRequest=(async()=>{
     const response=await fetch('/basketball-facility-links.json',{cache:'default'});
     if(!response.ok)throw Error('Basketbalové vazby na kluby nejsou dostupné.');
     const data=await response.json();
     if(!Array.isArray(data.links))throw Error('Soubor vazeb basketbalových klubů nemá správný formát.');
     basketballFacilityLinksData=data;return data;
    })().finally(()=>{basketballFacilityLinksRequest=null});
   }
   await basketballFacilityLinksRequest;
  }
  const version=String(clubsDataVersion)+'|'+String(sportFacilities.length);
  if(version===basketballFacilityLinksAppliedVersion)return;
  const facilitiesById=new Map(sportFacilities.map(f=>[String(f.id),f]));
  let applied=0,unresolved=0;
  for(const link of basketballFacilityLinksData.links){
   const facility=facilitiesById.get(String(link.facilityId));if(!facility)continue;
   const linked=(link.clubIds||[]).map(lookup).filter(c=>c&&sportsForClub(c).includes('basketball'));
   if(!linked.length){unresolved++;continue}
   const ids=[...new Set([...(facility.clubIds||[]),...(facility.clubId?[facility.clubId]:[]),...linked.map(c=>c.id)])];
   facility.clubIds=ids;if(ids.length===1)facility.clubId=ids[0];else delete facility.clubId;
   facility.clubNames=[...new Set([...(facility.clubNames||[]),...(link.clubNames||[]),...linked.map(c=>c.name)])];
   facility.clubMatch=link.method||'cbf-home-venue';
   facility._atlasClubIds=[...new Set([...(facility._atlasClubIds||[]),...linked.map(c=>c.id)])];
   facility._atlasClubNames=[...new Set([...(facility._atlasClubNames||[]),...linked.map(c=>c.name)])];
   facility._atlasClubMatch=facility.clubMatch;
   const sports=[...(facility.sports||[facility.sport]).filter(Boolean)];
   if(!sports.includes('basketball'))sports.push('basketball');
   facility.sports=[...new Set(sports)];
   if(!facility.sport||facility.sport==='unclassified')facility.sport='basketball';
   facility.sportLabel='Basketbal';
   facility.classificationMethod='cbf-home-venue';facility.classificationConfidence='high';
   facility.classificationNote='Vazba basketbalového klubu vychází z oficiálního rozpisu ČBF nebo jednoznačné shody názvu klubu a sportoviště.';
   applied++;
  }
  if(!applied)return;
  rebuildClubLookupIndex();await rebuildFacilityClubIndex();await anchorClubsToFacilities();
  basketballFacilityLinksAppliedVersion=unresolved?version+'|partial':version;
  clubsDataVersion++;lastVenueDataKey='';lastFacilityDataKey='';
  updateSportFilterOptions();updateMarkers();if(selected)renderDetail();
  console.info('Basketball club-to-venue links loaded:',{links:basketballFacilityLinksData.links.length,applied,unresolved});
 }catch(error){console.warn('Basketball club-to-venue links are not available:',error.message)}
}
function facilitiesInBounds(bounds,pad=0){
 if(!bounds)return [];
 const cellSize=.1,xMin=Math.floor((bounds.getWest()-pad)/cellSize),xMax=Math.floor((bounds.getEast()+pad)/cellSize);
 const yMin=Math.floor((bounds.getSouth()-pad)/cellSize),yMax=Math.floor((bounds.getNorth()+pad)/cellSize);
 const found=[];
 for(let x=xMin;x<=xMax;x++)for(let y=yMin;y<=yMax;y++){const bucket=facilitySpatialIndex.get(x+'|'+y);if(bucket)found.push(...bucket)}
 return found;
}
rebuildClubLookupIndex();
let startupPhase='načítání základních dat',stateWarmupTimer=null,stateWarmupStartedAt=Date.now();
const randomId=()=>globalThis.crypto?.randomUUID?.()||('atlas-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2));
let visitor,session=randomId();
try{visitor=localStorage.getItem('atlasVisitor')||randomId();localStorage.setItem('atlasVisitor',visitor)}catch{visitor=randomId()}
function metric(event,c){fetch('/api/visit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visitor,session,event,club:c?.id,name:c?.name}),keepalive:true}).catch(()=>{})}
metric('visit');setInterval(()=>metric('heartbeat'),30000);
let facrFixtureRequests={};
async function loadFacrFixtures(id){
 if(!facrCatalog[id]||facrFixtureRequests[id])return;
 let current=facrFeed[id]||{};
 if(Date.now()-(current.fixturesCheckedAt||0)<15000)return;
 facrFixtureRequests[id]=true;
 facrFeed[id]={...current,fixturesPending:true,fixtures:current.fixtures||[],rows:current.rows||[]};
 try{
  let r=await fetch('/api/facr-fixtures?id='+encodeURIComponent(id),{cache:'no-store'});
  if(!r.ok)throw Error();
  let fresh=await r.json(),old=facrFeed[id]||current;
  facrFeed[id]={...old,rows:fresh.rows?.length?fresh.rows:(old.rows||[]),
   fixtures:Array.isArray(fresh.fixtures)?fresh.fixtures:(old.fixtures||[]),
   fixturesError:fresh.fixturesError||null,fixturesPending:false,
   fixturesCheckedAt:Date.now(),checkedAt:fresh.checkedAt||old.checkedAt||Date.now()};
  if(!facrFeed[id].error)bindFacrClubs(id,facrFeed[id]);
  try{let saved=JSON.stringify(facrFeed[id]);if(saved.length<750000)localStorage.setItem('sportatlas-facr-'+id,saved)}catch{}
 }catch{
  let old=facrFeed[id]||current;
  facrFeed[id]={...old,fixturesPending:false,fixturesCheckedAt:Date.now()};
 }finally{
  delete facrFixtureRequests[id];
  if(selected?.facr&&selected.league===id)renderDetail();
  updateMarkers();
 }
}
async function loadFacr(id){
 if(!facrCatalog[id])return;
 // Reuse the last successful response from this browser immediately, even
 // after the free hosting instance has gone to sleep and lost its memory cache.
 if(!facrFeed[id]){
  try{
   let saved=JSON.parse(localStorage.getItem('sportatlas-facr-'+id)||'null');
   if(saved&&Array.isArray(saved.rows)&&Array.isArray(saved.fixtures)){
    facrFeed[id]=saved;bindFacrClubs(id,saved);
    if(selected?.facr&&selected.league===id)renderDetail();
   }
  }catch{}
 }
 if(facrFeed[id]?.pending)return;
 let age=Date.now()-(facrFeed[id]?.checkedAt||0);
 if(age<(facrFeed[id]?.error?300000:15000)){
  loadFacrFixtures(id);
  return;
 }
 let stale=facrFeed[id]&&!facrFeed[id].error?facrFeed[id]:null;
 facrFeed[id]={...(stale||{}),pending:true,rows:stale?.rows||[],fixtures:stale?.fixtures||[]};
 try{
  let r=await fetch('/api/facr?id='+encodeURIComponent(id),{cache:'no-store'});
  if(!r.ok)throw Error();
  let fresh=await r.json();
  if(fresh.error){
   facrFeed[id]=stale?{...stale,pending:false,stale:true,checkedAt:Date.now(),lastError:fresh.message||null}:{...fresh,pending:false,checkedAt:Date.now()};
  }else{
   facrFeed[id]={...(stale||{}),...fresh,pending:false,
    rows:Array.isArray(fresh.rows)?fresh.rows:(stale?.rows||[]),
    fixtures:fresh.fixturesPending?(stale?.fixtures||[]):(Array.isArray(fresh.fixtures)?fresh.fixtures:(stale?.fixtures||[])),
    fixturesCheckedAt:fresh.fixturesPending?0:(fresh.checkedAt||Date.now())};
   bindFacrClubs(id,facrFeed[id]);
   try{let saved=JSON.stringify(facrFeed[id]);if(saved.length<750000)localStorage.setItem('sportatlas-facr-'+id,saved)}catch{}
  }
 }catch{
  facrFeed[id]=stale?{...stale,pending:false,stale:true,checkedAt:Date.now()}:{error:true,pending:false,rows:[],fixtures:[],checkedAt:Date.now()};
 }
 if(selected?.facr&&selected.league===id)renderDetail();
 updateMarkers();
 // Match-list pagination runs independently; the table can be read now.
 loadFacrFixtures(id);
}
function bindFacrClubs(league,data){
 const key=s=>clubKey(s),teams=new Map();
 for(const row of data.rows||[])if(row.name&&row.clubId)teams.set(row.clubId,{id:row.clubId,name:row.name});
 for(const match of data.fixtures||[]){
  if(match.home&&match.homeId)teams.set(match.homeId,{id:match.homeId,name:match.home});
  if(match.away&&match.awayId)teams.set(match.awayId,{id:match.awayId,name:match.away});
 }
 for(const team of teams.values()){
  let existing=lookup(team.id);
  if(existing){
   existing.facr=true;existing.directoryOnly=false;existing.league=league;
   existing.leagues=[...new Set([...(existing.leagues||[]),league])];
   continue;
  }
  let matches=clubs.filter(x=>x.sport==='football'&&key(x.name)===key(team.name));
  if(matches.length===1){
   let club=matches[0];
   club.facr=true;club.directoryOnly=false;club.facrId=team.id;
   club.aliases=[...new Set([...(club.aliases||[]),team.id])];
   club.league=league;club.leagues=[...new Set([...(club.leagues||[]),league])];
   if(!club.officialWebsite)club.website=facrCatalog[league]?.url||'https://www.fotbal.cz/souteze';
   continue;
  }
  // Keep a newly discovered team available even if it is not yet in the map catalogue.
  if(!clubs.some(x=>x.sport==='football'&&key(x.name)===key(team.name))){
   const home=(data.fixtures||[]).find(m=>(m.homeId===team.id||m.awayId===team.id)&&m.venue);
   clubs.push({id:team.id,facrId:team.id,name:team.name,sport:'football',facr:true,league,leagues:[league],city:'',venue:home?.venue||'',website:facrCatalog[league]?.url||'https://www.fotbal.cz/souteze'});
  }
 }
}
function requestTicket(c,m){
 if(!m||m.status!=='scheduled'||c.facr||c.directoryOnly||c.sport!=='football')return;
 let key=c.id+'|'+m.timestamp+'|'+m.home+'|'+m.away;
 if(key in ticketCache||ticketRequests[key])return;
 ticketRequests[key]=true;
 let opponent=m.homeId===c.id?m.away:m.home;
 fetch('/api/tickets?'+new URLSearchParams({club:c.id,opponent,date:m.timestamp})).then(r=>r.ok?r.json():{}).catch(()=>({})).then(v=>{ticketCache[key]=v;delete ticketRequests[key];if(selected===c)renderDetail()});
}
function ticketKey(c,m){return c.id+'|'+m.timestamp+'|'+m.home+'|'+m.away}

let footballMap={pitches:[],clubs:[]};
let ticketPortals={},sportmapIndex={},profileRequests={},profileFixtures={},clubWebProfiles={},clubWebRequests={};
async function enrichProfile(c){
 if(c.sport!=='football'||!c.directoryOnly&&!c.facr||profileRequests[c.id])return;
 let key=clubKey(c.name).replaceAll(' ','-'),slugs=sportmapIndex[key]||[];
 let exact=norm(c.name).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 let slug=slugs.includes(exact)?exact:slugs.length===1?slugs[0]:null;if(!slug)return;
 profileRequests[c.id]=true;
 try{
  let r=await fetch('/api/profile?slug='+encodeURIComponent(slug));if(!r.ok)return;let p=await r.json();
  if(p.name&&clubKey(p.name)!==clubKey(c.name))return;
  c.profileSource=p.source;c.competitionHint=p.hint;c.profileAddress=p.address;if(p.logo&&!c.logo)c.logo=p.logo;
  if(p.official&&!c.officialWebsite){c.website=p.official;c.officialWebsite=true}
  profileFixtures[c.id]=(p.matches||[]).flatMap(m=>{
   let a=m.match_detail?.match(/^Zápas: (.+?) : (.+?) \((\d{1,2})\.(\d{1,2})\.(\d{4}) (\d{1,2}):(\d{2})\)$/);
   if(!a)return [];let [,home,away,day,month,year,h,min]=a;
   let own=clubKey(c.name),isHome=clubKey(home).includes(own),isAway=clubKey(away).includes(own);if(!isHome&&!isAway)return [];
   let timestamp=new Date(+year,+month-1,+day,+h,+min).getTime();if(timestamp<=Date.now())return [];
   return [{home,away,homeId:isHome?(c.facrId||c.id):null,awayId:isAway?(c.facrId||c.id):null,status:'scheduled',timestamp,start:day+'. '+month+'. '+year+' '+h+':'+min,competition:m.match_comp?.replace(/^Soutěž: /,''),url:p.source,sourceLabel:'Sportmap · neoficiální zdroj'}];
  });
  if(c.directoryOnly||c.facr){
   const hints=[p.hint,...(p.matches||[]).map(m=>m.match_comp||'')].filter(Boolean);
   const possible=[...new Map(hints.flatMap(suggestCompetitions).map(x=>[x.id,x])).values()];
   if(possible.length===1){
    c.league=possible[0].id;c.leagues=[...new Set([...(c.leagues||[]),c.league])];
    c.facr=true;c.directoryOnly=false;
    await loadFacr(possible[0].id);
    if(selected===c)renderDetail();
   }
  }
  if(selected===c)renderDetail();
 }catch{}
}
let regionRequests={},matchDetails={},detailRequests={};
async function loadMatch(m){
 if(!m?.url||m.url in matchDetails||detailRequests[m.url])return;
 detailRequests[m.url]=true;
 try{let r=await fetch('/api/match?url='+encodeURIComponent(m.url));matchDetails[m.url]=r.ok?await r.json():null}
 catch{matchDetails[m.url]=null}
 finally{delete detailRequests[m.url];renderDetail();updateMarkers()}
}
function venueMatches(m,c){
 let text=norm(matchDetails[m?.url]?.venue||'').replace(/[^a-z0-9]/g,''),v=venues[c.id];
 let home=venues[m?.homeId]?.coord;
 if(!text||!v?.coord||!home||distance(home,v.coord)>100)return false;
 let names=[v.label,c.venue];
 if(c.id==='club-0')names.push('Stadion Sparty na Letné','epet arena');
 if(c.id==='club-17')names=['Seifertova ulice','stadion Viktoria Žižkov'];
 return names.some(n=>{let k=norm(n||'').replace(/[^a-z0-9]/g,'');return k.length>5&&text.includes(k)});
}
async function loadRegion(id){
 if(!catalog[id])return;
 if(regionRequests[id])return regionRequests[id];
 return regionRequests[id]=(async()=>{
 try{
  let r=await fetch('/api/regional?id='+encodeURIComponent(id),{cache:'no-store'});if(!r.ok)throw Error();
  regionalFeed[id]=await r.json();
 }catch{regionalFeed[id]={error:true,rows:[],fixtures:[]}}
 finally{delete regionRequests[id];document.dispatchEvent(new Event('league-data'))}
 })();
}
function preferredFootballLeague(c){
 if(c?.sport!=='football')return c?.league||null;
 // The senior Zbrojovka side has its own FAČR identity; do not let an
 // identically named U17/U19 record replace the first team in the club panel.
 if(c.id==='club-6'||clubKey(c.name)==='fc zbrojovka brno'){
  const adultId='b905e7e9-cfe2-4606-92da-eb0e02dd8ccc';
  if(facrCatalog[adultId]){
   c.facr=true;c.directoryOnly=false;c.facrId='198344';c.aliases=[...new Set([...(c.aliases||[]),'198344'])];
   c.league=adultId;c.leagues=[...new Set([...(c.leagues||[]),adultId])];
   return adultId;
  }
 }
 const ids=[...new Set([...(c.leagues||[]),c.league].filter(id=>id&&facrCatalog[id]))];
 const adult=ids.filter(id=>/\bMuži\b/i.test(facrCatalog[id]?.type||''));
 const youth=ids.filter(id=>/Dorost|Žáci|Přípravka/i.test(facrCatalog[id]?.type||''));
 return adult[0]||youth[0]||c.league||ids[0]||null;
}
function standingFor(c){
 const league=c?.sport==='football'&&(c.facr||c.id==='club-6'||clubKey(c.name)==='fc zbrojovka brno')?preferredFootballLeague(c):c.league;
 if(c.facr)return facrFeed[league]?.rows.find(r=>r.clubId===(c.facrId||c.id)||c.aliases?.includes(r.clubId)||clubKey(r.name)===clubKey(c.name));
 return catalog[league]?regionalFeed[league]?.rows.find(r=>r.clubId===c.id):feed?.standings?.[c.id]
}
function fixturesFor(c){
 let all=c.facr?facrFeed[c.league]?.fixtures:catalog[c.league]?regionalFeed[c.league]?.fixtures:feed?.fixtures?.[c.league];
 if(c.sport==='hockey')all=feed?.fixtures?.[c.league]||all;
 const id=c.facrId||c.id;
 const hockeyKey=value=>String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/^(?:hc|hk|bk|lhk|ihc|shkm|sk)\s+/,'').replace(/\s+(?:a s|s r o)$/,'').trim();
 const clubNames=new Set([c.name,...(c.aliases||[])].map(hockeyKey).filter(Boolean));
 const sameTeam=value=>c.sport==='hockey'&&clubNames.has(hockeyKey(value));
 let primary=[...(all||[]),...europeFixtures].filter(m=>m.homeId===id||m.awayId===id||m.clubId===id||c.aliases?.includes(m.homeId)||c.aliases?.includes(m.awayId)||sameTeam(m.home)||sameTeam(m.away));
 // Some official hockey scoreboard entries share one competition URL. Deduplicate
 // by the actual fixture identity, never by that shared URL.
 let combined=[...primary,...(profileFixtures[c.id]||[])],seen=new Set();
 return combined.filter(m=>{
  let key=c.sport==='hockey'?[m.homeId||hockeyKey(m.home),m.awayId||hockeyKey(m.away),m.timestamp||'',m.url?.includes('/game/detail/')?m.url:''].join('|'):m.url||[m.home,m.away,m.timestamp].join('|');
  if(seen.has(key))return false;seen.add(key);return true;
 });
}
function stadiumGames(c){
 let point=venues[c.id]?.coord;if(!point||c.facr||venues[c.id]?.approximate)return [];
 return [...Object.values(feed?.fixtures||{}),...Object.values(regionalFeed).map(r=>r.fixtures||[])].flat()
  .filter(m=>venues[m.homeId]?.coord&&distance(point,venues[m.homeId].coord)<100);
}
const projects={
 'club-4':{text:'Město připravuje projekt Nové Bazaly na místě bývalého stadionu. Jde o jinou lokalitu než současný Městský stadion.',url:'https://www.ostrava.cz/cs/o-meste/aktualne/ostrava-schvalila-smlouvu-na-projektovou-dokumentaci-novych-bazalu'},
 'club-6':{text:'Brno připravuje záměr nového fotbalového stadionu za Lužánkami. Současný stadion klubu je na jiné lokalitě.',url:'https://cosedeje.brno.cz/w/fotbalovy-stadion-za-luzankami-radni-projednali-dalsi-postup'}
};
const empty=()=>({type:'FeatureCollection',features:[]});
function sportConfig(id){const sport=sportTypes.find(s=>s.id===id);return sport?{...sport,...(atlasFederationOverrides[id]||{})}:null}
function sportsForClub(c){return [...new Set([...(c.sports||[]),...(c.sport?[c.sport]:[])])].filter(Boolean)}
function sportColorExpression(){
 // style.load can fire before sports.json finishes downloading. An empty
 // match expression is invalid MapLibre syntax and aborts all marker layers.
 if(!sportTypes.length)return '#81908f';
 const e=['match',['get','sport']];
 for(const s of sportTypes)e.push(s.id,s.color);
 e.push('#81908f');return e;
}
function updateSportMapStyles(){
 if(!map)return;
 const color=sportColorExpression();
 for(const id of ['venue-dot','venue-candidate','sport-facility-dot','football-pitches'])if(map.getLayer(id)){
  const paint=id==='venue-dot'?['case',['boolean',['feature-state','live'],false],'#e66c32',color]:color;
  try{map.setPaintProperty(id,'circle-color',paint)}catch{}
 }
 const selectedColor=filter==='all'?'#344e54':sportConfig(filter)?.color||'#344e54';
 for(const id of ['venue-clusters','sport-facility-clusters'])if(map.getLayer(id))try{map.setPaintProperty(id,'circle-color',selectedColor)}catch{}
 if(map.getLayer('football-pitch-clusters'))try{map.setPaintProperty('football-pitch-clusters','circle-color',sportConfig('football')?.color||'#c64b48')}catch{}
}
function expandCluster(sourceId,feature){
 const source=map?.getSource(sourceId);if(!source||feature?.properties?.cluster_id==null)return;
 source.getClusterExpansionZoom(feature.properties.cluster_id,(error,zoom)=>{
  if(!error&&Number.isFinite(zoom))map.easeTo({center:feature.geometry.coordinates,zoom,duration:450});
 });
}
let lastSelectedFeatureId=null,lastLiveFeatureIds=new Set();
function updateVenueFeatureStates(){
 if(!map?.getSource('venues'))return;
 try{
  if(lastSelectedFeatureId&&lastSelectedFeatureId!==selected?.id)map.setFeatureState({source:'venues',id:lastSelectedFeatureId},{selected:false});
  if(selected?.id)map.setFeatureState({source:'venues',id:selected.id},{selected:true});
  const current=new Set(),seen=new Set();
  const sources=[...Object.values(feed?.fixtures||{}).flat(),...Object.values(regionalFeed).flatMap(entry=>entry?.fixtures||[]),...(europeFixtures||[])];
  for(const match of sources){
   if(match?.status!=='live'||!match.homeId||seen.has(match.homeId))continue;
   seen.add(match.homeId);
   const club=lookup(match.homeId),venue=club&&venues[club.id];
   if(!club||club.facr||club.directoryOnly||!venue?.coord||venue.approximate)continue;
   if((match.venueVerified||venueMatches(match,club))&&Date.now()-(catalog[club.league]?regionalFeed[club.league]?.checkedAt:feed?.checkedAt)<120000)current.add(club.id);
  }
  for(const id of lastLiveFeatureIds)if(!current.has(id))map.setFeatureState({source:'venues',id},{live:false});
  for(const id of current)if(!lastLiveFeatureIds.has(id))map.setFeatureState({source:'venues',id},{live:true});
  lastLiveFeatureIds=current;lastSelectedFeatureId=selected?.id||null;
 }catch{}
}
function updateSportFilterOptions(){
 const select=$('#sportFilter');if(!select)return;
 const groups=[
  ['league','Ligové a týmové sporty'],
  ['events','Závodní a individuální sporty'],
  ['directory','Ostatní kluby a oddíly'],
  ['facility','Fitness a cvičiště']
 ];
 select.innerHTML='<option value="all">Všechny sporty</option>'+
  groups.map(([kind,label])=>'<optgroup label="'+esc(label)+'">'+sportTypes.filter(s=>s.mode===kind).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.label)+'</option>').join('')+'</optgroup>').join('');
 select.value=filter;
 const color=$('#sportFilterColor');if(color)color.style.background=filter==='all'?'#81908f':sportConfig(filter)?.color||'#81908f';
 updateSportMapStyles();
}
function setSportFilter(value){
 filter=value||'all';
 // The nationwide ČUS directory is only needed after a visitor chooses a
 // specific sport. Keep the default all-sports view lightweight on phones.
 if(filter!=='all')ensureMobileDirectoryLoaded();
 const color=$('#sportFilterColor');if(color)color.style.background=filter==='all'?'#81908f':sportConfig(filter)?.color||'#81908f';
 updateSportMapStyles();
 updateMarkers();
 if(selected)renderDetail();
 if($('#search'))$('#search').oninput({target:$('#search')});
}
function rebuildFacrDirectoryIndex(records){
 facrDirectoryByNameCity=new Map();facrDirectoryByName=new Map();
 for(const club of Object.values(records||{})){
  if(!club?.name||!club?.city)continue;
  const name=clubKey(club.name),city=norm(club.city),key=name+'|'+city;
  const list=facrDirectoryByNameCity.get(key)||[];list.push(club);facrDirectoryByNameCity.set(key,list);
  const names=facrDirectoryByName.get(name)||[];names.push(club);facrDirectoryByName.set(name,names);
 }
}
function linkClubToFacrCompetition(club,raw,sports){
 if(!sports.includes('football')||(club.facr&&club.league))return false;
 const name=clubKey(raw.name||club.name),city=norm(raw.city||club.city).replace(/\s+/g,' ').trim();
 if(name.length<4)return false;
 let matches=city?facrDirectoryByNameCity.get(name+'|'+city)||[]:[];
 if(!matches.length){
  const sameName=facrDirectoryByName.get(name)||[];
  const uniquePlaces=new Set(sameName.map(item=>norm(item.city).replace(/\s+/g,' ').trim()));
  if(uniquePlaces.size===1)matches=sameName;
 }
 if(!matches.length)return false;
 // Some FAČR registrations have duplicate whitespace variants. Merge only
 // identical official club names in the same municipality.
 const canonical=value=>norm(value).replace(/[^a-z0-9]+/g,' ').replace(/^\s*\d+\s*/,'').replace(/\b(z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ').replace(/\s+/g,' ').trim();
 const identities=new Set(matches.map(item=>canonical(item.name)+'|'+canonical(item.city)));
 if(identities.size!==1)return false;
 const official=matches[0];
 const validLeagues=[...new Set(matches.flatMap(item=>item.leagues||[]).filter(id=>facrCatalog[id]))];
 if(!validLeagues.length)return false;
 const league=validLeagues.find(id=>/Muži/i.test(facrCatalog[id]?.type||''))||validLeagues[0];
 const officialIds=matches.map(item=>item.id||item.facrId).filter(Boolean);
 club.facr=true;club.directoryOnly=false;
 if(!club.facrId||!officialIds.includes(club.facrId))club.facrId=officialIds[0]||club.facrId;
 club.league=club.league&&validLeagues.includes(club.league)?club.league:league;
 club.leagues=[...new Set([...(club.leagues||[]),...validLeagues])];
 club.aliases=[...new Set([...(club.aliases||[]),...officialIds])];
 if(!club.officialWebsite)club.website=facrCatalog[club.league]?.url||official.website||'https://www.fotbal.cz/souteze';
 return true;
}
const biathlonLocationOverrides={
 'csb-114':{coord:[16.9863539,49.5144450],label:'Střelnice Zdětín · tréninkový areál',approximate:false,source:'https://biatlon-prostejov.webnode.cz/nas-tym/mapa-/',coordinateSource:'https://vikendo.cz/events/orientacni-beh-hanacka-oblast'},
 'csb-141':{coord:[17.988613888889,49.328945555556],label:'Rokytnice 439 · Vsetín',approximate:false,source:'https://www.biatlon.cz/o-svazu/kluby',coordinateSource:'https://firmy.euro.cz/misto-vsetin-michala-urbanka-439-0-24291676'},
 'csb-214':{coord:[17.992096499957086,49.3307829924649],label:'Rokytnice 490 · Vsetín',approximate:false,source:'https://www.biatlon.cz/o-svazu/kluby',coordinateSource:'https://regiony.kurzy.cz/vsetin/rokytnice-cast/490/'},
 'csb-133':{coord:[17.4705425,49.169328333333],label:'Halenkovice 470 · sídlo klubu',approximate:false,source:'https://obec.halenkovice.cz/zivot-v-obci/kluby-a-spolkova-cinnost',coordinateSource:'https://firmy.euro.cz/misto-halenkovice-470-0-3923975'},
 'csb-63':{coord:[16.395789166667,49.2129075],label:'Zahradní 525 · Říčany u Brna',approximate:false,source:'https://www.ricanyubrna.cz/organizace/klub-biatlonu/',coordinateSource:'https://firmy.euro.cz/misto-ricany-zahradni-525-0-13246682'},
 'csb-46':{coord:[16.642200555556,49.184213055556],label:'Kneslova 697/28 · Brno-Černovice',approximate:false,locationAccuracy:'exact-address',source:'https://www.biatlon.cz/o-svazu/kluby',coordinateSource:'https://www.podnikatel.cz/rejstrik/adresa/kneslova-697-28-brno-61800-19347677/'}
};
const biathlonOfficialWebsites={
 2:'https://kapslovna.cz/',
 64:'https://www.biatlonpraha.cz/',
 215:'https://skrover.cz/',
 217:'https://www.atomtemelin.cz/',
 190:'https://www.skistrakonice.cz/',
 208:'https://www.biatlonzadov.cz/',
 84:'https://biatlon-stmpl.tode.cz/',
 196:'https://www.skisumava.cz/',
 12:'https://www.biatlon-blansko.cz/',
 46:'https://www.strelkabrno.cz/',
 207:'https://bk-ostrov.cz/',
 209:'https://www.bcm-krusnehory.cz/',
 57:'https://www.arealeduard.cz/',
 203:'https://biatlon.atletika-sokolov.com/',
 195:'https://www.lkjasan.cz/',
 193:'https://www.krkonose-vrchlabi.cz/',
 111:'https://www.kbjilemnice.cz/',
 120:'https://www.biatlonliberec.cz/',
 73:'https://bkmanusice.estranky.cz/',
 113:'https://sgjablonec.wordpress.com/',
 33:'https://www.skpjablonec.cz/',
 198:'https://biatlon-ostrava.webnode.cz/',
 79:'https://www.biatlon-bridlicna.cz/',
 175:'https://biatlonporuba.webnode.cz/',
 177:'https://biatlonorlova.websnadno.cz/',
 210:'https://www.msk-orlova.cz/',
 218:'https://teampustevny.cz/',
 197:'https://www.avzo-cr.cz/',
 114:'https://www.biatlonpv.cz/',
 181:'https://www.fortex-ski.cz/',
 11:'https://www.biatlonletohrad.cz/',
 55:'https://www.elanzruc.cz/',
 52:'https://www.kbchlumcany.cz/',
 116:'https://www.biatlonlitice.cz/',
 88:'https://www.tatran-alpalouka.cz/tatran',
 65:'https://www.biatlonberoun.cz/',
 194:'https://www.biatlonklecany.banda.cz/',
 106:'https://www.kbtrefa.8u.cz/'
};
const biathlonOfficialLogos={
 114:{url:'https://www.skmpv.cz/wp-content/uploads/2023/06/klub-biatlonu-pv-logo.jpg',page:'https://www.skmpv.cz/biatlon/'}
};
const biathlonWebsiteSource='https://www.biatlon.cz/kde-zacit-s-biatlonem/';
const isOfficialBiathlonClub=club=>Number(club?.biathlonEvidenceId)>0&&club?.biathlonEvidenceStatus==='ACTIVE'&&club?.biathlonEvidenceSource==='https://evidence.biatlon.cz/';
const atlasDirectorySportIds=new Set(['floorball','tennis','volleyball','handball','badminton','table-tennis','rugby','golf','baseball','softball','chess','squash','american-football','hockeyball','bowling','water-polo','nohejbal','darts','field-hockey','korfball','lacrosse','ricochet','teqball','tchoukball','dodgeball','bandy']);
const atlasFederationOverrides={
 floorball:{federationUrl:'https://www.ceskyflorbal.cz/'},tennis:{federationUrl:'https://cesky-tenis.cz/'},
 volleyball:{federationUrl:'https://www.cvf.cz/'},handball:{federationUrl:'https://www.handball.cz/'},
 badminton:{federationUrl:'https://www.czechbadminton.cz/'},'table-tennis':{federationUrl:'https://www.pingpong.cz/'},
 rugby:{federationUrl:'https://www.rugbyunion.cz/'},golf:{federationUrl:'https://www.cgf.cz/'},
 baseball:{federationUrl:'https://www.baseball.cz/'},softball:{federationUrl:'https://www.softball.cz/'},
 chess:{federationUrl:'https://www.chess.cz/'},squash:{federationUrl:'https://app.czechsquash.cz/ords/r/squash/squash-web',competitionUrl:'https://app.czechsquash.cz/ords/r/squash/squash-web'},
 'american-football':{federationUrl:'https://www.caaf.cz/'},hockeyball:{federationUrl:'https://www.cmshb.cz/'},
 bowling:{federationUrl:'https://www.ckbf.cz/'},'water-polo':{federationUrl:'https://www.vodnepolo.com/'},
 nohejbal:{federationUrl:'https://www.nohejbal.org/'},darts:{federationUrl:'https://www.sipky.org/'},
 'field-hockey':{federationUrl:'https://www.pozemnihokej.cz/'},korfball:{federationUrl:'https://www.korfbal.cz/'},
 lacrosse:{federationUrl:'https://www.lacrosse.cz/'},ricochet:{federationUrl:'https://www.ricochet.cz/'},
 teqball:{federationUrl:'https://www.teqball.cz/'},tchoukball:{federationUrl:'https://www.tchoukball.cz/'},
 dodgeball:{federationUrl:'https://www.vybijena.cz/'},bandy:{federationUrl:'https://www.czechbandy.cz/'}
};
// Yield between batches so lower-powered phones can keep scrolling and painting.
let deferLargeMapDataForDevice=false;
let mobileFacilityLoadPromise=null,mobileDirectoryLoadPromise=null;
function ensureMobileFacilitiesLoaded(){
 if(!deferLargeMapDataForDevice||mobileFacilityLoadPromise)return mobileFacilityLoadPromise;
 mobileFacilityLoadPromise=loadFacilitiesForViewport()
  .finally(()=>{mobileFacilityLoadPromise=null});
 return mobileFacilityLoadPromise;
}
function ensureMobileDirectoryLoaded(){
 if(!deferLargeMapDataForDevice||mobileDirectoryLoadPromise)return mobileDirectoryLoadPromise;
 mobileDirectoryLoadPromise=loadMultisportDirectory()
  .finally(()=>{if(!multisportMeta||!Object.keys(multisportMeta).length)mobileDirectoryLoadPromise=null});
 return mobileDirectoryLoadPromise;
}
const largeDataChunkSize=(()=>{
 try{return matchMedia('(max-width: 700px)').matches?140:900}catch{return 450}
})();
async function yieldForLargeData(index){
 if(index>0&&index%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
}
async function mergeMultisportDirectory(records){
 if(!Array.isArray(records)||!records.length)return;
 // Keep a municipality-centroid index from the complete ČUS directory.
 // It also gives later FAČR-only clubs a usable fallback by municipality.
 for(let i=0;i<records.length;i++){
  if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
  const raw=records[i];
  const coord=raw?.location?.coord,city=String(raw?.city||'').trim();
  if(!city||!Array.isArray(coord)||coord.length!==2||!coord.every(Number.isFinite))continue;
  const key=norm(city).replace(/[^a-z0-9]+/g,' ').trim();
  if(key&&!clubCityCentroids.has(key)){
   clubCityCentroids.set(key,{coord:[...coord],city,source:'ČUS · orientační poloha obce'});
   clubMapLocationVersion='';
  }
 }
 let added=0,merged=0;
 // Build lookup indexes once; avoid scanning thousands of clubs for every
 // directory record, which previously blocked the browser during startup.
 const byId=new Map(),byCusId=new Map(),byNameCity=new Map();
 const indexClub=c=>{
  if(c.id)byId.set(c.id,c);
  if(c.cusId)byCusId.set(c.cusId,c);
  if(c.name&&c.city){
   const key=clubKey(c.name)+'|'+norm(c.city),bucket=byNameCity.get(key)||[];
   if(!bucket.includes(c))bucket.push(c);
   byNameCity.set(key,bucket);
  }
 };
 for(let i=0;i<clubs.length;i++){
  if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
  indexClub(clubs[i]);
 }
 for(let i=0;i<records.length;i++){
  if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
  const raw=records[i];
  if(!raw?.id||!raw.name)continue;
  const rawSports=[...new Set(raw.sports||[raw.sport])].filter(Boolean);
  // Biathlon clubs are admitted only when they carry an active record from
  // the official Czech Biathlon Evidence directory. Other CUS biathlon tags
  // stay outside this dedicated club layer.
  const officialBiathlon=Number(raw.biathlonEvidenceId)>0&&raw.biathlonEvidenceStatus==='ACTIVE'&&raw.biathlonEvidenceSource==='https://evidence.biatlon.cz/';
  const relevantSports=rawSports.filter(id=>id==='football'||id==='hockey'||id==='basketball'||(id==='biathlon'&&officialBiathlon)||atlasDirectorySportIds.has(id));
  const curatedClubOverride=curatedClubMetadataOverrides[raw.id]||{};
  const mapLocation=biathlonLocationOverrides[raw.id]||curatedClubOverride.location||raw.location||null;
  const listedBiathlonWebsite=officialBiathlon?biathlonOfficialWebsites[Number(raw.biathlonEvidenceId)]||null:null;
  const clubWebsite=listedBiathlonWebsite||raw.website||null;
  const officialLogo=officialBiathlon?biathlonOfficialLogos[Number(raw.biathlonEvidenceId)]||null:null;
  if(!relevantSports.length)continue;
  const key=raw.city?clubKey(raw.name)+'|'+norm(raw.city):'';
  const matches=key?(byNameCity.get(key)||[]).filter(candidate=>sportsForClub(candidate).some(id=>relevantSports.includes(id))):[];
  const existing=byCusId.get(raw.cusId)||byId.get(raw.id)||(matches.length===1?matches[0]:null);
  if(existing){
   existing.cusId=raw.cusId||existing.cusId||String(raw.id).replace(/^cus-/,'');
   existing.cusDirectoryId=raw.id;
   if(raw.cbfProfileUrl)existing.cbfProfileUrl=raw.cbfProfileUrl;
   if(Number.isFinite(Number(raw.founded))&&Number(raw.founded)>0)existing.basketballFounded=Number(raw.founded);
   if(Number.isFinite(Number(raw.teamCount)))existing.basketballTeamCount=Number(raw.teamCount);
   if(raw.region)existing.basketballRegion=raw.region;
   existing.cusProfileUrl=raw.profileUrl||existing.cusProfileUrl;
   existing.cusSource=true;
   if(curatedClubOverride.facr){existing.facr=true;existing.facrId=curatedClubOverride.facrId;existing.league=curatedClubOverride.league;existing.leagues=[...new Set([...(existing.leagues||[]),curatedClubOverride.league])];existing.directoryOnly=false;existing.multisportOnly=false;}
   if(curatedClubOverride.city)existing.city=curatedClubOverride.city;
   if(curatedClubOverride.venue)existing.venue=curatedClubOverride.venue;
   if(curatedClubOverride.description)existing.description=curatedClubOverride.description;
   existing.sports=[...new Set([...sportsForClub(existing),...relevantSports])];
   if(!existing.sport||!sportsForClub(existing).includes(existing.sport))existing.sport=relevantSports.includes('football')?'football':relevantSports.includes('hockey')?'hockey':relevantSports.includes('basketball')?'basketball':relevantSports[0]||'other';
   existing.disciplines=[...new Set([...(existing.disciplines||[]),...(raw.disciplines||[])])];
   if(!existing.address&&raw.address)existing.address=raw.address;
   if(!existing.venue&&raw.venue)existing.venue=raw.venue;
   if(clubWebsite&&(!existing.website||listedBiathlonWebsite)){existing.website=clubWebsite;existing.officialWebsite=true}
   else if(existing.website&&!/(iscus\.cz|cus\.cz|fotbal\.cz|chanceliga\.cz|chnliga\.cz|czehockey\.cz|ceskyhokej\.cz|hokej\.cz|cbf\.cz|biatlon\.cz|cz\.basketball)/i.test(existing.website))existing.officialWebsite=true;
   if(listedBiathlonWebsite)existing.biathlonWebsiteSource=biathlonWebsiteSource;
   if(officialLogo)existing.logo=officialLogo;
   if(mapLocation?.coord&&((biathlonLocationOverrides[raw.id])||curatedClubOverride.location||!venues[existing.id]?.coord)){
    venues[existing.id]=mapLocation;
    existing.location=mapLocation;
   }
   if(officialBiathlon){
    existing.biathlonEvidenceId=raw.biathlonEvidenceId;
    existing.biathlonEvidenceStatus=raw.biathlonEvidenceStatus;
    existing.biathlonEvidenceSource=raw.biathlonEvidenceSource;
   }
   linkClubToFacrCompetition(existing,raw,relevantSports);
   if(!['football','hockey'].includes(existing.sport)&&!existing.facr)existing.multisportOnly=true;
   if(raw.cusId)byCusId.set(raw.cusId,existing);
   byId.set(raw.id,existing);
   merged++;
   continue;
  }
  const sports=relevantSports;
  const primary=sports.includes(raw.sport)?raw.sport:(sports.includes('football')?'football':sports.includes('hockey')?'hockey':sports.includes('basketball')?'basketball':'biathlon');
  const club={...raw,id:raw.id,cusDirectoryId:raw.id,sport:primary,sports,city:curatedClubOverride.city||raw.city||'',venue:curatedClubOverride.venue||raw.venue||raw.address||'',
   address:raw.address||'',website:clubWebsite||'',officialWebsite:!!clubWebsite,
   ...(curatedClubOverride.description?{description:curatedClubOverride.description}:{}),
   ...(listedBiathlonWebsite?{biathlonWebsiteSource}:{}),
   ...(officialLogo?{logo:officialLogo}:{}),
   location:mapLocation,
   directoryOnly:!curatedClubOverride.facr,multisportOnly:!curatedClubOverride.facr,cusSource:true,cusProfileUrl:raw.profileUrl,
   ...(curatedClubOverride.facr?{facr:true,facrId:curatedClubOverride.facrId,league:curatedClubOverride.league,leagues:[...new Set([...(raw.leagues||[]),curatedClubOverride.league])]}:{})};
  clubs.push(club);indexClub(club);
  linkClubToFacrCompetition(club,raw,relevantSports);
  if(mapLocation?.coord)venues[club.id]=mapLocation;
  added++;
 }
 // Every club in the 26-sport directory must have a map position.
 // Prefer an explicitly linked venue; otherwise retain the ČUS municipality
 // centroid and keep its approximate flag so the UI can disclose the estimate.
 for(let i=0;i<clubs.length;i++){
  if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
  const club=clubs[i];
  if(!sportsForClub(club).some(id=>atlasDirectorySportIds.has(id)))continue;
  if(!venues[club.id]?.coord&&Array.isArray(club.location?.coord)){
   venues[club.id]={...club.location,approximate:true,
    label:club.location.label||('Orientační poloha sídla · '+(club.city||'obec'))};
  }
 }
 rebuildClubLookupIndex();
 await rebuildFacilityClubIndex();
 await anchorClubsToFacilities();
 if(added||merged){
  clubsDataVersion++;
  lastVenueDataKey='';
  updateSportFilterOptions();
  updateMarkers();
 }
 applyBasketballFacilityLinks();
 console.info('Multisport directory:',{added,merged,total:clubs.length});
}
async function anchorClubsToFacilities(){
 const facilityAnchors=[...facilitiesByClub.entries()];
 for(let i=0;i<facilityAnchors.length;i++){
  await yieldForLargeData(i);
  const [id,anchors]=facilityAnchors[i];
  const club=lookup(id),current=venues[id];
  if(!club||current?.coord&&!current.approximate&&!current.municipalityCentroid)continue;
  const clubSports=sportsForClub(club);
  const sameSport=anchors.filter(f=>(f.sports||[f.sport]).some(id=>clubSports.includes(id)));
  const preferred=sameSport.find(f=>String(f._atlasClubMatch||'').startsWith('biathlon-range-'))||
   sameSport.find(f=>f.clubMatch==='name-or-operator')||sameSport.find(f=>f._atlasClubMatch==='exact-club-name-in-municipality')||sameSport[0];
  if(!preferred?.coord)continue;
  const inferredMatch=['unique-compatible-facility-in-municipality','nearest-compatible-facility'].includes(preferred._atlasClubMatch||preferred.clubMatch);
  venues[id]={coord:preferred.coord,label:(inferredMatch?'Orientačně přiřazené sportoviště · ':'')+(preferred.name||preferred.type||'Sportovní areál'),
   approximate:inferredMatch,facilityDerived:true,facilityId:preferred.id,source:preferred.source||null};
 }
}
const curatedClubMetadataOverrides={
 'cus-3701065':{venue:'Vanovice 132, 679 36 Vanovice',location:{coord:[16.666308851868575,49.5673329288756],label:'Vanovice 132 · sídlo TJ Sokol Vanovice',approximate:false,locationAccuracy:'exact-address',source:'https://regiony.kurzy.cz/vanovice/vanovice-cast/132/'}},
 'csb-114':{description:'Areál střelnice ve Zdětíně není volně přístupný veřejnosti. Vstup a využívání střelnice jsou přísně zakázány bez předchozí dohody s Klubem biatlonu Prostějov.'},
 'cus-3407035':{city:'Mladotice',location:{coord:[13.3749706,49.9818428],label:'Fotbalové hřiště TJ Sokol Mladotice',approximate:false,facilityDerived:true,facilityId:'cus-pasport-8977',source:'https://iscus.cz/web/pasport/8977'}},
 'cus-3703079':{city:'Říčany u Brna',facr:true,facrId:'199008',league:'abeeec41-a0a7-4783-bf78-4ced522b612e',location:{coord:[16.402893,49.215902],label:'Fotbalový areál SK Říčany u Brna · U Hřiště 578',approximate:false,facilityDerived:true,facilityId:'osm-way-146491723',source:'https://www.skricany.cz/'} }
};
const curatedSportFacilityRecords=[
 {id:'cus-pasport-8977',name:'Fotbalové hřiště TJ Sokol Mladotice',type:'Fotbalové hřiště',sport:'football',sports:['football'],sportLabel:'Fotbal',coord:[13.3749706,49.9818428],address:'Mladotice 166, 331 41 Mladotice',operator:'Tělovýchovná jednota Sokol Mladotice, z.s.',clubIds:['cus-3407035'],clubId:'cus-3407035',clubNames:['Tělovýchovná jednota Sokol Mladotice, z.s.'],clubMatch:'name-or-operator',classificationMethod:'cus-pasport',classificationConfidence:'high',classificationNote:'Poloha a provozovatel převzaty z evidence sportovních zařízení ČUS; souřadnice odpovídají hlavnímu hřišti uvedenému ve fotbalovém adresáři.',source:'https://iscus.cz/web/pasport/8977',sourceLabel:'Evidence ČUS',website:'https://www.tjsokolmladotice.cz/'},
 {id:'curated-brodek-tennis',name:'Tenisový kurt u čerpací stanice',type:'Tenisové kurty',sport:'tennis',sports:['tennis'],sportLabel:'Tenis',coord:[17.0919611,49.3705308],city:'Brodek u Prostějova',address:'U čerpací stanice, Brodek u Prostějova',operator:'Provozovatel čerpací stanice',accessStatus:'Vstup je zpoplatněný; před hrou je nutné zaplatit provozovateli čerpací stanice.',description:'Tenisový kurt se nachází v areálu u benzinové pumpy. Použití kurtu je podmíněno platbou provozovateli čerpací stanice.',approximate:false,classificationMethod:'user-verified-coordinates',classificationConfidence:'high',classificationNote:'Přesné souřadnice a informace o zpoplatněném přístupu poskytl uživatel.',source:'https://www.brodek.cz/',sourceLabel:'Městys Brodek u Prostějova',website:'https://www.brodek.cz/'},
 {id:'curated-brodek-multisport',name:'Betonová víceúčelová plocha',type:'Víceúčelové hřiště',sport:'unclassified',sports:['volleyball','nohejbal','tennis'],sportLabel:'Volejbal · nohejbal · tenis',coord:[17.0876717,49.3699047],city:'Brodek u Prostějova',address:'U fotbalového hřiště, Brodek u Prostějova',operator:'Veřejně přístupné sportoviště',accessStatus:'Volně přístupné bez poplatku.',description:'Betonová plocha určená pro volejbal, nohejbal a tenis.',approximate:false,classificationMethod:'user-verified-coordinates',classificationConfidence:'high',classificationNote:'Přesné souřadnice, využití a volný přístup poskytl uživatel.'},
 {id:'curated-brodek-outdoor-fitness',name:'Venkovní cvičiště u fotbalového hřiště',type:'Venkovní fitness',sport:'fitness',sports:['fitness'],sportLabel:'Venkovní fitness',coord:[17.0869697,49.3704400],city:'Brodek u Prostějova',address:'U fotbalového hřiště, Brodek u Prostějova',operator:'Veřejně přístupné sportoviště',accessStatus:'Volně přístupné bez poplatku.',description:'Venkovní cvičiště s posilovacími prvky, volně dostupné veřejnosti.',approximate:false,classificationMethod:'user-verified-coordinates',classificationConfidence:'high',classificationNote:'Přesné souřadnice a volný přístup poskytl uživatel.'},
 {id:'curated-kubus-prostejov',name:'Sport Centrum Kubus',type:'Fitness centrum',sport:'fitness',sports:['fitness'],sportLabel:'Fitness centra a posilovny',coord:[17.1049512,49.4729308],city:'Prostějov',address:'Plumlovská 4167/18, OD UNIVERS, Prostějov',operator:'Sport Centrum Kubus',website:'https://www.sportcentrumkubus.cz/',description:'Fitness a sportovní centrum v OD UNIVERS (bývalý KUBUS), včetně posilování, kardio zóny, spinningu a skupinových lekcí.',approximate:false,classificationMethod:'official-directory-geocoding',classificationConfidence:'high',classificationNote:'Adresa potvrzena katalogy Sport Centrum Kubus a souřadnice převzaty z veřejného vyhledávače provozoven Pluxee.'},
 {id:'curated-fitness-body-active-prostejov',name:'Fitness BODY Active',type:'Fitness centrum',sport:'fitness',sports:['fitness'],sportLabel:'Fitness centra a posilovny',coord:[17.1049512,49.4729308],city:'Prostějov',address:'Plumlovská 4167/18, OD UNIVERS, Prostějov',operator:'Fitness BODY Active',website:'https://www.fitnessbodyactive.cz/',description:'Fitness centrum v OD UNIVERS (bývalý KUBUS), posilovna a kardio zóna.',approximate:false,classificationMethod:'official-business-source',classificationConfidence:'high',classificationNote:'Provozovna a adresa potvrzeny oficiálním webem Fitness BODY Active.'}
];
async function loadLargeJsonOffMainThread(url){
 // Parse the large facility catalogue in a dedicated worker so JSON.parse does
 // not pause map gestures, terrain rendering, or touch input on mobile devices.
 if(typeof Worker==='function'&&typeof Blob==='function'&&typeof URL?.createObjectURL==='function'){
  const source=`self.onmessage=async({data:url})=>{try{const response=await fetch(url,{cache:'default'});if(!response.ok)throw Error('HTTP '+response.status);const records=JSON.parse(await response.text());self.postMessage({records})}catch(error){self.postMessage({error:String(error?.message||error)})}}`;
  const objectUrl=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  try{
   return await new Promise((resolve,reject)=>{
    const worker=new Worker(objectUrl);
    const finish=()=>{worker.terminate();URL.revokeObjectURL(objectUrl)};
    worker.onmessage=event=>{finish();event.data?.error?reject(Error(event.data.error)):resolve(event.data.records)};
    worker.onerror=event=>{finish();reject(Error(event.message||'Worker failed'))};
    worker.postMessage(url);
   });
  }catch(error){URL.revokeObjectURL(objectUrl);console.warn('Background JSON worker unavailable; using browser fallback:',error.message)}
 }
 const response=await fetch(url,{cache:'default'});
 if(!response.ok)throw Error('Sportoviště · HTTP '+response.status);
 return response.json();
}
let initialFacilityMarkersPublished=false;
async function publishInitialFacilityMarkers(records){
 if(initialFacilityMarkersPublished||!Array.isArray(records)||!records.length)return;
 const publish=async()=>{
  if(!map?.isStyleLoaded()||!map.getSource('sport-facilities'))return false;
  const bounds=map.getBounds(),features=[];
  for(let i=0;i<records.length;i++){
   if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
   const facility=records[i],coord=facility?.coord,sports=facility?.sports||[facility?.sport];
   if(!Array.isArray(coord)||coord.length!==2||!coord.every(Number.isFinite)||!bounds.contains(coord))continue;
   if(filter!=='all'&&!sports.includes(filter))continue;
   features.push({type:'Feature',id:facility.id,geometry:{type:'Point',coordinates:coord},properties:{
    id:facility.id,sport:filter!=='all'&&sports.includes(filter)?filter:facility.sport,
    type:facility.type,linked:!!(facility.clubIds?.length||facility.clubId||facility.clubNames?.length||facility._atlasClubIds?.length),
    approximate:!!facility.approximate
   }});
  }
  const source=map?.getSource('sport-facilities');
  if(!source||!map?.isStyleLoaded())return false;
  source.setData({type:'FeatureCollection',features});
  initialFacilityMarkersPublished=true;
  console.info('Initial visible facility markers published:',features.length);
  return true;
 };
 if(await publish())return true;
 if(!map)return false;
 await new Promise(resolve=>map.once('style.load',resolve));
 return publish();
}
let requestedFacilityTiles=new Set(),pendingFacilityTiles=new Set(),facilityMergeQueue=Promise.resolve();
let facilityViewportLoadActive=false,facilityViewportReloadRequested=false;
async function loadFacilitiesForViewport(){
 if(facilityViewportLoadActive){facilityViewportReloadRequested=true;return;}
 facilityViewportLoadActive=true;
 try{
  do{
   facilityViewportReloadRequested=false;
   await loadFacilitiesForViewportPass();
  }while(facilityViewportReloadRequested);
 }finally{
  facilityViewportLoadActive=false;
  if(facilityViewportReloadRequested)void loadFacilitiesForViewport();
 }
}
async function loadFacilitiesForViewportPass(){
 if(!map||!map.isStyleLoaded())return;
 const bounds=map.getBounds();
 if(!bounds)return;
 const tileSize=.5,pad=.25,center=map.getCenter();
 const minX=Math.floor((bounds.getWest()-pad)/tileSize),maxX=Math.floor((bounds.getEast()+pad)/tileSize);
 const minY=Math.floor((bounds.getSouth()-pad)/tileSize),maxY=Math.floor((bounds.getNorth()+pad)/tileSize);
 const wanted=[];
 for(let x=minX;x<=maxX;x++)for(let y=minY;y<=maxY;y++){
  const key=x+'|'+y;
  if(!requestedFacilityTiles.has(key)&&!pendingFacilityTiles.has(key)){
   pendingFacilityTiles.add(key);
   const tileLng=(x+.5)*tileSize,tileLat=(y+.5)*tileSize;
   const dx=(tileLng-center.lng)*Math.cos(center.lat*Math.PI/180),dy=tileLat-center.lat;
   wanted.push({x,y,key,distance:dx*dx+dy*dy});
  }
 }
 if(!wanted.length)return;
 // Load the tiles nearest the camera first. Publish each small batch before
 // requesting the outer edge, so the area the visitor is looking at appears
 // immediately instead of waiting for the entire viewport to finish.
 wanted.sort((a,b)=>a.distance-b.distance);
 const concurrency=innerWidth<700?4:6;
 for(let i=0;i<wanted.length;i+=concurrency){
  const batch=wanted.slice(i,i+concurrency);
  const results=await Promise.all(batch.map(async tile=>{
   try{
    let response,records,error;
    for(let attempt=0;attempt<2;attempt++){
     try{
      response=await fetch('/api/sport-facilities?x='+tile.x+'&y='+tile.y,{cache:'default'});
      if(!response.ok)throw Error('HTTP '+response.status);
      records=await response.json();
      if(!Array.isArray(records))throw Error('Neplatný formát dat');
      requestedFacilityTiles.add(tile.key);
      return records;
     }catch(cause){
      error=cause;
      if(attempt===0)await new Promise(resolve=>setTimeout(resolve,350));
     }
    }
    throw error||Error('Neznámá chyba načítání');
   }catch(error){
    console.warn('Sportoviště v oblasti '+tile.key+' se nepodařilo načíst:',error.message);
    return [];
   }finally{pendingFacilityTiles.delete(tile.key)}
  }));
  const loaded=results.flat();
  if(loaded.length){
   facilityMergeQueue=facilityMergeQueue.then(()=>loadSportFacilities(Promise.resolve(loaded))).catch(error=>console.warn('Zpracování sportovišť se nezdařilo:',error.message));
   await facilityMergeQueue;
  }
 }
}
function linkIncomingFacilityClubs(incoming){
 const hockeyHomeFacilityIds={
  'cus-3509121':'osm-way-85425116',
  'cus-3109974':'osm-way-16277279',
  'cus-3812422':'osm-way-52213600',
  'cus-3813780':'osm-way-38597651',
  'cus-3503077':'osm-way-187865333',
  'cus-3505039':'osm-node-2080175675',
  'cus-3209071':'osm-way-181169806'
 };
 const incomingById=new Map();
 for(const facility of incoming){
  incomingById.set(String(facility.id),facility);
  for(const groupedId of facility.groupedFacilityIds||[])incomingById.set(String(groupedId),facility);
 }
 const add=(club,facility,match)=>{
  if(!club||!facility)return;
  const clubSports=sportsForClub(club),facilitySports=facility.sports||[facility.sport];
  if(!clubSports.some(sport=>facilitySports.includes(sport)))return;
  const clubFacilities=facilitiesByClub.get(club.id)||[];
  if(!clubFacilities.some(item=>item.id===facility.id))clubFacilities.push(facility);
  facilitiesByClub.set(club.id,clubFacilities);
  linkedClubIds.add(club.id);
  const linkedIds=facilityClubIdsById.get(String(facility.id))||[];
  if(!linkedIds.includes(club.id))linkedIds.push(club.id);
  facilityClubIdsById.set(String(facility.id),linkedIds);
  facility.clubIds=[...new Set([...(facility.clubIds||[]),club.id])];
  if(facility.clubIds.length===1)facility.clubId=club.id;else delete facility.clubId;
  facility.clubNames=[...new Set([...(facility.clubNames||[]),club.name])];
  facility._atlasClubIds=[...new Set([...(facility._atlasClubIds||[]),club.id])];
  facility._atlasClubNames=[...new Set([...(facility._atlasClubNames||[]),club.name])];
  if(match){facility.clubMatch=match;facility._atlasClubMatch=match}
 };
 for(const facility of incoming){
  for(const rawId of [...(facility.clubIds||[]),...(facility.clubId?[facility.clubId]:[])]){
   const club=lookup(rawId);
   if(club)add(club,facility,facility.clubMatch||'explicit-facility-club-id');
  }
  for(const name of facility.clubNames||[]){
   let matches=clubs.filter(club=>clubKey(club.name)===clubKey(name)&&
    sportsForClub(club).some(sport=>(facility.sports||[facility.sport]).includes(sport)));
   if(matches.length>1&&facility.city){
    const city=norm(facility.city).replace(/\\s+/g,' ').trim();
    const local=matches.filter(club=>norm(club.city).replace(/\\s+/g,' ').trim()===city);
    if(local.length)matches=local;
   }
   if(matches.length===1)add(matches[0],facility,facility.clubMatch||'exact-club-name');
  }
 }
 // Verified home-rink links are applied as the relevant regional facility
 // tiles arrive, not only during the one-time directory initialization.
 for(const club of clubs){
  if(!sportsForClub(club).includes('hockey'))continue;
  const facilityId=venues[club.id]?.facilityId||hockeyHomeFacilityIds[club.id];
  const facility=facilityId?incomingById.get(String(facilityId)):null;
  if(!facility||!Array.isArray(facility.coord))continue;
  facility.sport='hockey';
  facility.sports=[...new Set([...(facility.sports||[]).filter(sport=>sport!=='unclassified'),'hockey'])];
  facility.sportLabel='Lední hokej';
  facility.classificationMethod='curated-hockey-rink';
  facility.classificationConfidence='high';
  facility.classificationNote='Domovský zimní stadion hokejového klubu přiřazen podle ověřené adresy klubu a polohy stadionu.';
  add(club,facility,'curated-hockey-home-rink');
 }
}
async function loadSportFacilities(recordsPromise=null){
 try{
  let received;
  if(recordsPromise)received=await recordsPromise;
  else throw Error('Sportoviště se načítají po oblastech mapy.');
  if(!Array.isArray(received))throw Error('Datový soubor sportovišť nemá očekávaný formát.');
  const knownIds=new Set(sportFacilities.map(item=>String(item.id)));
  const incoming=received.filter(item=>item&&item.id&&!knownIds.has(String(item.id)));
  for(const item of curatedSportFacilityRecords){
   const id=String(item.id);
   if(!knownIds.has(id)&&!incoming.some(existing=>String(existing.id)===id))incoming.push(item);
  }
  if(!incoming.length)return;
  // Publish the first viewport from its combined records, then process only
  // new features. Earlier versions repeated normalization over every area
  // already loaded whenever the visitor panned the map.
  if(!initialFacilityMarkersPublished)await publishInitialFacilityMarkers([...sportFacilities,...incoming]);
  const ricanyBrnoGround=incoming.find(f=>f.id==='osm-way-146491723'||(f.groupedFacilityIds||[]).includes('osm-way-146491723'));
  if(ricanyBrnoGround){
   ricanyBrnoGround.clubIds=['cus-3703079'];ricanyBrnoGround.clubId='cus-3703079';
   ricanyBrnoGround.clubNames=['SK Říčany u Brna z.s.'];ricanyBrnoGround.clubMatch='curated-exact-home-ground';
  }
  for(let i=0;i<incoming.length;i++){
   if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
   const facility=incoming[i];
   if(norm(facility.type||'').replace(/[^a-z0-9]+/g,' ').trim()==='venkovni fitness'){
    facility.sport='outdoor-fitness';facility.sports=['outdoor-fitness'];
    facility.sportLabel='Venkovní fitness';
    facility.classificationMethod=facility.classificationMethod||'facility-type-inference';
   }else if(facility.sport==='fitness'){
    facility.sportLabel='Fitness centra a posilovny';
    const listedSports=facility.sports||[facility.sport];
    const facilityType=norm(facility.type||'').replace(/[^a-z0-9]+/g,' ').trim();
    if(listedSports.length===1&&facilityType==='sportovni areal')facility.type='Fitness centrum';
   }
   if(facility.sport==='unclassified'){
    const type=norm(facility.type||'').replace(/[^a-z0-9]+/g,' ').trim();
    const inferred=type==='venkovni fitness'?'fitness':type==='discgolfove hriste'?'disc-golf':null;
    if(inferred){
     facility.sport=inferred;facility.sports=[inferred];
     facility.sportLabel=inferred==='fitness'?'Fitness a kulturistika':'Discgolf';
     facility.classificationMethod='type-inference';
     facility.classificationConfidence='medium';
     facility.classificationNote='Sport byl doplněn podle jednoznačného typu sportoviště v OpenStreetMap.';
    }
   }
   if(facility.id==='osm-way-307271519'){
    facility.name='Víceúčelové hřiště Bedihošť';
    facility.type='Víceúčelové hřiště';
    facility.city='Bedihošť';
    facility.classificationMethod='official-source-enrichment';
    facility.classificationConfidence='medium';
    facility.classificationNote='Regionální přehled Prostějov–venkov potvrzuje víceúčelové hřiště v Bedihošti. Konkrétní sportovní vybavení této plochy není ve zdroji rozepsáno; proto nejsou domýšleny jednotlivé sporty.';
    facility.sourceLabel='OpenStreetMap · doplněno podle regionálního přehledu';
   }
  }
  sportFacilities=[...sportFacilities,...incoming];
  linkIncomingFacilityClubs(incoming);
  const zdetinRange=incoming.find(item=>item.id==='osm-way-1556452916');
  if(zdetinRange){
   zdetinRange.publicAccess=false;
   zdetinRange.accessStatus='Nepřístupné veřejnosti bez předchozí dohody s Klubem biatlonu Prostějov';
   zdetinRange.description='Tento areál střelnice není k dispozici veřejnosti. Vstup a využívání střelnice jsou přísně zakázány, pokud nejsou předem domluveny s Klubem biatlonu Prostějov.';
  }
  for(let i=0;i<incoming.length;i++){
   if(i>0&&i%largeDataChunkSize===0)await new Promise(resolve=>setTimeout(resolve,0));
   const facility=incoming[i];
   facility._searchText=norm([facility.name,facility.city,facility.address,facility.type,facility.sportLabel,(facility.sports||[facility.sport]).join(' '),(facility.disciplines||[]).join(' ')].join(' '));
  }
  startupPhase='propojování klubů se sportovišti';
  await rebuildFacilitySpatialIndex(incoming);
  lastVenueDataKey='';lastFacilityDataKey='';
  updateMarkers();if(selected)renderDetail();
  if($('#search')?.value)$('#search').oninput({target:$('#search')});
  console.info('Sport facilities loaded:',sportFacilities.length,'(new:',incoming.length+')');
 }catch(error){
  console.warn('Sport facilities could not be loaded:',error.message);
 }
}
async function loadMultisportDirectory(recordsPromise=null){
 try{
  const [records,meta]=await Promise.all([
   recordsPromise||loadLargeJsonOffMainThread('/multisport-clubs.json'),
   fetch('/multisport-meta.json',{cache:'default'}).then(r=>r.ok?r.json():{})
  ]);
  if(!Array.isArray(records))throw Error('Adresář klubů nemá očekávaný formát.');
  multisportMeta=meta||{};
  await mergeMultisportDirectory(records);
 }catch(error){console.warn('Multisport directory is not available:',error.message)}
}
async function loadMultisportEvents(sportId){
 if(!sportId||multisportEvents[sportId]||multisportEventRequests[sportId])return;
 multisportEventRequests[sportId]=true;
 try{
  const r=await fetch('/api/multisport/events?sport='+encodeURIComponent(sportId),{cache:'no-store'});
  if(!r.ok)throw Error('calendar unavailable');
  multisportEvents[sportId]=await r.json();
 }catch(error){multisportEvents[sportId]={events:[],error:error.message}}
 finally{
  delete multisportEventRequests[sportId];
  if(selected&&sportsForClub(selected).includes(sportId))renderDetail();
 }
}
function solarDay(){let d=new Date(),n=(d-Date.UTC(d.getUTCFullYear(),0,0))/86400000,decl=23.44*Math.sin(2*Math.PI*(n-81)/365)*Math.PI/180,h=(d.getUTCHours()+d.getUTCMinutes()/60+15.3/15-12)*Math.PI/12,lat=49.8*Math.PI/180;return Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(h)>-.0145}
function dark(){return mode==='night'||mode==='auto'&&!solarDay()}
function verifiedLive(c){
 if(c.facr||c.directoryOnly||venues[c.id]?.approximate)return false;
 let m=fixturesFor(c).find(x=>x.homeId===c.id&&x.status==='live');
 return !!m&&(m.venueVerified||venueMatches(m,c))&&Date.now()-(catalog[c.league]?regionalFeed[c.league]?.checkedAt:feed?.checkedAt)<120000;
}
function styleFor(isNight){
 let s=structuredClone(baseStyle);
 s.transition={duration:0,delay:0};
 s.sources.dem={type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],tileSize:256,encoding:'terrarium',maxzoom:15,attribution:'Terrain © <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen / AWS</a>, Copernicus, USGS'};
 delete s.terrain;
 // Keep the original OpenFreeMap label expressions untouched. Runtime
 // rewriting of text-field expressions can break MapLibre text shaping.
 for(const l of s.layers){
  if(l?.type==='symbol'&&(/poi_|highway-shield|road_shield/i.test(l.id)))
   l.layout={...(l.layout||{}),visibility:'none'};
 }
 if(isNight)for(let l of s.layers){
  let p=l.paint??={};
  if(l.type==='background')p['background-color']='#263b48';
  if(l.type==='fill')p['fill-color']=/water|ocean|lake|river/i.test(l.id)?'#254b60':/pitch/i.test(l.id)?'#426b4b':/track/i.test(l.id)?'#765549':/park|wood|forest|grass|landcover/i.test(l.id)?'#314c43':'#34474b';
  if(l.type==='line')p['line-color']=/water|river/i.test(l.id)?'#31576c':/road|street|highway|transport/i.test(l.id)?'#65716a':'#485b59';
  if(l.type==='symbol'&&l.layout?.['text-field']){p['text-color']='#e3e7d6';p['text-halo-color']='#26383e'}
  if(l.type==='fill-extrusion'){p['fill-extrusion-color']='#71818a';p['fill-extrusion-opacity']=.9}
  if(l.type==='raster')p['raster-brightness-max']=.38;
 }
 return s;
}
function applyLook(){
 
 if(!map||!map.getLayer('building-3d'))return;
 let s=styleFor(night);
 let current=new Map(map.getStyle().layers.map(l=>[l.id,l]));
 for(let l of s.layers)if(map.getLayer(l.id)){
  for(let k of Object.keys(current.get(l.id)?.paint||{}))if(!(k in (l.paint||{})))try{map.setPaintProperty(l.id,k,null)}catch{}
  for(let [k,v] of Object.entries(l.paint||{}))try{map.setPaintProperty(l.id,k,v)}catch{}
 }
 if(map.getLayer('cz-border'))map.setPaintProperty('cz-border','line-color',night?'#e7c889':'#94754d');
 if(map.getLayer('pitch-markings'))map.setPaintProperty('pitch-markings','line-color',night?'#a6bd95':'#f8f2d8');
 if(map.getLayer('stadium-roofs'))map.setPaintProperty('stadium-roofs','fill-extrusion-color',night?'#e4be83':'#ead09a');
  if(map.getLayer('stadium-stands'))map.setPaintProperty('stadium-stands','fill-extrusion-color',night?'#ad936f':'#bd8662');
}
function setTheme(next){
 mode=next;night=dark();$('#themeText').textContent=(night?'Noc':'Den')+(mode==='auto'?' · auto':'');applyLook();
}
function applyOrthophotoMode(){
 if(!map)return;
 const visibility=orthophotoVisible?'none':'visible';
 for(const id of ['landuse_pitch','building-3d','pitch-markings','stadium-stands','stadium-roofs'])
  if(map.getLayer(id))try{map.setLayoutProperty(id,'visibility',visibility)}catch{}
 if(map.getLayer('cuzk-ortho-layer'))map.setLayoutProperty('cuzk-ortho-layer','visibility',orthophotoVisible?'visible':'none');
 const button=$('#imageryBtn');
 if(button){button.classList.toggle('selected',orthophotoVisible);button.textContent=orthophotoVisible?'🛰 Letecká mapa zapnuta':'🛰 Letecká mapa'}
}
function initLayers(){
 if(!map.getSource('cuzk-ortho'))map.addSource('cuzk-ortho',{type:'raster',tiles:['https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/{z}/{y}/{x}'],tileSize:256,attribution:'Ortofoto © ČÚZK'});
 if(!map.getLayer('cuzk-ortho-layer')){
  // Keep the aerial imagery above opaque vector land-use/pitch fills,
  // while retaining readable map labels and all atlas markers above it.
  const firstSymbolLayer=map.getStyle().layers.find(layer=>layer.type==='symbol')?.id;
  const orthoLayer={id:'cuzk-ortho-layer',type:'raster',source:'cuzk-ortho',layout:{visibility:orthophotoVisible?'visible':'none'},paint:{'raster-opacity':1,'raster-fade-duration':0}};
  if(firstSymbolLayer)map.addLayer(orthoLayer,firstSymbolLayer);else map.addLayer(orthoLayer);
 }
 if(!map.getSource('cz-border'))map.addSource('cz-border',{type:'geojson',data:'/assets/czech-border.json'});
 if(!map.getLayer('cz-border'))map.addLayer({id:'cz-border',type:'line',source:'cz-border',maxzoom:11,paint:{'line-color':night?'#e7c889':'#94754d','line-width':['interpolate',['linear'],['zoom'],5,1.1,9,2.1],'line-opacity':.8,'line-dasharray':[3,2]}});
 const linkedPitches=new Set((footballMap.clubs||[]).filter(c=>c.pitch!=null).map(c=>Number(c.pitch)));
 if(!map.getSource('football-pitches'))map.addSource('football-pitches',{type:'geojson',cluster:true,clusterRadius:40,clusterMaxZoom:9,data:{type:'FeatureCollection',features:footballMap.pitches.map((p,i)=>({p,i})).filter(x=>linkedPitches.has(x.i)).map(({p,i})=>({type:'Feature',geometry:{type:'Point',coordinates:p},properties:{index:i,clubLinked:true,sport:'football',facilityType:'Fotbalové hřiště'}}))}});
 if(!map.getSource('sport-facilities'))map.addSource('sport-facilities',{type:'geojson',cluster:true,clusterRadius:40,clusterMaxZoom:10,data:empty()});
 if(!map.getLayer('football-pitch-clusters'))map.addLayer({id:'football-pitch-clusters',type:'circle',source:'football-pitches',filter:['has','point_count'],paint:{'circle-radius':['step',['get','point_count'],9,10,13,35,18,100,23],'circle-color':sportConfig('football')?.color||'#c64b48','circle-stroke-color':'#f4f3e8','circle-stroke-width':1.4,'circle-opacity':.88}});
 if(!map.getLayer('football-pitch-cluster-count'))map.addLayer({id:'football-pitch-cluster-count',type:'symbol',source:'football-pitches',filter:['has','point_count'],layout:{'text-field':['get','point_count_abbreviated'],'text-size':10,'text-font':['Open Sans Bold','Arial Unicode MS Bold'],'text-allow-overlap':true},paint:{'text-color':'#fffdf3'}});
 if(!map.getLayer('football-pitches'))map.addLayer({id:'football-pitches',type:'circle',source:'football-pitches',minzoom:8,filter:['!has','point_count'],paint:{'circle-radius':['interpolate',['linear'],['zoom'],11,2,15,4,18,6],'circle-color':sportColorExpression(),'circle-stroke-color':['case',['boolean',['get','clubLinked'],false],'#f9f4d8','#e7eaec'],'circle-stroke-width':1.4,'circle-opacity':.9}});
 if(!map.getSource('venues'))map.addSource('venues',{type:'geojson',cluster:true,clusterRadius:44,clusterMaxZoom:10,promoteId:'id',data:empty()});
 if(!map.getSource('biathlon-clubs'))map.addSource('biathlon-clubs',{type:'geojson',data:empty()});
 if(!map.getLayer('venue-clusters'))map.addLayer({id:'venue-clusters',type:'circle',source:'venues',filter:['has','point_count'],paint:{'circle-radius':['step',['get','point_count'],10,10,14,40,19,100,25],'circle-color':'#344e54','circle-stroke-color':'#f7f4e8','circle-stroke-width':1.6,'circle-opacity':.94}});
 if(!map.getLayer('venue-cluster-count'))map.addLayer({id:'venue-cluster-count',type:'symbol',source:'venues',filter:['has','point_count'],layout:{'text-field':['get','point_count_abbreviated'],'text-size':11,'text-font':['Open Sans Bold','Arial Unicode MS Bold'],'text-allow-overlap':true},paint:{'text-color':'#fffdf3'}});
 if(!map.getLayer('sport-facility-clusters'))map.addLayer({id:'sport-facility-clusters',type:'circle',source:'sport-facilities',filter:['has','point_count'],paint:{'circle-radius':['step',['get','point_count'],9,10,13,40,18],'circle-color':'#8b8b83','circle-stroke-color':'#fff7e6','circle-stroke-width':1.5}});
 if(!map.getLayer('sport-facility-cluster-count'))map.addLayer({id:'sport-facility-cluster-count',type:'symbol',source:'sport-facilities',filter:['has','point_count'],layout:{'text-field':['get','point_count_abbreviated'],'text-size':10,'text-allow-overlap':true},paint:{'text-color':'#ffffff'}});
 if(!map.getLayer('venue-halo'))map.addLayer({id:'venue-halo',type:'circle',source:'venues',filter:['all',['!has','point_count'],['!=',['get','approximate'],true]],paint:{'circle-radius':['interpolate',['linear'],['zoom'],5,5,9,7,14,14,17,4],'circle-color':'#ffffff','circle-opacity':['interpolate',['linear'],['zoom'],14,.55,16.5,0],'circle-blur':.35}});
 if(!map.getLayer('venue-dot'))map.addLayer({id:'venue-dot',type:'circle',source:'venues',filter:['all',['!has','point_count'],['!=',['get','approximate'],true]],paint:{'circle-radius':['interpolate',['linear'],['zoom'],5,2.7,9,4,14,7,17,2],'circle-color':sportColorExpression(),'circle-stroke-color':['case',['boolean',['feature-state','selected'],false],'#ffce70','#fff6db'],'circle-stroke-width':['interpolate',['linear'],['zoom'],14,2,17,.6]}});
 if(!map.getLayer('venue-candidate'))map.addLayer({id:'venue-candidate',type:'circle',source:'venues',minzoom:7,filter:['all',['!has','point_count'],['==',['get','approximate'],true]],paint:{'circle-radius':['interpolate',['linear'],['zoom'],10,3.5,15,6,18,3],'circle-color':sportColorExpression(),'circle-opacity':.62,'circle-stroke-color':'#fffdf0','circle-stroke-width':1.5}});
 if(!map.getLayer('sport-facility-dot'))map.addLayer({id:'sport-facility-dot',type:'circle',source:'sport-facilities',minzoom:7,filter:['!has','point_count'],paint:{'circle-radius':['interpolate',['linear'],['zoom'],9,3.8,14,6,17,8],'circle-color':sportColorExpression(),'circle-stroke-color':['case',['boolean',['get','linked'],false],'#d94b45','rgba(0,0,0,0)'],'circle-stroke-width':['case',['boolean',['get','linked'],false],1.8,0]}});
 if(!map.getLayer('biathlon-club-dot'))map.addLayer({id:'biathlon-club-dot',type:'circle',source:'biathlon-clubs',minzoom:7,paint:{'circle-radius':['interpolate',['linear'],['zoom'],5,2.7,9,4,14,7,17,2],'circle-color':sportConfig('biathlon')?.color||'#4c8b62','circle-opacity':.95,'circle-stroke-color':'#d94b45','circle-stroke-width':1.8}});
 if(!map.getLayer('biathlon-club-label'))map.addLayer({id:'biathlon-club-label',type:'symbol',source:'biathlon-clubs',minzoom:12,layout:{'text-field':['get','name'],'text-size':11,'text-offset':[0,1.15],'text-anchor':'top','text-max-width':10,'text-allow-overlap':false},paint:{'text-color':'#284e36','text-halo-color':'#fffdf0','text-halo-width':1.4}});
 if(!map.getSource('pitch-markings'))map.addSource('pitch-markings',{type:'geojson',data:empty()});
 if(!map.getSource('stadium-stands'))map.addSource('stadium-stands',{type:'geojson',data:empty()});
 if(!map.getLayer('pitch-markings'))map.addLayer({id:'pitch-markings',type:'line',source:'pitch-markings',minzoom:15,paint:{'line-color':night?'#a6bd95':'#f8f2d8','line-width':['interpolate',['linear'],['zoom'],15,.5,18,2.4],'line-opacity':.8}},'building-3d');
 if(!map.getLayer('stadium-stands'))map.addLayer({id:'stadium-stands',type:'fill-extrusion',source:'stadium-stands',minzoom:15,paint:{'fill-extrusion-color':night?'#ad936f':'#bd8662','fill-extrusion-height':['+',['coalesce',['get','render_height'],6],.5],'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-opacity':1}});
 if(!map.getLayer('stadium-roofs'))map.addLayer({id:'stadium-roofs',type:'fill-extrusion',source:'stadium-stands',minzoom:15,paint:{'fill-extrusion-color':night?'#e4be83':'#ead09a','fill-extrusion-height':['+',['coalesce',['get','render_height'],6],1.1],'fill-extrusion-base':['+',['coalesce',['get','render_height'],6],.55],'fill-extrusion-opacity':1}});
 updateSportMapStyles();
 updateMarkers();
 applyOrthophotoMode();
}
let clubMapLocationPending=false;
function ensureClubMapLocations(){
 const version=[clubs.length,clubCityCentroids.size,clubsDataVersion].join('|');
 if(version===clubMapLocationVersion||clubMapLocationPending)return;
 clubMapLocationPending=true;
 const idleYield=()=>new Promise(resolve=>{
  if(typeof requestIdleCallback==='function')requestIdleCallback(()=>resolve(),{timeout:180});
  else setTimeout(resolve,16);
 });
 const run=async()=>{
  let exact=0,municipality=0,unresolved=0;
  const normalizePlace=value=>norm(value||'').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
  const centroids=[...clubCityCentroids.entries()];
  const centroidTokenIndex=new Map(),centroidFirstTokenIndex=new Map();
  const addIndex=(index,key,value)=>{
   const bucket=index.get(key)||[];
   bucket.push(value);index.set(key,bucket);
  };
  const chunkSize=innerWidth<700?160:900;
  for(let i=0;i<centroids.length;i++){
   if(i>0&&i%chunkSize===0)await idleYield();
   const [name,entry]=centroids[i],tokens=[...new Set(name.split(' ').filter(token=>token.length>=4))];
   if(tokens.length){
    addIndex(centroidFirstTokenIndex,tokens[0],{name,entry});
    for(const token of tokens)addIndex(centroidTokenIndex,token,{name,entry});
   }
  }
  const resolveMunicipality=value=>{
   const key=normalizePlace(value);
   if(!key)return null;
   if(clubCityCentroids.has(key))return clubCityCentroids.get(key);
   const first=key.split(' ')[0];
   let best=null;
   for(const item of centroidFirstTokenIndex.get(first)||[]){
    if((key.startsWith(item.name+' ')||key.startsWith(item.name+' -'))&&(!best||item.name.length>best.name.length))best=item;
   }
   if(best)return best.entry;
   for(const [name,coord] of Object.entries(cities)){
    const cityKey=normalizePlace(name);
    if(cityKey===key||key.startsWith(cityKey+' ')||key.startsWith(cityKey+' -'))
     return {coord:[...coord],city:name,source:'Sportovní atlas · orientační poloha obce'};
   }
   return null;
  };
  const resolveFromText=value=>{
   const normalized=normalizePlace(value),textKey=' '+normalized+' ';
   if(normalized.length<4)return null;
   const tokens=[...new Set(normalized.split(' ').filter(token=>token.length>=4))];
   const buckets=tokens.map(token=>centroidTokenIndex.get(token)).filter(Boolean).sort((a,b)=>a.length-b.length);
   const candidates=buckets[0]||[];
   const matches=candidates.filter(item=>item.name.length>=4&&textKey.includes(' '+item.name+' '));
   if(!matches.length)return null;
   const longestLength=Math.max(...matches.map(item=>item.name.length));
   const longest=matches.filter(item=>item.name.length===longestLength);
   return longest.length===1?longest[0].entry:null;
  };
  const canonicalClubName=value=>normalizePlace(value)
   .replace(/\b(z s|zs|zapsany spolek|spolek|s r o|a s|o s)\b/g,' ')
   .replace(/\b(b tym|tym b|muzi b|zeny b|dorost b|b)\b$/,' ')
   .replace(/\s+/g,' ').trim();
  const exactDirectoryIndex=new Map(),suffixDirectoryIndex=new Map();
  for(let i=0;i<clubs.length;i++){
   if(i>0&&i%chunkSize===0)await idleYield();
   const candidate=clubs[i];
   if(!candidate.cusSource||!candidate.name)continue;
   const key=canonicalClubName(candidate.name);
   if(key.length<5)continue;
   const entry={club:candidate,key,sports:new Set(sportsForClub(candidate))};
   addIndex(exactDirectoryIndex,key,entry);
   const words=key.split(' ');
   for(let start=1;start<words.length;start++)addIndex(suffixDirectoryIndex,words.slice(start).join(' '),entry);
  }
  for(let i=0;i<clubs.length;i++){
   if(i>0&&i%chunkSize===0)await idleYield();
   const club=clubs[i],current=venues[club.id];
   if(Array.isArray(current?.coord)&&current.coord.length===2&&current.coord.every(Number.isFinite)&&current.locationAccuracy!=='unresolved'){
    if(current.approximate)municipality++;else exact++;
    continue;
   }
   let location=club.location;
   if(!Array.isArray(location?.coord)){
    const addressText=[club.address,club.venue,club.profileAddress].filter(Boolean).join(' ');
    const addressCity=String(addressText).match(/\b\d{3}\s?\d{2}\s+([^,]+)/)?.[1];
    location=resolveMunicipality(club.city)||resolveFromText(addressText)||resolveMunicipality(addressCity)||resolveFromText(club.name);
    if(!location){
     const key=canonicalClubName(club.name||'');
     if(key.length>=5){
      const potential=new Set(exactDirectoryIndex.get(key)||[]);
      if(key.length>=6){
       for(const entry of suffixDirectoryIndex.get(key)||[])potential.add(entry);
       const words=key.split(' ');
       for(let start=1;start<words.length;start++){
        for(const entry of exactDirectoryIndex.get(words.slice(start).join(' '))||[])potential.add(entry);
       }
      }
      const wantedSports=new Set(sportsForClub(club)),located=[];
      for(const entry of potential){
       const candidate=entry.club;
       if(candidate===club||!entry.sports.size||![...entry.sports].some(id=>wantedSports.has(id)))continue;
       const candidateLocation=venues[candidate.id]||candidate.location;
       if(Array.isArray(candidateLocation?.coord)&&candidateLocation.coord.length===2&&candidateLocation.coord.every(Number.isFinite))
        located.push({coord:[...candidateLocation.coord],city:candidate.city||'',source:candidateLocation.source||'ČUS · poloha evidovaného klubu'});
       else{
        const municipalityLocation=resolveMunicipality(candidate.city);
        if(municipalityLocation)located.push(municipalityLocation);
       }
      }
      const unique=[];
      for(const item of located)if(!unique.some(other=>distance(item.coord,other.coord)<2000))unique.push(item);
      if(unique.length===1)location=unique[0];
     }
    }
   }
   if(Array.isArray(location?.coord)&&location.coord.length===2&&location.coord.every(Number.isFinite)){
    if(!club.city&&location.city)club.city=location.city;
    venues[club.id]={...location,coord:[...location.coord],approximate:true,
     label:location.label||('Orientační poloha sídla · '+(location.city||club.city||'obec')),
     municipalityCentroid:true};
    municipality++;
   }else{
    delete venues[club.id];
    unresolved++;
   }
  }
  return {total:clubs.length,exact,municipality,unresolved};
 };
 run().then(stats=>{
  const currentVersion=[clubs.length,clubCityCentroids.size,clubsDataVersion].join('|');
  clubMapLocationPending=false;
  if(currentVersion!==version){ensureClubMapLocations();return}
  clubMapLocationStats=stats;
  clubMapLocationVersion=version;
  console.info('Club map coverage:',clubMapLocationStats);
  updateMarkers();
 }).catch(error=>{
  clubMapLocationPending=false;
  console.warn('Club map location indexing was deferred after an error:',error.message);
 });
}

let markerUpdateTimer=null;
function updateMarkers(){
 // Coalesce bursts of map/data events on phones into one GeoJSON refresh.
 if(innerWidth<700){
  clearTimeout(markerUpdateTimer);
  markerUpdateTimer=setTimeout(()=>{markerUpdateTimer=null;updateMarkersNow()},80);
  return;
 }
 updateMarkersNow();
}
function updateMarkersNow(){
 ensureClubMapLocations();
 scheduleBiathlonAddressGeocoding();
 if(!map?.getSource('venues'))return;
 const zoom=map.getZoom(),showFacilities=zoom>=7.5;
 const showEvidenceBiathlon=filter==='all'||filter==='biathlon';
 const biathlonSource=map.getSource('biathlon-clubs');
 const biathlonDataKey=[filter,clubsDataVersion,clubMapLocationVersion,selected?.id||''].join('|');
 if(biathlonSource&&biathlonDataKey!==lastBiathlonDataKey){
  const features=showEvidenceBiathlon?clubs.filter(isOfficialBiathlonClub).filter(club=>{
   const coord=venues[club.id]?.coord||club.location?.coord;
   return Array.isArray(coord)&&coord.length===2&&coord.every(Number.isFinite);
  }).map(club=>{
   const coord=venues[club.id]?.coord||club.location.coord;
   return {type:'Feature',id:club.id,geometry:{type:'Point',coordinates:coord},properties:{
    id:club.id,name:club.name,city:club.city||'',sport:'biathlon',selected:club.id===selected?.id,approximate:!!(venues[club.id]||club.location)?.approximate
   }};
  }):[];
  biathlonSource.setData({type:'FeatureCollection',features});
  lastBiathlonDataKey=biathlonDataKey;
 }
 const showFootballGrounds=(filter==='all'||filter==='football')&&(!showFacilities||!sportFacilities.length);
 for(const layer of ['football-pitches','football-pitch-clusters','football-pitch-cluster-count'])
  if(map.getLayer(layer))map.setLayoutProperty(layer,'visibility',showFootballGrounds?'visible':'none');
 if(!footballPitchDataLoaded&&map.getSource('football-pitches')&&(footballMap.pitches||[]).length){
  const linkedPitches=new Set((footballMap.clubs||[]).filter(club=>club.pitch!=null).map(club=>Number(club.pitch)));
  const features=footballMap.pitches.map((coord,index)=>({coord,index}))
   .filter(item=>linkedPitches.has(item.index)&&Array.isArray(item.coord)&&item.coord.length===2&&item.coord.every(Number.isFinite))
   .map(({coord,index})=>({type:'Feature',geometry:{type:'Point',coordinates:coord},properties:{index,clubLinked:true,sport:'football',facilityType:'Fotbalové hřiště'}}));
  map.getSource('football-pitches').setData({type:'FeatureCollection',features});footballPitchDataLoaded=true;
 }
 const mapBounds=showFacilities?map.getBounds():null;
 // A 0.001° viewport bucket avoids rebuilding GeoJSON for tiny pans; the padded query keeps edge markers ready.
 const viewportKey=mapBounds?[mapBounds.getWest().toFixed(3),mapBounds.getSouth().toFixed(3),mapBounds.getEast().toFixed(3),mapBounds.getNorth().toFixed(3)].join(','):'overview';
 const pad=zoom>=12?.035:zoom>=10.5?.08:.18;
 const visibleFacilities=showFacilities&&facilitySpatialIndexReady?facilitiesInBounds(mapBounds,pad):[];
 const linkedInView=new Set();
 for(const facility of visibleFacilities){
  if(filter!=='all'&&!(facility.sports||[facility.sport]).includes(filter))continue;
  for(const clubId of facilityClubIdsById.get(String(facility.id))||[])linkedInView.add(clubId);
 }
 const linkedClubKey=[...linkedInView].sort().join(',');
 const venueKey=[filter,clubsDataVersion,clubMapLocationVersion,clubs.length,showFacilities?'detail':'overview',linkedClubKey].join('|');
 if(venueKey!==lastVenueDataKey){
  const features=clubs.filter(club=>venues[club.id]?.coord&&clubMatchesFilter(club)&&!(showEvidenceBiathlon&&isOfficialBiathlonClub(club))&&!(showFacilities&&linkedInView.has(club.id))).map(club=>({
   type:'Feature',id:club.id,geometry:{type:'Point',coordinates:venues[club.id].coord},
   properties:{id:club.id,sport:filter!=='all'&&sportsForClub(club).includes(filter)?filter:(club.sport||sportsForClub(club)[0]||'other'),
    live:false,selected:club.id===selected?.id,approximate:!!venues[club.id]?.approximate}
  }));
  map.getSource('venues').setData({type:'FeatureCollection',features});
  lastVenueDataKey=venueKey;lastSelectedFeatureId=null;lastLiveFeatureIds=new Set();
  map.once('idle',updateVenueFeatureStates);
 }else updateVenueFeatureStates();
 const facilityKey=[filter,clubsDataVersion,sportFacilities.length,showFacilities?'visible':'hidden',viewportKey].join('|');
 if(facilitySpatialIndexReady&&facilityKey!==lastFacilityDataKey){
  const facilityFeatures=visibleFacilities.filter(f=>
   Array.isArray(f.coord)&&(filter==='all'||(f.sports||[f.sport]).includes(filter))
  ).map(f=>({type:'Feature',id:f.id,geometry:{type:'Point',coordinates:f.coord},properties:{
   id:f.id,sport:filter!=='all'&&(f.sports||[f.sport]).includes(filter)?filter:f.sport,
   type:f.type,linked:!!(f.clubIds?.length||f.clubId||f.clubNames?.length||f._atlasClubIds?.length),approximate:!!f.approximate
  }}));
  if(map.getSource('sport-facilities'))map.getSource('sport-facilities').setData({type:'FeatureCollection',features:facilityFeatures});
  lastFacilityDataKey=facilityKey;
 }
}
function cameraHome(){
 if(!map)return;
 let mobile=innerWidth<700;
 map.flyTo({center:[16.61,49.20],zoom:mobile?10.0:10.2,pitch:mobile?0:54,bearing:mobile?0:-12,padding:{left:mobile?0:310,right:0,top:0,bottom:0},duration:1100});
}
function select(id,fly=true){
 let c=lookup(id);if(!c)return;if(selected?.id!==id)metric('club',c);selected=c;try{if(typeof window.gtag==='function'){window.gtag('event','club_open',{club_id:String(c.id||''),club_name:String(c.name||''),city:String(c.city||''),sport:String(c.sport||c.sportName||'')})}}catch{};$('#search').value='';$('#results').innerHTML='';renderDetail();updateMarkers();updatePitch();updateStadium();
 focusUntil=Date.now()+2200;updateAudio();
 if(c.facr)loadFacr(c.league);
 enrichProfile(c);
 if(catalog[c.league])loadRegion(c.league).then(()=>{if(selected===c)renderDetail()});
 if(fly&&map&&venues[id]?.coord){if(map.getTerrain())map.setTerrain(null);const mobile=innerWidth<700;map.flyTo({center:venues[id].coord,zoom:venues[id].approximate&&!venues[id].pitchCandidate?12:16.7,pitch:mobile?0:60,bearing:mobile?0:-25,padding:{left:mobile?0:310,right:0,top:0,bottom:0},duration:1600})}
}
function cusDirectoryId(c){
 if(c?.cusDirectoryId)return c.cusDirectoryId;
 if(String(c?.id||'').startsWith('cus-'))return c.id;
 if(c?.cusId)return 'cus-'+String(c.cusId).replace(/^cus-/,'');
 return c?.id||'';
}
async function loadMultisportBasketball(c){
 const clubId=cusDirectoryId(c);
 if(!clubId||multisportBasketball[clubId]||basketballRequests[clubId])return;
 basketballRequests[clubId]=true;
 try{
  const params=new URLSearchParams({clubId,clubName:c.name||'',city:c.city||''});
  const r=await fetch('/api/multisport/basketball?'+params.toString(),{cache:'no-store'});
  if(!r.ok)throw Error('Basketbalová soutěžní data nejsou dostupná.');
  multisportBasketball[clubId]=await r.json();
 }catch(error){multisportBasketball[clubId]={clubId,competitions:[],error:error.message}}
 finally{
  delete basketballRequests[clubId];
  if(selected===c)renderDetail();
 }
}

async function loadBasketballCompetitionIndex(){
 if(basketballCompetitionIndex)return basketballCompetitionIndex;
 if(!basketballCompetitionIndexRequest){
  basketballCompetitionIndexRequest=(async()=>{
   const response=await fetch('/api/basketball/competitions',{cache:'no-store'});
   if(!response.ok)throw Error('Přehled basketbalových soutěží není dostupný.');
   basketballCompetitionIndex=await response.json();return basketballCompetitionIndex;
  })().finally(()=>{basketballCompetitionIndexRequest=null});
 }
 return basketballCompetitionIndexRequest;
}
async function loadBasketballCompetition(id){
 const key=String(id);
 if(basketballCompetitionCache[key])return basketballCompetitionCache[key];
 if(!basketballCompetitionRequests[key]){
  basketballCompetitionRequests[key]=(async()=>{
   const response=await fetch('/api/basketball/competition?id='+encodeURIComponent(key),{cache:'no-store'});
   if(!response.ok)throw Error('Data této basketbalové soutěže nejsou dostupná.');
   const data=await response.json();basketballCompetitionCache[key]=data;return data;
  })().finally(()=>{delete basketballCompetitionRequests[key]});
 }
 return basketballCompetitionRequests[key];
}
function basketballCategoryFor(item){
 const value=norm(item?.category||'');
 if(/\bu\s*\d+|junior|kadet|zaci|minizaci|pripravk|mix/.test(value))return 'youth';
 if(/\bzeny?\b/.test(value))return 'women';
 if(/\bmuzi\b/.test(value))return 'men';
 return 'other';
}
function basketballCategoryMatches(item,category){return category==='all'||basketballCategoryFor(item)===category}
function basketballClubForTeam(teamId,teamName,competition){
 const official=(competition?.matchedTeams||[]).find(team=>String(team.teamId)===String(teamId));
 if(official){const found=lookup(official.clubId);if(found)return found}
 const key=basketballTeamKey(teamName);
 if(!key||key.length<3)return null;
 const matches=clubs.filter(club=>sportsForClub(club).includes('basketball')&&basketballTeamKey(club.name)===key);
 return matches.length===1?matches[0]:null;
}
function showBasketballCompetition(id,focusClubId=null,returnTo='explorer'){
 const meta=basketballCompetitionIndex?.competitions?.find(item=>String(item.id)===String(id));
 const title=meta?.division||meta?.league||'Basketbalová soutěž';
 modal(title,'');let data=null,error=null,loading=true;
 function back(){if(returnTo==='facr')showFacrDirectory();else showCompetitionExplorer()}
 function draw(){
  if(!$('#modal').open||$('#modalTitle').textContent!==title)return;
  if(loading){
   $('#modalBody').innerHTML=(focusClubId?'':'<button class="secondary" id="backBasketball">← Zpět na soutěže</button>')+'<p>Načítám oficiální tabulku a rozpis ČBF…</p>';
   if(!focusClubId)$('#backBasketball').onclick=back;return;
  }
  if(error||!data){
   $('#modalBody').innerHTML=(focusClubId?'':'<button class="secondary" id="backBasketball">← Zpět na soutěže</button>')+'<p class="multisport-note">'+esc(error||'Soutěž se nepodařilo načíst.')+'</p>';
   if(!focusClubId)$('#backBasketball').onclick=back;return;
  }
  const rows=data.table||[],fixtures=data.fixtures||[];
  const focus=focusClubId?lookup(focusClubId):null,focusKey=focus?basketballTeamKey(focus.name):'';
  const teamRows=rows.map(row=>{
   const linked=basketballClubForTeam(row.teamId,row.teamName,data);
   const active=(focusKey&&basketballTeamKey(row.teamName)===focusKey)||(focus&&data.matchedTeams?.some(item=>item.clubId===focus.id&&String(item.teamId)===String(row.teamId)));
   return '<tr'+(active?' class="focus-team"':'')+'><td>'+esc(row.position)+'</td><td>'+(linked?'<button data-basketball-club="'+esc(linked.id)+'">'+esc(row.teamName)+'</button>':esc(row.teamName))+'</td><td>'+esc(row.played)+'</td><td>'+esc(row.wins)+'</td><td>'+esc(row.losses)+'</td><td>'+esc(row.points)+'</td><td>'+esc(row.scored)+':'+esc(row.conceded)+'</td></tr>';
  }).join('');
  const live=fixtures.filter(match=>match.status==='live');
  const upcoming=fixtures.filter(match=>match.status==='scheduled').sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||(a.time||'').localeCompare(b.time||'')).slice(0,12);
  const finished=fixtures.filter(match=>match.status==='finished'||(match.score&&match.status!=='scheduled'&&match.status!=='live')).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||(b.time||'').localeCompare(a.time||'')).slice(0,12);
  const matchHtml=match=>{
   const score=Array.isArray(match.score)?match.score.join(' : '):(match.score||'–');
   const date=formatSportDate(match.date)+(match.time?' · '+match.time:'');
   return '<div class="multisport-event"><strong>'+esc(match.home?.name||'')+' <span>'+esc(score)+'</span> '+esc(match.away?.name||'')+'</strong><small>'+esc(date)+' · '+esc(match.city||match.place||'Místo neuvedeno')+(match.place?' · '+esc(match.place):'')+(match.round?' · '+esc(match.round)+'. kolo':'')+'</small></div>';
  };
  const table=rows.length?'<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>Klub</th><th>Z</th><th>V</th><th>P</th><th>Body</th><th>Skóre</th></tr></thead><tbody>'+teamRows+'</tbody></table></div>':'<p class="multisport-note">Tato soutěžní fáze nemá v exportu ČBF dostupnou tabulku.</p>';
  $('#modalBody').innerHTML=(focusClubId?'':'<button class="secondary" id="backBasketball">← Zpět na soutěže</button>')+
   '<p>ČBF · sezóna '+esc(basketballCompetitionIndex?.season||'2026/27')+' · '+esc([data.category,data.phase].filter(Boolean).join(' · '))+'</p>'+table+
   (live.length?'<h3>Právě probíhá</h3>'+live.map(matchHtml).join(''):'')+
   (upcoming.length?'<h3>Nadcházející zápasy</h3>'+upcoming.map(matchHtml).join(''):'<p class="multisport-note">V exportu nejsou další naplánované zápasy.</p>')+
   (finished.length?'<h3>Poslední zápasy</h3>'+finished.map(matchHtml).join(''):'')+
   '<p><a href="'+esc(data.scheduleUrl||'https://cz.basketball/souteze')+'" target="_blank" rel="noopener">Oficiální rozpis ČBF ↗</a>'+(data.tableUrl?' · <a href="'+esc(data.tableUrl)+'" target="_blank" rel="noopener">Oficiální tabulka ČBF ↗</a>':'')+'</p>'+
   '<p class="multisport-note">Data jsou převzata z oficiálního soutěžního exportu České basketbalové federace.</p>';
  if(!focusClubId)$('#backBasketball').onclick=back;
  $('[data-basketball-club]').forEach(button=>button.onclick=()=>{
   const club=lookup(button.dataset.basketballClub);if(club){$('#modal').close();select(club.id)}
  });
 }
 draw();loadBasketballCompetition(id).then(result=>{data=result;loading=false;draw()}).catch(cause=>{error=cause.message;loading=false;draw()});
}

function formatSportDate(value){
 if(!value)return '';
 const d=new Date(value);
 return Number.isNaN(d.getTime())?String(value):new Intl.DateTimeFormat('cs-CZ',{day:'numeric',month:'numeric',year:'numeric'}).format(d);
}
function basketballCompetitionHtml(comp,index){
 const own=comp.clubTeam||{},id=String(own.teamId||''),ownName=norm(own.teamName||'');
 const rows=comp.table||[],fixtures=comp.fixtures||[];
 const belongs=match=>(id&&(String(match.home?.id)===id||String(match.away?.id)===id))||(ownName&&(norm(match.home?.name)===ownName||norm(match.away?.name)===ownName));
 const clubRow=rows.find(row=>(id&&String(row.teamId)===id)||norm(row.teamName)===ownName);
 const matches=fixtures.filter(belongs);
 const finished=matches.filter(m=>m.status==='finished').sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,3);
 const upcoming=matches.filter(m=>m.status==='scheduled').sort((a,b)=>(a.date||'').localeCompare(b.date||'')).slice(0,3);
 const table=rows.length?'<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>Klub</th><th>Z</th><th>V</th><th>P</th><th>Body</th><th>Skóre</th></tr></thead><tbody>'+
  rows.map(row=>'<tr'+(((id&&String(row.teamId)===id)||norm(row.teamName)===ownName)?' class="focus-team"':'')+'><td>'+esc(row.position)+'</td><td>'+esc(row.teamName)+'</td><td>'+esc(row.played)+'</td><td>'+esc(row.wins)+'</td><td>'+esc(row.losses)+'</td><td>'+esc(row.points)+'</td><td>'+esc(row.scored)+':'+esc(row.conceded)+'</td></tr>').join('')+
  '</tbody></table></div>':'<p class="multisport-note">Tato fáze soutěže nemá veřejnou tabulku.</p>';
 const formatMatch=match=>{
  const date=formatSportDate(match.date),time=match.time?' · '+match.time:' · čas neurčen';
  const score=match.score?match.score.join(' : '):'–';
  return '<div class="multisport-event"><strong>'+esc(match.home?.name||'')+' <span>'+esc(score)+'</span> '+esc(match.away?.name||'')+'</strong><small>'+
   esc(date+time)+' · '+esc(match.city||match.place||'Místo neuvedeno')+(match.place?' · '+esc(match.place):'')+'</small></div>';
 };
 const title=[comp.division,comp.phase,comp.category].filter(Boolean).join(' · ');
 return '<details class="multisport-section basketball-competition" '+(index===0?'open':'')+'><summary><b>'+esc(title||'Basketbalová soutěž')+'</b>'+
  (clubRow?'<span class="competition-rank">'+esc(clubRow.position)+'. místo · '+esc(clubRow.points)+' b.</span>':'')+'</summary>'+
  (clubRow?'<div class="multisport-note">Umístění: '+esc(clubRow.position)+'. · Odehráno '+esc(clubRow.played)+' · '+esc(clubRow.wins)+' výher, '+esc(clubRow.losses)+' proher · '+esc(clubRow.points)+' bodů</div>':'')+
  table+(finished.length?'<h4>Poslední zápasy</h4>'+finished.map(formatMatch).join(''):'')+
  (upcoming.length?'<h4>Nadcházející zápasy</h4>'+upcoming.map(formatMatch).join(''):'')+
  (comp.scheduleUrl?'<p><a href="'+esc(comp.scheduleUrl)+'" target="_blank" rel="noopener">Oficiální rozpis ↗</a>'+(comp.tableUrl?' · <a href="'+esc(comp.tableUrl)+'" target="_blank" rel="noopener">Oficiální tabulka ↗</a>':'')+'</p>':'')+
  '</details>';
}
async function loadClubWebProfile(c){
 const profileUrl=c?.cbfProfileUrl||(c?.officialWebsite?c.website:null);
 if(!profileUrl||clubWebProfiles[c.id]||clubWebRequests[c.id])return;
 const isBasketball=sportsForClub(c).includes('basketball');
 const website=isBasketball?String(profileUrl).replace(/^http:\/\//i,'https://'):profileUrl;
 if(!/^https:\/\//i.test(website))return;
 clubWebRequests[c.id]=true;
 try{
  const response=await fetch('/api/club-web?url='+encodeURIComponent(website),{cache:'no-store'});
  if(!response.ok)throw Error('Oficiální web klubu neposkytl veřejná metadata.');
  const profile=await response.json();
  clubWebProfiles[c.id]=profile;
  if(profile.logo&&!c.logo)c.logo={url:profile.logo,page:profile.website||c.website};
  if(selected===c)renderDetail();
 }catch(error){clubWebProfiles[c.id]={error:error.message}}
 finally{delete clubWebRequests[c.id]}
}
// Resolve directory club addresses to an actual address point instead of leaving
// thousands of clubs pinned to their municipality centroid. Geocoding is lazy,
// cached per club and serialized to respect the public geocoder's rate limits.
function resolveClubAddressLocation(club){
 if(!club?.id)return;
 const current=venues[club.id];
 if(current?.coord&&!current.approximate&&!current.municipalityCentroid)return;
 const address=String(club.address||club.biathlonEvidenceAddress||club.venue||'').trim();
 if(!address)return;
 const cacheKey='sportatlas-address-geocode-v1:'+club.id;
 try{
  const saved=JSON.parse(localStorage.getItem(cacheKey)||'null');
  if(saved?.coord?.length===2&&saved.coord.every(Number.isFinite)){
   venues[club.id]={...(current||{}),coord:saved.coord,label:saved.label,approximate:false,municipalityCentroid:false,locationAccuracy:'exact-address',source:saved.source};
   updateMarkers();return;
  }
  if(saved?.notFound&&Date.now()-saved.checkedAt<30*86400000)return;
 }catch{}
 const pending=resolveClubAddressLocation.pending||(resolveClubAddressLocation.pending=new Set());
 if(pending.has(club.id))return;
 pending.add(club.id);
 const queue=resolveClubAddressLocation.queue||(resolveClubAddressLocation.queue=Promise.resolve());
 const task=queue.then(async()=>{
  await new Promise(resolve=>setTimeout(resolve,1100));
  const street=address.split(',')[0].trim();
  const query=[address,club.city,'Czechia'].filter(Boolean).join(', ');
  const url='https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?'+new URLSearchParams({SingleLine:query,sourceCountry:'CZE',outFields:'Addr_type,Match_addr',maxLocations:'5',f:'pjson'});
  const response=await fetch(url,{headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('Address geocoder returned '+response.status);
  const data=await response.json();
  const normalize=value=>norm(String(value||'')).replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
  const streetKey=normalize(street),streetWords=streetKey.split(' ').filter(word=>word.length>2&&!/^\d/.test(word));
  const houseNumbers=(street.match(/\d+[a-z]?(?:\/\d+[a-z]?)?/gi)||[]).map(normalize).flatMap(value=>value.split(' '));
  const cityKey=normalize(club.city);
  const candidate=(data.candidates||[]).find(item=>{
   const attrs=item.attributes||{},match=normalize(attrs.Match_addr),type=String(attrs.Addr_type||'').toLowerCase();
   return Number(item.score)>=90&&['pointaddress','subaddress'].includes(type)&&
    streetWords.length>0&&streetWords.every(word=>match.includes(word))&&
    houseNumbers.some(number=>number.length>0&&match.split(' ').includes(number))&&
    (!cityKey||match.includes(cityKey));
  });
  if(!candidate||!Number.isFinite(candidate.location?.x)||!Number.isFinite(candidate.location?.y)){
   try{localStorage.setItem(cacheKey,JSON.stringify({notFound:true,checkedAt:Date.now()}))}catch{}
   return;
  }
  const result={coord:[candidate.location.x,candidate.location.y],label:candidate.attributes?.Match_addr||street+' · '+club.city,source:'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer',checkedAt:Date.now()};
  venues[club.id]={...(venues[club.id]||{}),...result,approximate:false,municipalityCentroid:false,locationAccuracy:'exact-address'};
  try{localStorage.setItem(cacheKey,JSON.stringify(result))}catch{}
  updateMarkers();
 }).catch(error=>console.warn('Club address geocoding failed:',club.name,error.message)).finally(()=>pending.delete(club.id));
 resolveClubAddressLocation.queue=task.catch(()=>{});
}

// After the map data is ready, correct registered biathlon club addresses in
// the background. Requests stay serialized and successful points are cached.
// Prostějov is intentionally excluded from this sweep.
let biathlonAddressSweepStarted=false;
function scheduleBiathlonAddressGeocoding(){
 if(biathlonAddressSweepStarted)return;
 biathlonAddressSweepStarted=true;
 const targets=clubs.filter(club=>{
  if(!isOfficialBiathlonClub(club)||club.id==='csb-114'||/prostějov/i.test(club.name||''))return false;
  const address=String(club.address||club.biathlonEvidenceAddress||club.venue||'').trim();
  const current=venues[club.id]||club.location;
  return !!address&&(current?.approximate||current?.municipalityCentroid||!current?.coord);
 });
 let index=0;
 const processNext=()=>{
  const club=targets[index++];
  if(!club)return;
  resolveClubAddressLocation(club);
  if(index<targets.length)setTimeout(processNext,1200);
 };
 if(targets.length)setTimeout(processNext,1800);
}

function renderMultisportDetail(c){
 resolveClubAddressLocation(c);
 const available=sportsForClub(c);
 const active=filter!=='all'&&available.includes(filter)?filter:(c.sport||available[0]);
 const info=sportConfig(active)||sportTypes.find(s=>available.includes(s.id));
 const venue=venues[c.id];
 const webProfile=clubWebProfiles[c.id];
 if(c.officialWebsite&&!webProfile&&!clubWebRequests[c.id])loadClubWebProfile(c);
 const tags=available.map(id=>{
  const s=sportConfig(id);return s?'<span class="sport-club-tag"><i style="background:'+s.color+'"></i>'+esc(s.label)+'</span>':'';
 }).join('');
 const eventsData=multisportEvents[active];
 const today=new Date();today.setHours(0,0,0,0);
 const upcomingBiathlonEvents=(eventsData?.events||[]).filter(event=>{
  const endDate=new Date(String(event.endDate||event.date||'')+'T23:59:59');
  return Number.isFinite(endDate.getTime())&&endDate>=today;
 }).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))).slice(0,3);
 const events=active==='biathlon'?upcomingBiathlonEvents:(eventsData?.events||[]).slice(0,8);
 const dateLabel=value=>{
  if(!value)return '';
  const d=new Date(value);return Number.isNaN(d.getTime())?String(value):new Intl.DateTimeFormat('cs-CZ',{day:'numeric',month:'numeric',year:'numeric'}).format(d);
 };
 const eventsHtml=events.length?events.map(event=>{
  const dateStart=dateLabel(event.date||event.start);
  const date=dateStart+(event.endDate?'–'+dateLabel(event.endDate):'');
  const raceLinks=(event.races||[]).filter(r=>r.resultsUrl||r.startListUrl).slice(0,active==='biathlon'?3:8).map(r=>{
   const url=r.resultsUrl||r.startListUrl;
   return '<a href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(r.name||'Závod')+(r.resultsUrl?' · výsledky':' · startovní listina')+' ↗</a>';
  }).join(' · ');
  return '<div class="multisport-event"><strong>'+esc(event.name||event.title||'Sportovní akce')+'</strong><small>'+
   (date?esc(date)+' · ':'')+esc(event.place||event.city||'Místo konání neuvedeno')+
   (event.raceCount?' · '+esc(event.raceCount)+' závodů':'')+
   (event.participants?' · max. '+esc(event.participants)+' závodníků':'')+
   (event.organizer?' · Pořadatel: '+esc(event.organizer):'')+
   (event.url?' · <a href="'+esc(event.url)+'" target="_blank" rel="noopener">Detail závodu ↗</a>':'')+
   '</small>'+(raceLinks?'<small class="multisport-race-links">'+raceLinks+'</small>':'')+'</div>';
 }).join(''):'';
 let eventSection='';
 if(info?.mode==='events'&&active!=='biathlon'){
  const sourceUrl=info.calendarUrl||info.competitionUrl||info.federationUrl;
  if(events.length){
   eventSection='<section class="multisport-section"><h3>'+(events.some(event=>event.resultsFiles?.length)?'Závody a výsledky':'Nadcházející závody v ČR')+'</h3>'+
    '<p class="multisport-note">Zdroj: '+esc(eventsData?.source||'Oficiální svaz')+(eventsData?.season?' · sezóna '+esc(eventsData.season):'')+'. Jde o závody tohoto sportu, nikoli o potvrzenou účast klubu. Účast je potvrzená pouze tehdy, pokud ji uvádí přímo pořadatel nebo startovní listina.</p>'+
    eventsHtml+
    (eventsData?.resultsUrl?'<p><a href="'+esc(eventsData.resultsUrl)+'" target="_blank" rel="noopener">Evidence výsledků ↗</a></p>':'')+
    (eventsData?.resultsPage?'<p><a href="'+esc(eventsData.resultsPage)+'" target="_blank" rel="noopener">Oficiální výsledky svazu ↗</a></p>':'')+
    (sourceUrl?'<p><a href="'+esc(sourceUrl)+'" target="_blank" rel="noopener">Celý kalendář závodů ↗</a></p>':'')+'</section>';
  }else if(sourceUrl){
   eventSection='<section class="multisport-section"><h3>Závody a akce</h3><p class="multisport-note">'+
    (eventsData?.error?'Kalendář se nepodařilo načíst.':'Kalendář závodů není v tuto chvíli dostupný přímo v mapě.')+
    ' Účast klubu na konkrétní akci není potvrzena.</p><a href="'+esc(sourceUrl)+'" target="_blank" rel="noopener">Oficiální kalendář závodů ↗</a></section>';
  }
  if(info?.eventSource&&!eventsData)loadMultisportEvents(active);
 }
 let competitionSection='';
  if(info?.mode==='league'&&active==='basketball'){
   const clubId=cusDirectoryId(c),data=multisportBasketball[clubId];
   if(!data&&!basketballRequests[clubId])loadMultisportBasketball(c);
   if(data?.competitions?.length){
    const comps=data.competitions.slice(0,8);
    competitionSection='<section class="multisport-section"><h3>Basketbalové soutěže</h3>'+
     '<p class="multisport-note">Oficiální data České basketbalové federace · sezóna '+esc(data.season||'2026/27')+'. Pořadí i zápasy jsou přiřazené podle názvu týmu v soutěžním exportu.</p>'+
     comps.map(basketballCompetitionHtml).join('')+
     (data.competitions.length>comps.length?'<p>Další soutěže: '+(data.competitions.length-comps.length)+'</p>':'')+
     '</section>';
   }else if(data?.error){
    competitionSection='<section class="multisport-section"><h3>Basketbalové soutěže</h3><p class="multisport-note">Oficiální soutěžní data se nepodařilo načíst. Zkus to později.</p></section>';
   }else if(data){
    competitionSection='<section class="multisport-section"><h3>Basketbalové soutěže</h3><p class="multisport-note">Pro tento klub se nepodařilo najít jednoznačnou vazbu na tým v aktuálním soutěžním exportu ČBF. Tabulku nepřiřazujeme odhadem.</p></section>';
   }else{
    competitionSection='<section class="multisport-section"><h3>Basketbalové soutěže</h3><p class="multisport-note">Načítám aktuální tabulky a rozpisy ČBF…</p></section>';
   }
  }else if(info?.mode==='league'&&active==='football'){
   const league=c.league||c.leagues?.find(id=>facrCatalog[id]),data=league?facrFeed[league]:null;
   if(league&&!data&&!facrFeed[league]?.pending)loadFacr(league);
   const clubId=c.facrId||c.id,knownNames=new Set([clubKey(c.name),...(c.aliases||[]).map(id=>clubKey(lookup(id)?.name||''))]);
   const rows=data?.rows||[];
   const fixtures=(data?.fixtures||[]).filter(match=>match.homeId===clubId||match.awayId===clubId||c.aliases?.includes(match.homeId)||c.aliases?.includes(match.awayId)||knownNames.has(clubKey(match.home))||knownNames.has(clubKey(match.away)));
   const focused=rows.find(row=>row.clubId===clubId||c.aliases?.includes(row.clubId)||knownNames.has(clubKey(row.name)));
   const last=fixtures.filter(match=>match.status==='finished').sort((a,b)=>b.timestamp-a.timestamp)[0];
   const next=fixtures.filter(match=>match.status==='scheduled').sort((a,b)=>a.timestamp-b.timestamp)[0];
   const score=match=>Array.isArray(match.score)?match.score.join(' : '):(match.score||'–');
   if(rows.length){
    competitionSection='<section class="multisport-section"><h3>'+(league&&facrCatalog[league]?.name?esc(facrCatalog[league].name):'Fotbalová soutěž')+'</h3>'+
     '<p class="multisport-note">Oficiální tabulka FAČR / Deník FotbalAPI V2. '+(data.sourceLabel?'Zdroj: '+esc(data.sourceLabel)+'. ':'')+(focused?'Klub nalezen v soutěži.':'Soutěž je přiřazena z oficiálního adresáře, ale jeho přesný řádek se nepodařilo potvrdit.')+'</p>'+
     '<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>Klub</th><th>Z</th><th>Skóre</th><th>B</th></tr></thead><tbody>'+
     rows.map(row=>'<tr'+(focused&&row===focused?' class="focus-team"':'')+'><td>'+esc(row.rank)+'</td><td>'+esc(row.name)+'</td><td>'+esc(row.played)+'</td><td>'+esc(row.stats?.score||'–')+'</td><td>'+esc(row.points)+'</td></tr>').join('')+
     '</tbody></table></div>'+
     (last?'<div class="multisport-event"><strong>Poslední zápas: '+esc(last.home)+' '+esc(score(last))+' '+esc(last.away)+'</strong><small>'+esc(last.start||'')+'</small></div>':'')+
     (next?'<div class="multisport-event"><strong>Nadcházející zápas: '+esc(next.home)+' – '+esc(next.away)+'</strong><small>'+esc(next.start||'')+'</small></div>':'')+
     (league&&facrCatalog[league]?.url?'<p><a href="'+esc(facrCatalog[league].url)+'" target="_blank" rel="noopener">Oficiální soutěž FAČR ↗</a> · <a href="'+esc(facrCatalog[league].table)+'" target="_blank" rel="noopener">Zdroj tabulky ↗</a></p>':'')+'</section>';
   }else if(data?.error){
    competitionSection='<section class="multisport-section"><h3>Fotbalová soutěž</h3><p class="multisport-note">Soutěž je přiřazena, ale data se nepodařilo načíst: '+esc(data.message||'zdroj není dostupný')+'</p></section>';
   }else if(league){
    competitionSection='<section class="multisport-section"><h3>'+(facrCatalog[league]?.name?esc(facrCatalog[league].name):'Fotbalová soutěž')+'</h3><p class="multisport-note">Načítám tabulku a zápasy z oficiální soutěže…</p></section>';
   }else{
    competitionSection='<section class="multisport-section"><h3>Fotbalová soutěž</h3><p class="multisport-note">Klub zatím není jednoznačně přiřazen k ID soutěže FAČR. Nejdříve ověřím shodu podle názvu a obce v adresáři FAČR.</p><a href="https://www.fotbal.cz/souteze" target="_blank" rel="noopener">Oficiální soutěže FAČR ↗</a></section>';
   }
  }else if(info?.mode==='league'&&active==='hockey'){
   const teamKey=value=>clubKey(value).replace(/^(hc|hockey club|bk|hk|lhk|vhk|shkm|ihc|hhk)\s+/,'').replace(/\s+(z s|zs)$/,'').trim();
   const aliases=clubs.filter(team=>team.sport==='hockey'&&norm(team.city||'')===norm(c.city||'')&&teamKey(team.name)===teamKey(c.name)).map(team=>team.name);
   const keys=new Set([c.name,...aliases].map(teamKey));
   const rows=Object.entries(feed?.tables||{}).flatMap(([league,list])=>(list||[]).filter(row=>keys.has(teamKey(row.name))).map(row=>({...row,league})));
   const matches=Object.values(feed?.fixtures||{}).flat().filter(match=>keys.has(teamKey(match.home))||keys.has(teamKey(match.away)));
   const last=matches.filter(match=>match.status==='finished').sort((a,b)=>b.timestamp-a.timestamp)[0];
   const next=matches.filter(match=>match.status==='scheduled').sort((a,b)=>a.timestamp-b.timestamp)[0];
   const matchHtml=(match,label)=>match?'<div class="multisport-event"><strong>'+esc(label)+': '+esc(match.home)+' '+esc(Array.isArray(match.score)?match.score.join(' : '):(match.score||'–'))+' '+esc(match.away)+'</strong><small>'+esc(match.start||'')+(match.url?' · <a href="'+esc(match.url)+'" target="_blank" rel="noopener">Detail zápasu ↗</a>':'')+'</small></div>':'';
   if(rows.length||last||next){
    competitionSection='<section class="multisport-section"><h3>Hokejové soutěže</h3>'+
     rows.map(row=>'<div class="multisport-event"><strong>'+esc(row.league)+' · '+esc(row.rank)+'. místo · '+esc(row.name)+'</strong><small>'+esc(row.points)+' bodů · '+esc(row.played)+' odehraných zápasů · Český hokej</small></div>').join('')+
     matchHtml(last,'Poslední zápas')+matchHtml(next,'Nadcházející zápas')+'</section>';
   }else if(!feed?.tables){
    competitionSection='<section class="multisport-section"><h3>Hokejové soutěže</h3><p class="multisport-note">Načítám tabulky a rozpisy Českého hokeje…</p></section>';
   }else{
    competitionSection='<section class="multisport-section"><h3>Hokejové soutěže</h3><p class="multisport-note">Pro tento klub se v aktuálně načtených tabulkách Českého hokeje nepodařilo potvrdit jednoznačný tým. Nechci mu přiřadit cizí výsledky.</p><a href="https://www.czehockey.cz/" target="_blank" rel="noopener">Český hokej ↗</a></section>';
   }
  }else if(info?.mode==='league'){
   const url=info.competitionUrl||info.federationUrl;
   const sportClubCount=clubs.filter(item=>sportsForClub(item).includes(active)).length;
   competitionSection='<section class="multisport-section"><h3>'+esc(info.label)+' · soutěže a tabulky</h3><p class="multisport-note">V evidenci atlasu je '+sportClubCount+' klubů tohoto sportu. Automatické tabulky a výsledky zatím nejsou pro tento svaz napojené, proto se pořadí ani zápasy nedoplňují odhadem.</p>'+
    (url?'<a href="'+esc(url)+'" target="_blank" rel="noopener">Oficiální soutěže a výsledky ↗</a>':'')+'</section>';
  }
  const sources=[];
 const isBiathlon=active==='biathlon';
 if(isBiathlon){
  const biathlonId=Number(c.biathlonEvidenceId||String(c.id||'').replace(/^csb-/,''));
  const clubWebsite=biathlonOfficialWebsites[biathlonId]||null;
  sources.push('<a href="https://www.biatlon.cz/" target="_blank" rel="noopener">Český svaz biatlonu ↗</a>');
  sources.push('<a href="https://evidence.biatlon.cz/#/udalosti" target="_blank" rel="noopener">Evidence · události ↗</a>');
 }else{
  if(!c.officialWebsite){
   const fallback=c.cusProfileUrl||c.profileUrl;
   if(fallback)sources.push('<a href="'+esc(fallback)+'" target="_blank" rel="noopener">Doplňující profil v ČUS ↗</a>');
  }
  if(info?.federationUrl)sources.push('<a href="'+esc(info.federationUrl)+'" target="_blank" rel="noopener">Web svazu ↗</a>');
 }
 if(c.cbfProfileUrl)sources.push('<a href="'+esc(c.cbfProfileUrl)+'" target="_blank" rel="noopener">Profil klubu ČBF ↗</a>');
 const clubTickets=webProfile?.tickets?'<a class="ticket-button" href="'+esc(webProfile.tickets)+'" target="_blank" rel="noopener">🎟 Oficiální vstupenky klubu ↗</a>':'';
 if(webProfile?.calendar&&!isBiathlon)sources.push('<a href="'+esc(webProfile.calendar)+'" target="_blank" rel="noopener">Kalendář klubu ↗</a>');
 if(!isBiathlon&&info?.competitionUrl&&(info?.mode!=='league'||active==='basketball'))sources.push('<a href="'+esc(info.competitionUrl)+'" target="_blank" rel="noopener">Soutěže ↗</a>');
 if(!isBiathlon&&info?.calendarUrl&&info?.mode!=='events')sources.push('<a href="'+esc(info.calendarUrl)+'" target="_blank" rel="noopener">Kalendář ↗</a>');
 const memberCount=Number(c.membersBySport?.[active]??(active==='basketball'?c.membersBySport?.basketball:0));
 const memberInfo=Number.isFinite(memberCount)&&memberCount>0?'<p class="multisport-note">V evidenci ČUS: '+esc(memberCount)+' členů v oddílu '+esc(info?.label||active)+'.</p>':'';
 const locationText=c.address||c.venue||c.city||'Adresa není v adresáři uvedena';
 const approximation=venue?.facilityDerived?'<p class="approx-note">Bod na mapě je umístěn na evidovaném sportovišti přiřazeném ke klubu.</p>':venue?.approximate?'<p class="approx-note">Klub nemá dohledané konkrétní sportoviště; bod je proto umístěn přibližně do středu obce.</p>':'';

 const placeButton=venue?.coord?'<button class="primary" id="fly">Přiblížit polohu</button>':'';
 const officialClubWebsite=isBiathlon?(biathlonOfficialWebsites[Number(c.biathlonEvidenceId||String(c.id||'').replace(/^csb-/,''))]||null):(c.officialWebsite&&/^https?:\/\//i.test(c.website||'')?c.website:null);
 const websiteButton=officialClubWebsite?'<a class="primary official-website-button" href="'+esc(officialClubWebsite)+'" target="_blank" rel="noopener">Web klubu ↗</a>':'';
 const clubLogo=c.logo?.url||webProfile?.logo||null;
 const clubImage=webProfile?.image||null;
 const clubImageHtml=clubLogo?'<div class="hero club-logo-hero"><img src="'+esc(clubLogo)+'" alt="Logo klubu '+esc(c.name)+'" loading="lazy"></div>':
  clubImage?'<div class="hero"><img src="'+esc(clubImage)+'" alt="Fotografie klubu '+esc(c.name)+'" loading="lazy"></div>':'';
 const clubEvents=Array.isArray(webProfile?.events)?webProfile.events:[];
 const pastClubEvent=clubEvents.filter(e=>e.timestamp&&e.timestamp<Date.now()).sort((a,b)=>b.timestamp-a.timestamp)[0];
 const nextClubEvent=clubEvents.filter(e=>e.timestamp&&e.timestamp>=Date.now()).sort((a,b)=>a.timestamp-b.timestamp)[0];
 const clubEventCard=(event,label)=>event?'<div class="multisport-event"><strong>'+esc(label)+': '+esc(event.name)+'</strong><small>'+esc(event.dateLabel||'')+(event.location?' · '+esc(event.location):'')+(event.url?' · <a href="'+esc(event.url)+'" target="_blank" rel="noopener">Detail ↗</a>':'')+'</small></div>':'';
 const clubEventSection=!isBiathlon&&(pastClubEvent||nextClubEvent)?'<section class="multisport-section"><h3>Akce klubu</h3>'+clubEventCard(pastClubEvent,'Poslední akce')+clubEventCard(nextClubEvent,'Nadcházející akce')+'<p class="multisport-note">Údaje převzaté z veřejných informací na oficiálním webu klubu.</p></section>':'';
 $('#detail').innerHTML=clubImageHtml+'<div class="detail-content"><div class="detail-kicker">'+esc(c.city||'Sportovní klub')+'</div><h2>'+esc(c.name)+'</h2>'+
  '<div class="venue">'+esc(locationText)+'</div>'+approximation+
  '<div class="sport-club-tags">'+tags+'</div>'+memberInfo+
  (c.description?'<p>'+esc(c.description)+'</p>':'')+
  clubEventSection+competitionSection+eventSection+
  (webProfile?.error?'<p class="multisport-note">Veřejné informace z webu klubu se nepodařilo načíst. Odkaz na oficiální stránky zůstává dostupný.</p>':'')+
  '<div class="detail-actions">'+placeButton+websiteButton+(clubTickets?'<span> · </span>'+clubTickets:'')+'</div>'+'<section class="detail-community"><h3>Komunita</h3>'+favoriteButtonHtml('club',c.id)+'<span class="club-favorite-count" data-club-favorite-count="'+esc(c.id)+'" aria-label="Počet lidí, kteří mají klub v oblíbených">♡ …</span>'+commentButtonHtml('club',c.id)+placeFeedbackButtonHtml('club',c.id,c.name)+'</section>'+
  (sources.length?'<div class="multisport-sources">'+sources.join(' · ')+'</div>':'')+
  linkedFacilitiesHtml(c)+
  '<div class="source-note">'+(c.officialWebsite?'Primárním zdrojem je oficiální web klubu.':'Oficiální web klubu nebyl nalezen; zobrazen je pouze doplňující záznam ČUS.')+' Poloha a přístupnost mohou být orientační.</div></div>';
 $('#fly')?.addEventListener('click',()=>{if(venue?.coord)map?.flyTo({center:venue.coord,zoom:Math.max(14,map.getZoom()),duration:650})});
 wireFacilityLinks();wireFavoriteButtons();wireCommentButtons();wirePlaceFeedbackButtons();loadClubFavoriteCount(c.id);
}
function renderDetail(){
 let c=selected;
 resolveClubAddressLocation(c);
 if(c?.sport==='football'&&(c.facr||c.id==='club-6'||clubKey(c.name)==='fc zbrojovka brno')){const preferred=preferredFootballLeague(c);if(preferred)c.league=preferred}
 if(c?.multisportOnly||(c?.cusSource&&filter!=='all'&&filter!==c.sport)){renderMultisportDetail(c);return}
 let v=venues[c.id],r=standingFor(c),all=fixturesFor(c),now=Date.now(),hockeyLive=c.sport==='hockey'?all.filter(x=>x.status==='live'&&Number.isFinite(x.timestamp)&&x.timestamp<=now&&now-x.timestamp<=3*3600000).sort((a,b)=>b.timestamp-a.timestamp)[0]:null,liveCandidate=all.filter(m=>m.status==='live'||(m.status!=='finished'&&m.score&&Number.isFinite(m.timestamp)&&m.timestamp<=now&&now-m.timestamp<=4*3600000)).sort((a,b)=>b.timestamp-a.timestamp)[0],live= c.sport==='hockey'?(hockeyLive?{...hockeyLive,status:'live'}:null):(liveCandidate?{...liveCandidate,status:'live'}:null),next=(c.sport==='hockey'?all.filter(m=>m.status!=='finished'&&m.timestamp>now):all.filter(m=>m.status==='scheduled'&&m.timestamp>now)).sort((a,b)=>a.timestamp-b.timestamp)[0],last=(c.sport==='hockey'?all.filter(m=>Number.isFinite(m.timestamp)&&m.timestamp<now&&m!==hockeyLive&&(m.status==='finished'||m.status!=='live'||now-m.timestamp>3*3600000)):all.filter(m=>m.status==='finished')).sort((a,b)=>b.timestamp-a.timestamp)[0],recentlyFinished=false,m=live||next,peers=clubs.filter(x=>venues[x.id]?.coord&&v?.coord&&Math.hypot((venues[x.id].coord[0]-v.coord[0])*.65,venues[x.id].coord[1]-v.coord[1])<.001);
 $('#detail').dataset.clubId=c.id;
 let logo=c.logo||v?.logo;
 let photo=v?.photo?'<img id="venuePhoto" src="'+esc(v.photo)+'" alt="Fotografie stadionu '+esc(c.venue)+'">'+
 '<a class="photo-credit" href="'+esc(v.credit.page)+'" target="_blank" rel="noopener">Foto: '+esc(v.credit.author)+' · zdroj</a>':logo?'<div class="logo-fallback"><img id="clubLogo" src="'+esc(logo.url)+'" alt="Logo '+esc(c.name)+'"><a href="'+esc(logo.page)+'" target="_blank" rel="noopener">Zdroj loga ↗</a></div>':'<div class="photo-empty">Fotografie ani logo nejsou dostupné.</div>';
 let head=m?.status==='live'?(verifiedLive(c)?'Ověřený živý zápas':'Živý zápas · místo nepotvrzeno'):m?.status==='scheduled'?'Plánovaný zápas':m?.status==='finished'?'Poslední zápas':'Stav zápasu nepotvrzen';
 function matchCard(m,label){let ticket=matchDetails[m?.url]?.ticket;if(!m)return '';if(m.status==='live'&&(!m.score||!Array.isArray(m.score)||!m.home||!m.away))return '<div class="match live"><div class="match-head">Právě probíhá</div></div>';return '<div class="match '+(m.status==='live'?'live':'')+'"><div class="match-head">'+esc(label)+(m.competition?' · '+esc(m.competition):'')+'</div><div class="score-row"><span>'+esc(m.home)+'</span><b>'+esc(Array.isArray(m.score)?m.score.join(' : '):m.score||'–')+'</b><span>'+esc(m.away)+'</span></div><div class="match-note">'+esc(m.start)+(m.url?' · <a href="'+esc(m.url)+'" target="_blank" rel="noopener">Detail zápasu</a>':'')+(m.sourceLabel?' · '+esc(m.sourceLabel):(c.sport==='hockey'?' · Český hokej':' · FAČR'))+(ticket?' · <a href="'+esc(ticket)+'" target="_blank" rel="noopener">Vstupenky ↗</a>':'')+'</div></div>'}
 let nextHome=all.filter(m=>m.status==='scheduled'&&m.homeId===(c.facrId||c.id)).sort((a,b)=>a.timestamp-b.timestamp)[0];
 let portal=ticketPortals[c.id]?.portal;
 let ticketBox=portal?'<a class="ticket-button" href="'+esc(portal)+'" target="_blank" rel="noopener">🎟 Oficiální vstupenky klubu ↗</a>':/^club-/.test(c.id)?'<div class="ticket-unavailable">Oficiální prodejní stránka není k dispozici.</div>':'';
 if(c.sport==='football'&&next&&!portal&&/^club-/.test(c.id)){
  let key=ticketKey(c,next),t=matchDetails[next.url]?.ticket||ticketCache[key]?.ticket;
  ticketBox=t?'<a class="ticket-button" href="'+esc(t)+'" target="_blank" rel="noopener">🎟 Koupit lístky na další zápas ↗</a>':'<div class="ticket-unavailable">'+(ticketRequests[key]?'Ověřuji oficiální prodej vstupenek…':'Oficiální odkaz na nákup lístků pro tento zápas není k dispozici.')+(ticketCache[key]?.portal?' · <a href="'+esc(ticketCache[key].portal)+'" target="_blank" rel="noopener">Prodejní stránka klubu ↗</a>':'')+'</div>';
  if(!t)requestTicket(c,next);
 }
 if(portal&&next){
  let t=matchDetails[next.url]?.ticket||ticketCache[ticketKey(c,next)]?.ticket;
  if(t)ticketBox='<a class="ticket-button" href="'+esc(t)+'" target="_blank" rel="noopener">🎟 Koupit lístky na další zápas ↗</a>'+ticketBox;
  else ticketBox+='<div class="ticket-unavailable">Prodejní stránka klubu vede na domácí utkání. Dostupnost dalšího zápasu ověřte v prodeji.</div>';
 }
 if(c.sport==='football'&&nextHome&&nextHome!==next&&!c.facr&&!c.directoryOnly){
  let key=ticketKey(c,nextHome),t=matchDetails[nextHome.url]?.ticket||ticketCache[key]?.ticket;
  if(!t)requestTicket(c,nextHome);
  if(t)ticketBox+='<a class="ticket-button" href="'+esc(t)+'" target="_blank" rel="noopener">🎟 Prodej na domácí zápas · '+esc(nextHome.away)+' ↗</a>';
 }
  let match;
 if(c.sport==='hockey'){
  const competition={H1:14,H2:2,H3:18}[c.league]||14;
  const resultsUrl='https://ceskyhokej.cz/competition/games/'+competition;
  const hockeyCard=(game,label,isLive=false)=>{
   if(!game)return '';
   const score=Array.isArray(game.score)?game.score.join(' : '):game.score||'–';
   const date=game.start||new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(game.timestamp);
   return '<div class="match '+(isLive?'live':'')+'"><div class="match-head">'+(isLive?'🔴 ŽIVĚ':esc(label))+'</div><div class="score-row"><span>'+esc(game.home||c.name)+'</span><b>'+esc(score)+'</b><span>'+esc(game.away||'')+'</span></div><div class="match-note">'+esc(date)+'</div>'+(isLive?'<a class="match-live-link" href="'+resultsUrl+'" target="_blank" rel="noopener">Sledovat aktuální výsledky · Český hokej ↗</a>':'')+'</div>';
  };
  match=live?hockeyCard(live,'Živý zápas',true):next?hockeyCard(next,'Nadcházející zápas'): '<div class="match"><div class="match-head">Nadcházející zápas</div><div class="match-note">Další termín zatím není dostupný.</div></div>';
  match+=last?hockeyCard(last,'Poslední zápas'): '<div class="match"><div class="match-head">Poslední zápas</div><div class="match-note">Výsledek posledního zápasu zatím není dostupný.</div></div>';
 }else{
  match=live?matchCard(live,'Právě probíhá'):next?matchCard(next,venueMatches(next,c)?'Nadcházející zápas na stadionu':'Nadcházející zápas týmu'):'<div class="match"><div class="match-head">Nadcházející zápas</div><div class="match-note">Termín dalšího utkání zatím není dostupný.</div></div>';
  match+=last?matchCard(last,'Poslední odehraný zápas'):'<div class="match"><div class="match-head">Poslední odehraný zápas</div><div class="match-note">Výsledek posledního utkání zatím není dostupný.</div></div>';
 }
 if(c.sport==='football'&&(c.facr||c.directoryOnly)){
  const issue=c.facr?facrFeed[c.league]?.fixturesError:null;
  if(issue)match+='<p class="approx-note">Rozpis FAČR se nepodařilo načíst: '+esc(issue)+'. Údaje nejsou nahrazeny odhadem.</p>';
 }
 let atGround=stadiumGames(c),groundNext=atGround.filter(x=>x.status==='scheduled').sort((a,b)=>a.timestamp-b.timestamp)[0],groundLast=atGround.filter(x=>x.status==='finished').sort((a,b)=>b.timestamp-a.timestamp)[0];
 if(c.sport!=='hockey'&&groundNext&&groundNext.url!==next?.url&&venueMatches(groundNext,c))match+=matchCard(groundNext,'Příští zápas na stadionu');
 if(c.sport!=='hockey'&&groundLast&&groundLast.url!==last?.url&&venueMatches(groundLast,c))match+=matchCard(groundLast,'Poslední zápas na stadionu');
 if(!match)match='<div class="match"><div class="match-head">Zápas</div><div class="match-note">Zdroj nyní neposkytuje potvrzený zápas.</div></div>';
 $('#detail').innerHTML='<div class="hero">'+photo+'</div><div class="detail-content"><div class="detail-kicker">'+esc(c.city==='Viktoria Žižkov'?'Praha':c.city)+'</div><h2>'+esc(c.name)+'</h2><div class="venue">'+esc(v?.approximate?(c.venue||'Fotbalové hřiště'):v?.label||c.venue)+'</div>'+
 (v?.approximate?'<p class="approx-note">○ '+(v.pitchCandidate?'Hřiště přiřazeno podle vzdálenosti. Domácí využití není ověřeno.':'Orientační poloha obce podle názvu klubu. Přesná poloha hřiště není ověřena.')+'</p>':'')+
 (c.profileAddress?'<p class="approx-note">Adresa v klubovém profilu · '+esc(c.profileAddress)+'</p>':'')+
 (c.disciplines?.length?'<div class="fact-label">Sportovní oddíly</div><p class="match-note">'+esc(c.disciplines.join(' · '))+'</p>':'')+
 (peers.length>1?'<select class="club-select" id="peer" aria-label="Klub na tomto stadionu">'+peers.map(p=>'<option value="'+p.id+'" '+(p.id===c.id?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select>':'')+
 ticketBox+match+'<div class="facts"><div class="rank-badge">'+(r?.rank?esc(r.rank)+'.':'–')+'</div><div><div class="fact-label">Pořadí v soutěži</div><div class="fact-name">'+esc(leagues[c.league]||facrCatalog[c.league]?.name||'Soutěž nepotvrzena')+(r?.points!=null?' · '+esc(r.points)+' b.':'')+'</div>'+(r?'<div class="match-note">Odehráno '+esc(r.played)+(r.stats?.score?' · Skóre '+esc(r.stats.score):r.stats?.goalsFor!=null?' · Skóre '+esc(r.stats.goalsFor)+':'+esc(r.stats.goalsAgainst):'')+'</div>':'')+'</div></div>'+
 '<div class="detail-actions">'+(v?.coord?'<button class="primary" id="fly">'+(v?.approximate&&!v.pitchCandidate?'Přiblížit oblast':'Přiblížit hřiště')+'</button>':'')+'<a class="'+(c.officialWebsite?'primary official-website-button':'secondary')+'" href="'+esc(c.website)+'" target="_blank" rel="noopener">'+(c.officialWebsite?'Web klubu':c.directoryOnly?'Profil Fotbal v okolí':c.facr?'Rozpis FAČR':catalog[c.league]&&!c.officialWebsite?'Profil soutěže':'Web klubu')+' ↗</a>'+(c.directoryOnly?'<button class="secondary" id="findCompetition">Najít soutěž</button>':'<button class="secondary" id="clubTable">Tabulka klubu</button>')+'</div>'+'<section class="detail-community"><h3>Komunita</h3>'+favoriteButtonHtml('club',c.id)+'<span class="club-favorite-count" data-club-favorite-count="'+esc(c.id)+'" aria-label="Počet lidí, kteří mají klub v oblíbených">♡ …</span>'+commentButtonHtml('club',c.id)+placeFeedbackButtonHtml('club',c.id,c.name)+'</section>'+
 linkedFacilitiesHtml(c)+
 (projects[c.id]?'<div class="project-note"><b>Plán stadionu</b><p>'+esc(projects[c.id].text)+' <a href="'+esc(projects[c.id].url)+'" target="_blank" rel="noopener">Zdroj ↗</a></p></div>':'')+
 (c.details?'<details class="project-note"><summary>Údaje o stadionu</summary><p>'+esc(c.details.replace(/(Město|Kapacita|Rozměry hrací plochy|Osvětlení|Zdroj fotografie):/g,' · $1: '))+'</p></details>':'')+
 (c.venueInfo?'<div class="project-note"><a href="'+esc(c.venueInfo)+'" target="_blank" rel="noopener">Podrobnosti stadionu ↗</a></div>':'')+
 '<div class="source-note"><a href="'+esc(facrCatalog[c.league]?.table||catalog[c.league]?.source||feed?.sources?.[c.league]?.table||'#')+'" target="_blank" rel="noopener">Zdroj tabulky</a>'+(c.profileSource?' · <a href="'+esc(c.profileSource)+'" target="_blank" rel="noopener">Profil Sportmap</a>':'')+(v?.source?' · <a href="'+esc(v.source)+'" target="_blank" rel="noopener">Zdroj stadionu</a>':'')+(v?.credit?' · <a href="'+esc(v.credit.license)+'" target="_blank" rel="noopener">Zdroj fotografie</a>':'')+'</div></div>';
 $('#peer')?.addEventListener('change',e=>select(e.target.value,false));$('#fly')?.addEventListener('click',()=>select(c.id));wireFacilityLinks();wireFavoriteButtons();wireCommentButtons();loadClubFavoriteCount(c.id);
 wirePlaceFeedbackButtons();$('#clubTable')?.addEventListener('click',()=>c.facr?showCompetitionTable(c.league,c.facrId||c.id):showLeague(c.league,c.id));
 $('#findCompetition')?.addEventListener('click',()=>showClubCompetition(c));
 $('#venuePhoto')?.addEventListener('error',e=>{e.target.replaceWith(Object.assign(document.createElement('span'),{className:'photo-empty',textContent:'Fotografii se nepodařilo načíst.'}))});
 $('#clubLogo')?.addEventListener('error',e=>{e.target.replaceWith(Object.assign(document.createElement('span'),{className:'photo-empty',textContent:'Logo se nepodařilo načíst.'}))});
 for(let game of [live,next,last,groundNext,groundLast])if(game?.url&&!c.facr&&!game.competition)loadMatch(game);
}
let facilityPreviewMap=null,facilityPreviewMarker=null;
function disposeFacilityAerialPreview(){
 if(facilityPreviewMarker){facilityPreviewMarker.remove();facilityPreviewMarker=null}
 if(facilityPreviewMap){facilityPreviewMap.remove();facilityPreviewMap=null}
}
$('#modal')?.addEventListener('close',disposeFacilityAerialPreview);
function renderFacilityAerialPreview(f){
 const container=$('#facilityAerialPreview'),lib=window.maplibregl;
 if(!container||!Array.isArray(f?.coord)||!lib?.Map)return;
 disposeFacilityAerialPreview();
 try{
  const previewMap=new lib.Map({
   container,
   style:{version:8,sources:{cuzkOrtho:{type:'raster',tiles:['https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/{z}/{y}/{x}'],tileSize:256,attribution:'Ortofoto © ČÚZK'}},layers:[{id:'cuzkOrthoLayer',type:'raster',source:'cuzkOrtho'}]},
   center:f.coord,zoom:17.2,minZoom:13,maxZoom:19,attributionControl:false,
   interactive:true,dragRotate:false,pitchWithRotate:false,scrollZoom:false
  });
  facilityPreviewMap=previewMap;
  previewMap.on('load',()=>{
   if(facilityPreviewMap!==previewMap)return;
   facilityPreviewMarker=new lib.Marker({color:'#e5ad50',scale:1.05}).setLngLat(f.coord).addTo(previewMap);
   previewMap.resize();
  });
 }catch(error){container.innerHTML='<div class="facility-aerial-error">Letecký snímek se nepodařilo načíst.</div>'}
}
function modal(title,html){$('#modalTitle').textContent=title;$('#modalBody').innerHTML=html;if(!$('#modal').open)$('#modal').showModal()}
function linkedFacilitiesHtml(club){
 const items=facilitiesByClub.get(club.id)||[];
 if(!items.length)return '';
 const visible=items.slice(0,8);
 return '<section class="multisport-section"><h3>Sportoviště klubu</h3>'+
  visible.map(f=>'<div class="multisport-event"><button class="facility-link" data-facility-id="'+esc(f.id)+'"><strong>'+esc(f.name||f.type||'Sportoviště')+'</strong></button><small>'+esc(f.type||'Sportoviště')+(f.city?' · '+esc(f.city):'')+(f.facilityCount>1?' · '+esc(f.facilityCount)+' částí areálu':'')+'</small></div>').join('')+
  (items.length>visible.length?'<p class="multisport-note">Další přiřazená sportoviště: '+(items.length-visible.length)+'</p>':'')+
  '</section>';
}
function wireFacilityLinks(){
 $$('[data-facility-id]').forEach(button=>button.addEventListener('click',()=>{
  const id=button.dataset.facilityId;
  showSportFacility(id);
 }));
}
function showSportFacility(id){
 let f=sportFacilities.find(x=>x.id===id);if(!f)return;
 const linkedIds=[...new Set([...(f.clubIds||[]),...(f.clubId?[f.clubId]:[])])];
 const linkedById=linkedIds.map(lookup).filter(Boolean);
 const linkedByName=(f.clubNames||[]).flatMap(name=>{
  let matches=clubs.filter(club=>clubKey(club.name)===clubKey(name)&&sportsForClub(club).some(id=>(f.sports||[f.sport]).includes(id)));
  if(matches.length>1&&f.city){
   const local=matches.filter(club=>norm(club.city).replace(/\s+/g,' ').trim()===norm(f.city).replace(/\s+/g,' ').trim());
   if(local.length)matches=local;
  }
  return matches.length===1?matches:[];
 });
 const linkedByVenue=clubs.filter(club=>(facilitiesByClub.get(club.id)||[]).some(item=>item.id===f.id));
 const linkedClubMap=new Map([...linkedById,...linkedByName,...linkedByVenue].map(club=>[club.id,club]));
 // ShipEx Arena is shared by the men's first teams of Zbrojovka and Artis.
 if(f.id==='osm-way-1483322104'){
  for(const id of ['club-6','club-7']){
   const club=clubs.find(item=>item.id===id);
   if(club)linkedClubMap.set(club.id,club);
  }
 }
 const linkedClubs=[...linkedClubMap.values()];
 const sportLabel=f.sportLabel||(f.sports||[f.sport]).map(id=>sportConfig(id)?.label||id).join(', ');
 const classificationNote=(f.classificationNote||
  (f.classificationMethod==='osm-sport-tag'?'Sport je převzat z výslovného označení sport=* v OpenStreetMap.':
   f.classificationMethod==='osm-name-hint'?'Sport je odvozen z názvu zařízení v OpenStreetMap.':
    f.classificationMethod==='osm-facility-type'?'Druh sportu je odvozen ze specializovaného typu zařízení v OpenStreetMap.':
   'Dostupné mapové údaje neupřesňují druh sportu.'))+
  (f.aerialReviewStatus==='not-reviewed'?' Předběžné určení zatím nebylo ručně ověřeno na leteckém snímku.':'');
 const hasAssociationMarker=value=>/\b(tj|sk|fk|fc|hc|hk|sokol|spolek|klub|association|club|tělovýchovná|jednota)\b/i.test(String(value||''));
 const associationText=[f.operator,f.name].find(value=>hasAssociationMarker(value))||'';
 const associationIsOperator=!!f.operator&&hasAssociationMarker(f.operator);
 const confidenceType=f.clubMatch||f._atlasClubMatch;
 const confidence=confidenceType==='biathlon-range-in-municipality'?'jediný aktivní biatlonový klub v obci':
  confidenceType==='biathlon-range-name-match'?'podle jednoznačné shody názvu biatlonového areálu':
  confidenceType==='biathlon-range-unique-nearby'?'jediný aktivní biatlonový klub do 1,5 km':
  confidenceType==='name-or-operator'?'podle názvu nebo provozovatele':
  confidenceType==='unique-club-in-municipality'?'jediný klub daného sportu v obci':
  confidenceType==='nearest-club'?'nejbližší jednoznačný klub stejného sportu':
  confidenceType==='football-map-home-ground'?'domácí hřiště podle fotbalového adresáře':
  confidenceType==='football-map-pitch'?'přesná poloha hřiště podle fotbalové mapy':
  confidenceType==='nearest-football-club-estimate'?'odhad podle nejbližšího fotbalového klubu (do 400 m); domácí využití není potvrzené':
  confidenceType==='precise-nearest-club'?'přesná poloha klubu a sportoviště':
  confidenceType==='exact-club-name-in-municipality'?'přesná shoda názvu klubu a sportoviště ve stejné obci':
  confidenceType==='curated-hockey-home-rink'?'ověřená domácí hala podle údajů hokejového klubu':'ověřená vazba';
 let mainInfo='<div class="facility-summary">'+
  '<div class="facility-tags">'+(f.type?'<span class="facility-tag">'+esc(f.type)+'</span>':'')+(sportLabel?'<span class="facility-tag facility-tag-sport">'+esc(sportLabel)+'</span>':'')+'</div>'+
  (f.address?'<p class="facility-address"><span>Adresa</span>'+esc(f.address)+'</p>':'')+
  (f.facilityCount>1?'<p><b>Počet '+esc(f.facilityUnit||'částí areálu')+':</b> '+f.facilityCount+'</p>':'')+
  (f.operator?'<p><b>'+(associationIsOperator?'Spolek / klub / TJ':'Provozovatel')+':</b> '+esc(f.operator)+'</p>':(associationText?'<p><b>Spolek / klub / TJ:</b> '+esc(associationText)+'</p>':''))+
  (f.phone?'<p><b>Telefon:</b> '+esc(f.phone)+'</p>':'')+
  (f.openingHours?'<p><b>Otevírací doba:</b> '+esc(f.openingHours)+'</p>':'')+
  (f.description?'<p class="facility-description">'+esc(f.description)+'</p>':'')+
  (f.accessStatus?'<p class="facility-access"><b>Přístupnost:</b> '+esc(f.accessStatus)+'.</p>':'')+
  '</div>';
 let clubInfo=linkedClubs.length?'<section class="facility-clubs"><h3>Kluby a oddíly na sportovišti</h3>'+listButtons(linkedClubs)+'</section>':'<p class="facility-no-club">Na tomto sportovišti zatím není evidován žádný klub.</p>';
 let sourceInfo='<section class="facility-info-box"><b>Informace a zdroje</b>'+
  (classificationNote?'<p>'+esc(classificationNote)+'</p>':'')+
  (confidenceType?'<p>Přiřazení klubu: '+esc(confidence)+'.</p>':'')+
  (f.source?'<p>Zdroj: <a href="'+esc(f.source)+'" target="_blank" rel="noopener">'+esc(f.sourceLabel||'OpenStreetMap')+' ↗</a></p>':'')+
  '</section>';
 let aerialPreview=f.coord?'<section class="facility-aerial"><div class="facility-aerial-heading">Letecký snímek sportoviště</div><div id="facilityAerialPreview" role="img" aria-label="Letecký snímek sportoviště s vyznačenou polohou"></div><div class="facility-aerial-credit">Ortofoto © ČÚZK · poloha podle mapových dat</div></section>':'';
 let html=aerialPreview+mainInfo+'<div class="facility-favorite">'+favoriteButtonHtml('facility',f.id)+commentButtonHtml('facility',f.id)+placeFeedbackButtonHtml('facility',f.id,f.name)+'</div>'+clubInfo+(f.website?'<p class="facility-website"><a href="'+esc(f.website)+'" target="_blank" rel="noopener">Web sportoviště ↗</a></p>':'')+sourceInfo+
  (f.coord?'<button class="secondary" id="showFacilityOrtho">Zobrazit na leteckém snímku</button>':'');
 modal(f.name,html);if(f.coord)requestAnimationFrame(()=>renderFacilityAerialPreview(f));wireList();wireFavoriteButtons();wireCommentButtons();wirePlaceFeedbackButtons();
 $('#showFacilityOrtho')?.addEventListener('click',()=>{
  orthophotoVisible=true;
  if(map?.getLayer('cuzk-ortho-layer'))map.setLayoutProperty('cuzk-ortho-layer','visibility','visible');
  $('#imageryBtn')?.classList.add('selected');
  applyOrthophotoMode();
  $('#modal').close();
  map?.flyTo({center:f.coord,zoom:17,pitch:0,bearing:0,duration:900});
 });
}

async function initAccount(){
 const button=$('#accountBtn');if(!button)return;button.onclick=()=>showAccount();
 try{
  const response=await fetch('/api/config',{cache:'no-store'});if(!response.ok)throw new Error('Konfigurace účtů není dostupná.');
  const config=await response.json();if(!config.supabaseUrl||!config.supabasePublishableKey)throw new Error('Účty zatím nejsou nakonfigurované.');
  const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2');
  supabaseClient=createClient(config.supabaseUrl,config.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const {data:{session}}=await supabaseClient.auth.getSession();if(session?.user)await setAccountUser(session.user);if(selected)loadClubFavoriteCount(selected.id);
  supabaseClient.auth.onAuthStateChange((event,session)=>{
   if(session?.user){accountUser=session.user;setTimeout(async()=>{await loadAccountNickname();await loadAccountFavorites();syncFavoriteButtons();if(selected)loadClubFavoriteCount(selected.id)},0)}else{accountUser=null;accountNickname='';accountAvatarPath='';accountAvatarUrl='';accountFavorites=[]}
   renderAccountButton();if(event==='PASSWORD_RECOVERY')showPasswordUpdate();
  });
  const params=new URLSearchParams(location.search);
  if(params.get('auth')==='confirmed'){history.replaceState({},'',location.pathname);showAccount('E-mail byl potvrzen. Nyní se můžeš přihlásit.')}
 }catch(error){button.title=error.message||'Přihlášení není nyní dostupné';button.disabled=true}
}
async function setAccountUser(user){accountUser=user;await loadAccountNickname();await loadAccountFavorites();syncFavoriteButtons();renderAccountButton()}
async function loadAccountNickname(){
 if(!supabaseClient||!accountUser)return;
 const {data,error}=await supabaseClient.from('profiles').select('nickname,avatar_path,points,is_supporter').eq('id',accountUser.id).maybeSingle();
 if(error)console.warn('Profil se nepodařilo načíst:',error.message);
 accountNickname=data?.nickname||'';accountAvatarPath=data?.avatar_path||'';accountPoints=Number(data?.points)||0;accountSupporter=!!data?.is_supporter;await loadAccountAvatar();renderAccountButton();
}
let accountFavorites=[];
const clubFavoriteCountCache=new Map();
async function loadClubFavoriteCount(id){
 const target=$('[data-club-favorite-count="'+CSS.escape(String(id))+'"]');if(!target)return;
 target.hidden=false;
 if(clubFavoriteCountCache.has(String(id))){target.textContent='♡ '+clubFavoriteCountCache.get(String(id));return}
 target.textContent='♡ …';
 if(!supabaseClient)return;
 const {data,error}=await supabaseClient.rpc('get_favorite_count',{p_entity_type:'club',p_entity_id:String(id)});
 if(error){console.warn('Počet oblíbených klubu se nepodařilo načíst:',error.message);target.textContent='♡ –';return}
 const count=Number(data)||0;clubFavoriteCountCache.set(String(id),count);target.textContent='♡ '+count;
}
async function loadAccountFavorites(){
 if(!supabaseClient||!accountUser){accountFavorites=[];return}
 const {data,error}=await supabaseClient.from('favorites').select('entity_type,entity_id,created_at').eq('user_id',accountUser.id).order('created_at',{ascending:false});
 if(error){console.warn('Oblíbené položky se nepodařilo načíst:',error.message);accountFavorites=[];return}
 accountFavorites=data||[];
}
function publicAvatarUrl(path){if(!supabaseClient||!path)return '';return supabaseClient.storage.from('profile-avatars').getPublicUrl(path).data?.publicUrl||''}
async function loadAccountAvatar(){accountAvatarUrl=publicAvatarUrl(accountAvatarPath)}
function accountAvatarFallback(){return esc((accountNickname.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]||'').join('')||'SA').toUpperCase())}
function profileLevelInfo(points,isSupporter=false){if(isSupporter)return {name:'Profesionál',className:'professional',color:'#d5a43b',next:null,progress:100};const p=Math.max(0,Number(points)||0);if(p>=300)return {name:'Ambasador sportu',className:'ambassador',color:'#b77a38',next:null,progress:100};if(p>=150)return {name:'Sportovní srdcař',className:'heart',color:'#9270c5',next:300,progress:Math.round((p-150)/150*100)};if(p>=50)return {name:'Aktivní sportovec',className:'active',color:'#4c8db8',next:150,progress:Math.round((p-50)/100*100)};return {name:'Nadšený sportovec',className:'enthusiast',color:'#d9ded5',next:50,progress:Math.round(p/50*100)}}
function profileLevelBadgeHtml(points,isSupporter=false){const level=profileLevelInfo(points,isSupporter);return '<span class="profile-level-badge level-'+level.className+'">'+esc(level.name)+'</span>'}
function renderAccountAvatar(){const el=$('#accountAvatarPreview');if(!el)return;el.innerHTML=accountAvatarUrl?'<img src="'+esc(accountAvatarUrl)+'" alt="Profilová fotografie">':'<span>'+accountAvatarFallback()+'</span>'}
function renderAccountButton(){const b=$('#accountBtn');if(!b)return;b.textContent=accountUser?(accountNickname||'Můj účet'):'Přihlásit se';b.title=accountUser?'Přihlášený účet':'Přihlášení a registrace';b.classList.remove('level-enthusiast','level-active','level-heart','level-ambassador','level-professional');if(accountUser)b.classList.add('level-'+profileLevelInfo(accountPoints,accountSupporter).className)}
function accountNotice(message,type='info'){const el=$('#accountMessage');if(!el)return;el.textContent=message;el.className='account-message '+type;el.hidden=!message}
function favoriteEntity(type,id){
 if(type==='club')return lookup(id);
 if(type==='facility')return sportFacilities.find(item=>String(item.id)===String(id));
 return null;
}
function favoriteTitle(type,id){
 const item=favoriteEntity(type,id);
 return item?(item.name||item.title||'Sportovní místo'):(type==='place'?'Místo': 'Položka již není v mapových datech');
}
function favoriteButtonHtml(type,id){
 const active=accountFavorites.some(item=>item.entity_type===type&&String(item.entity_id)===String(id));
 return '<button type="button" class="secondary favorite-toggle '+(active?'is-favorite':'')+'" data-favorite-type="'+esc(type)+'" data-favorite-id="'+esc(id)+'" aria-pressed="'+(active?'true':'false')+'">'+(active?'♥ V oblíbených':'♡ Přidat do oblíbených')+'</button>';
}
function commentButtonHtml(type,id){return '<button type="button" class="secondary comment-open" data-comment-type="'+esc(type)+'" data-comment-id="'+esc(id)+'">Komentáře</button>'}
function placeFeedbackButtonHtml(type,id,name){return '<button type="button" class="place-feedback-button" data-place-feedback data-feedback-type="'+esc(type)+'" data-feedback-id="'+esc(id)+'" data-feedback-name="'+esc(name||'')+'" title="Doplnit nebo opravit údaje"><span aria-hidden="true">✎</span><span>Doplnit nebo opravit údaje</span></button>'}
function wirePlaceFeedbackButtons(){
 $$('[data-place-feedback]').forEach(button=>button.onclick=()=>{
  const entityType=button.dataset.feedbackType==='facility'?'facility':'club';
  const type=entityType==='facility'?'sportoviště':'klub';
  const name=button.dataset.feedbackName||'Neznámé místo',id=button.dataset.feedbackId||'';
  modal('Doplnit nebo opravit údaje',
   '<p class="place-feedback-intro">Našli jste chybu, chybějící informaci nebo chcete nahlásit problém? Napište nám. Podnět se uloží do systému Sportovního atlasu k vyřízení.</p>'+
   '<form id="placeFeedbackForm" class="place-feedback-form">'+
   '<label for="placeFeedbackCategory">Čeho se podnět týká?</label><select id="placeFeedbackCategory" required><option value="Doplnění informací">Doplnění informací</option><option value="Oprava nesprávných údajů">Oprava nesprávných údajů</option><option value="Nesprávná poloha">Nesprávná poloha</option><option value="Neexistující nebo uzavřené místo">Místo neexistuje nebo je uzavřené</option><option value="Jiné hlášení">Jiné hlášení</option></select>'+
   '<label for="placeFeedbackMessage">Popis podnětu</label><textarea id="placeFeedbackMessage" rows="4" required maxlength="3000" placeholder="Co bychom měli doplnit, opravit nebo prověřit?"></textarea>'+
   '<label for="placeFeedbackEmail">Kontaktní e-mail (nepovinné)</label><input id="placeFeedbackEmail" type="email" maxlength="254" placeholder="vas@email.cz">'+
   '<label class="place-feedback-honeypot" aria-hidden="true">Webová stránka<input id="placeFeedbackWebsite" type="text" tabindex="-1" autocomplete="off"></label>'+
   '<div class="place-feedback-actions"><button type="button" class="secondary" id="placeFeedbackCancel">Zrušit</button><button type="submit" class="primary" id="placeFeedbackSubmit">Odeslat</button></div>'+
   '<p class="place-feedback-note" aria-live="polite"></p></form>');
  $('#placeFeedbackCancel').onclick=()=>$('#modal').close();
  $('#placeFeedbackForm').onsubmit=async event=>{
   event.preventDefault();
   const submit=$('#placeFeedbackSubmit');
   const category=$('#placeFeedbackCategory').value,message=$('#placeFeedbackMessage').value.trim(),email=$('#placeFeedbackEmail').value.trim();
   if(!message){$('#placeFeedbackMessage').focus();return}
   submit.disabled=true;submit.textContent='Odesílám…';
   try{
    for(let attempt=0;attempt<20&&!supabaseClient;attempt++)await new Promise(resolve=>setTimeout(resolve,150));
    if(!supabaseClient)throw new Error('Odesílání není nyní dostupné. Zkuste to prosím později.');
    const {data,error}=await supabaseClient.functions.invoke('submit-place-feedback',{body:{
     entityType,entityId:id,entityName:name,category,message,contactEmail:email,website:$('#placeFeedbackWebsite').value
    }});
    if(error)throw error;
    if(data?.error)throw new Error(data.error);
    modal('Podnět byl odeslán','<div class="place-feedback-success"><strong>Děkujeme za pomoc!</strong><p>Váš podnět k '+esc(name)+' jsme úspěšně přijali a budeme se mu věnovat. Děkujeme, že pomáháte atlas udržovat aktuální.</p></div>');
   }catch(error){
    const errorMessage=error?.message||'Podnět se nepodařilo odeslat. Zkuste to prosím znovu.';
    const note=$('.place-feedback-note');if(note)note.textContent=errorMessage;
    submit.disabled=false;submit.textContent='Odeslat';
   }
  };
 });
}
const commentProfanityWords=['kurv','pica','pice','pico','picus','kokot','mrdat','mrdi','zmrde','zkurv','debil','idiot','retard','chuj','hovno','srack','curak','curaku','curaci','sukat','jeb','kripl','fuck','shit','bitch','asshole','motherfucker'];
function normalizeCommentText(value){return String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
function hasCommentProfanity(value){const words=' '+normalizeCommentText(value)+' ';return commentProfanityWords.some(word=>new RegExp('(^| )'+word+'[a-z]*( |$)').test(words))}
function commentAvatarHtml(path,nickname){
 const url=publicAvatarUrl(path);
 const initials=esc((String(nickname||'Sportovec').trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]||'').join('')||'S').toUpperCase());
 return url?'<img src="'+esc(url)+'" alt="" loading="lazy">':'<span>'+initials+'</span>';
}
async function openComments(type,id){
 const entity=favoriteEntity(type,id),title=entity?.name||'Sportovní místo';
 modal('Komentáře · '+title,'<div class="comments-loading">Načítám komentáře…</div>');
 for(let attempt=0;attempt<20&&!supabaseClient;attempt++)await new Promise(resolve=>setTimeout(resolve,150));
 if(!supabaseClient){$('#modalBody').innerHTML='<p>Komentáře se nepodařilo načíst. Zkus to prosím znovu.</p>';return}
 const {data,error}=await supabaseClient.from('comments').select('id,user_id,author_nickname,author_avatar_path,content,created_at,parent_comment_id').eq('entity_type',type).eq('entity_id',String(id)).eq('is_visible',true).order('created_at',{ascending:true}).limit(200);
 if(error){$('#modalBody').innerHTML='<p>Komentáře se nepodařilo načíst: '+esc(error.message)+'</p>';return}
 const rows=data||[];
 const authorIds=[...new Set(rows.map(item=>item.user_id).filter(Boolean))];
 let authorLevels=new Map();
 if(authorIds.length){const {data:levels,error:levelsError}=await supabaseClient.rpc('get_comment_author_levels',{p_user_ids:authorIds});if(!levelsError)authorLevels=new Map((levels||[]).map(item=>[item.user_id,item]));}
 const topLevel=rows.filter(item=>!item.parent_comment_id),replies=rows.filter(item=>item.parent_comment_id);
 const repliesByParent=new Map();for(const reply of replies){const bucket=repliesByParent.get(reply.parent_comment_id)||[];bucket.push(reply);repliesByParent.set(reply.parent_comment_id,bucket)}
 const renderOne=(item,isReply=false)=>{
  const own=accountUser&&item.user_id===accountUser.id;
  const date=new Date(item.created_at),dateText=Number.isNaN(date.getTime())?'':date.toLocaleString('cs-CZ',{dateStyle:'short',timeStyle:'short'});
  const authorLevel=authorLevels.get(item.user_id),levelInfo=profileLevelInfo(authorLevel?.points,authorLevel?.is_supporter);
  return '<article class="comment-item '+(isReply?'comment-reply-item':'')+'" data-comment-row="'+esc(item.id)+'"><div class="comment-avatar level-ring level-'+levelInfo.className+'">'+commentAvatarHtml(item.author_avatar_path,item.author_nickname)+'</div><div class="comment-main"><div class="comment-meta"><b>'+esc(item.author_nickname||'Sportovec')+'</b> '+profileLevelBadgeHtml(authorLevel?.points,authorLevel?.is_supporter)+'<time>'+esc(dateText)+'</time></div><p class="comment-content">'+esc(item.content)+'</p>'+(own?'<div class="comment-own-actions"><button type="button" data-comment-edit="'+esc(item.id)+'">Upravit</button><button type="button" data-comment-delete="'+esc(item.id)+'">Smazat</button></div>':'')+'</div></article>';
 };
 const commentsHtml=topLevel.length?topLevel.map(item=>{
  const itemReplies=repliesByParent.get(item.id)||[];
  return '<section class="comment-thread">'+renderOne(item)+
   (itemReplies.length?'<div class="comment-replies">'+itemReplies.map(reply=>renderOne(reply,true)).join('')+'</div>':'')+
   (accountUser?'<button type="button" class="comment-reply-trigger" data-reply-to="'+esc(item.id)+'">Odpovědět</button><form class="comment-reply-form" data-reply-form="'+esc(item.id)+'" hidden><label>Odpověď na komentář</label><textarea maxlength="2000" rows="2" required placeholder="Napiš odpověď…"></textarea><div><button type="submit">Odeslat odpověď</button><button type="button" data-cancel-reply="'+esc(item.id)+'">Zrušit</button></div></form>':'')+'</section>';
 }).join(''):'<p class="comments-empty">Zatím tu nikdo nic nenapsal. Můžeš být první.</p>';
 const composer=accountUser?'<form id="commentForm" class="comment-form"><label for="commentContent">Přidat komentář</label><textarea id="commentContent" maxlength="2000" rows="3" required placeholder="Napiš něco k tomuto klubu nebo sportovišti…"></textarea><div class="comment-form-footer"><small id="commentDailyRemaining" aria-live="polite">Načítám denní limit…</small><button type="submit" class="comment-submit">Odeslat</button></div><p id="commentMessage" class="comment-message" hidden></p></form>':'<div class="comment-login-prompt"><span>Pro přidání komentáře se přihlas.</span><button type="button" id="commentLogin">Přihlásit se</button></div>';
 $('#modalBody').innerHTML='<div class="comments-list">'+commentsHtml+'</div>'+composer;
 const refreshCommentDailyRemaining=async()=>{
  const counter=$('#commentDailyRemaining');if(!counter||!accountUser)return;
  const {data,error}=await supabaseClient.rpc('get_comment_daily_remaining');
  if(!counter.isConnected)return;
  if(error||!Number.isFinite(Number(data))){counter.textContent='Denní limit se nepodařilo načíst';return}
  const remaining=Math.max(0,Math.min(50,Number(data)));
  counter.textContent='Zbývá '+remaining+' z 50 komentářů dnes';counter.dataset.remaining=String(remaining);
 };
 refreshCommentDailyRemaining();
 $('#commentLogin')?.addEventListener('click',()=>{$('#modal').close();showAccount('Pro přidání komentáře se přihlas.')});
 const submitComment=async(content,parentId=null)=>{
  if(hasCommentProfanity(content))return 'Komentář obsahuje nevhodné nebo vulgární výrazy. Uprav prosím jeho znění.';
  const payload={entity_type:type,entity_id:String(id),user_id:accountUser.id,content};
  if(parentId)payload.parent_comment_id=parentId;
  const {error:insertError}=await supabaseClient.from('comments').insert(payload);
  if(insertError)return insertError.message;
  await openComments(type,id);return null;
 };
 $('#commentForm')?.addEventListener('submit',async event=>{
  event.preventDefault();const content=$('#commentContent').value.trim();if(!content)return;
  const submit=$('.comment-submit');submit.disabled=true;
  const errorMessage=await submitComment(content);
  if(errorMessage){const msg=$('#commentMessage');msg.textContent=errorMessage.startsWith('Komentář obsahuje')?errorMessage:'Komentář se nepodařilo odeslat: '+errorMessage;msg.hidden=false;submit.disabled=false;await refreshCommentDailyRemaining()}
 });
 $$('[data-reply-to]').forEach(button=>button.onclick=()=>{
  const form=$('[data-reply-form="'+CSS.escape(button.dataset.replyTo)+'"]');if(form){form.hidden=false;form.querySelector('textarea')?.focus();button.hidden=true}
 });
 $$('[data-cancel-reply]').forEach(button=>button.onclick=()=>{
  const form=$('[data-reply-form="'+CSS.escape(button.dataset.cancelReply)+'"]');if(form){form.hidden=true;form.reset()}
  const trigger=$('[data-reply-to="'+CSS.escape(button.dataset.cancelReply)+'"]');if(trigger)trigger.hidden=false;
 });
 $$('[data-reply-form]').forEach(form=>form.onsubmit=async event=>{
  event.preventDefault();const content=form.querySelector('textarea').value.trim();if(!content)return;
  const submit=form.querySelector('button[type="submit"]');submit.disabled=true;
  const errorMessage=await submitComment(content,form.dataset.replyForm);
  if(errorMessage){const msg=$('#commentMessage')||form; if(msg.id==='commentMessage'){msg.textContent=errorMessage.startsWith('Komentář obsahuje')?errorMessage:'Odpověď se nepodařilo odeslat: '+errorMessage;msg.hidden=false}else form.insertAdjacentHTML('beforeend','<small class="comment-error">'+esc(errorMessage)+'</small>');submit.disabled=false;await refreshCommentDailyRemaining()}
 });
 $$('[data-comment-delete]').forEach(button=>button.addEventListener('click',async()=>{
  if(!accountUser)return;
  const row=button.closest('[data-comment-row]'),hasReplies=!row?.classList.contains('comment-reply-item')&&!!row?.parentElement?.querySelector('.comment-replies .comment-item');
  if(!confirm(hasReplies?'Smazáním tohoto komentáře odstraníš také jeho odpovědi. Pokračovat?':'Opravdu chceš smazat tento komentář?'))return;
  const {error:deleteError}=await supabaseClient.from('comments').delete().eq('id',button.dataset.commentDelete).eq('user_id',accountUser.id);
  if(deleteError){const msg=$('#commentMessage');if(msg){msg.textContent='Komentář se nepodařilo smazat: '+deleteError.message;msg.hidden=false}return}
  await openComments(type,id);
 }));
 $$('[data-comment-edit]').forEach(button=>button.addEventListener('click',()=>{
  const row=button.closest('[data-comment-row]'),content=row?.querySelector('.comment-content');if(!content)return;
  const oldText=content.textContent;
  content.outerHTML='<form class="comment-edit-form"><textarea maxlength="2000" rows="3" required>'+esc(oldText)+'</textarea><div><button type="submit">Uložit</button><button type="button" class="comment-edit-cancel">Zrušit</button></div></form>';
  const form=row.querySelector('.comment-edit-form');
  form.querySelector('.comment-edit-cancel').onclick=()=>openComments(type,id);
  form.onsubmit=async event=>{event.preventDefault();const next=form.querySelector('textarea').value.trim();if(!next)return;
   if(hasCommentProfanity(next)){form.insertAdjacentHTML('beforeend','<small class="comment-error">Komentář obsahuje nevhodné nebo vulgární výrazy. Uprav prosím jeho znění.</small>');return}
   const {error:updateError}=await supabaseClient.from('comments').update({content:next}).eq('id',button.dataset.commentEdit).eq('user_id',accountUser.id);
   if(updateError){form.insertAdjacentHTML('beforeend','<small class="comment-error">'+esc(updateError.message)+'</small>');return}
   await openComments(type,id);
  };
 }));
}
function wireCommentButtons(){document.querySelectorAll('[data-comment-type][data-comment-id]').forEach(button=>button.onclick=()=>openComments(button.dataset.commentType,button.dataset.commentId))}
function syncFavoriteButtons(){
 $$('[data-favorite-type][data-favorite-id]').forEach(button=>{
  const active=accountFavorites.some(item=>item.entity_type===button.dataset.favoriteType&&String(item.entity_id)===String(button.dataset.favoriteId));
  button.classList.toggle('is-favorite',active);button.setAttribute('aria-pressed',String(active));button.textContent=active?'♥ V oblíbených':'♡ Přidat do oblíbených';
 });
}
async function toggleFavorite(type,id){
 if(!accountUser){showAccount('Pro ukládání oblíbených položek se nejprve přihlas.');return}
 const existing=accountFavorites.some(item=>item.entity_type===type&&String(item.entity_id)===String(id));
 const result=existing
  ?await supabaseClient.from('favorites').delete().eq('user_id',accountUser.id).eq('entity_type',type).eq('entity_id',String(id))
  :await supabaseClient.from('favorites').insert({user_id:accountUser.id,entity_type:type,entity_id:String(id)});
 if(result.error){showAccount('Oblíbenou položku se nepodařilo uložit: '+result.error.message);return}
 if(existing)accountFavorites=accountFavorites.filter(item=>!(item.entity_type===type&&String(item.entity_id)===String(id)));
 else accountFavorites.unshift({entity_type:type,entity_id:String(id),created_at:new Date().toISOString()});
 if(type==='club'&&clubFavoriteCountCache.has(String(id))){const count=Math.max(0,Number(clubFavoriteCountCache.get(String(id)))+(existing?-1:1));clubFavoriteCountCache.set(String(id),count);const countEl=$('[data-club-favorite-count="'+CSS.escape(String(id))+'"]');if(countEl){countEl.textContent='♡ '+count;countEl.hidden=false}}
 syncFavoriteButtons();
 if($('#accountFavoritesList'))renderAccountFavorites();
}
function wireFavoriteButtons(){
 $$('[data-favorite-type][data-favorite-id]').forEach(button=>{
  button.onclick=()=>toggleFavorite(button.dataset.favoriteType,button.dataset.favoriteId);
 });
}
function favoriteSportSummary(){
 const groups=new Map();
 for(const item of accountFavorites){
  let sports=[],kind=item.entity_type==='club'?'club':item.entity_type==='facility'?'facility':'place',facility=favoriteEntity(item.entity_type,item.entity_id);
  if(kind==='club'&&facility)sports=sportsForClub(facility);
  if(kind==='facility'&&facility)sports=facility.sports||[facility.sport];
  if(!sports.length)sports=['other'];
  for(const sport of new Set(sports.filter(Boolean))){
   const key=kind+'|'+sport,entry=groups.get(key)||{kind,sport,count:0,example:facility};
   entry.count++;groups.set(key,entry);
  }
 }
 const sportGenitive={football:'fotbalových',tennis:'tenisových',biathlon:'biatlonových',hockey:'hokejových',basketball:'basketbalových',volleyball:'volejbalových',athletics:'atletických',swimming:'plaveckých',running:'běžeckých',cycling:'cyklistických'};
 const chips=[...groups.values()].sort((a,b)=>b.count-a.count).map(entry=>{
  const label=sportConfig(entry.sport)?.label?.toLowerCase()||'ostatních';
  const adjective=sportGenitive[entry.sport]||label;
  const isCourt=entry.kind==='facility'&&/kurt|court/i.test([entry.example?.name,entry.example?.type,entry.example?.sportLabel].filter(Boolean).join(' '));
  const noun=entry.kind==='club'?'klubů':isCourt?'kurtů':entry.kind==='facility'?'sportovišť':'míst';
  return '<span class="favorite-stat">'+entry.count+' '+esc(adjective)+' '+noun+'</span>';
 });
 return '<div class="favorite-summary-total"><b>'+accountFavorites.length+'</b><span>uložených položek</span></div>'+
  (chips.length?'<div class="favorite-summary-chips">'+chips.join('')+'</div>':'<p class="account-muted">Po přidání oblíbených se tu zobrazí jejich přehled podle sportů.</p>');
}
function renderAccountFavorites(){
 const list=$('#accountFavoritesList'),summary=$('#accountFavoriteSummary');if(summary)summary.innerHTML=favoriteSportSummary();if(!list)return;
 if(!accountFavorites.length){list.innerHTML='<p class="account-muted">Zatím nemáš uložená žádná oblíbená místa. Otevři detail klubu nebo sportoviště a přidej si ho pomocí srdíčka.</p>';return}
 list.innerHTML=accountFavorites.map(item=>{
  const name=esc(favoriteTitle(item.entity_type,item.entity_id));
  const typeLabel=item.entity_type==='club'?'Klub':item.entity_type==='facility'?'Sportoviště':'Místo';
  return '<div class="favorite-row"><button type="button" class="favorite-open" data-open-favorite-type="'+esc(item.entity_type)+'" data-open-favorite-id="'+esc(item.entity_id)+'"><b>'+name+'</b><small>'+typeLabel+'</small></button><button type="button" class="favorite-remove" data-remove-favorite-type="'+esc(item.entity_type)+'" data-remove-favorite-id="'+esc(item.entity_id)+'" aria-label="Odebrat z oblíbených">×</button></div>';
 }).join('');
 $$('[data-open-favorite-type]').forEach(button=>button.onclick=()=>{
  const type=button.dataset.openFavoriteType,id=button.dataset.openFavoriteId;
  if(type==='club'&&lookup(id)){
   const dialog=$('#modal');
   if(dialog.open){dialog.addEventListener('close',()=>select(id,true),{once:true});dialog.close()}
   else select(id,true);
  }else if(type==='facility'){
   const facility=sportFacilities.find(item=>String(item.id)===String(id));
   if(!facility){accountNotice('Tato položka už není dostupná v aktuálních mapových datech.','info');return}
   setSportFilter('all');showSportFacility(id);
   if(Array.isArray(facility.coord)&&facility.coord.length===2&&facility.coord.every(Number.isFinite)){
    try{if(map?.getTerrain())map.setTerrain(null)}catch{}
    map?.flyTo({center:facility.coord,zoom:16.7,pitch:innerWidth<700?0:60,bearing:innerWidth<700?0:-25,padding:{left:innerWidth<700?0:310,right:0,top:0,bottom:0},duration:1600,essential:true});
   }else accountNotice('U tohoto sportoviště zatím nemáme přesné souřadnice pro přesun kamery.','info');
  }else accountNotice('Tato položka už není dostupná v aktuálních mapových datech.','info');
 });
 $$('[data-remove-favorite-type]').forEach(button=>button.onclick=()=>toggleFavorite(button.dataset.removeFavoriteType,button.dataset.removeFavoriteId));
}
async function renderAccountComments(){
 const list=$('#accountCommentsList'),notificationsEl=$('#accountCommentNotifications'),tab=$('[data-account-tab="comments"]');
 if(!list||!accountUser)return;
 list.innerHTML='<p class="account-muted">Načítám tvoje komentáře…</p>';
 if(notificationsEl)notificationsEl.innerHTML='<p class="account-muted">Načítám upozornění…</p>';
 const [mineResult,notificationResult]=await Promise.all([
  supabaseClient.from('comments').select('id,entity_type,entity_id,user_id,author_nickname,content,created_at,parent_comment_id,is_visible').eq('user_id',accountUser.id).order('created_at',{ascending:false}).limit(150),
  supabaseClient.from('comment_notifications').select('id,comment_id,reply_id,actor_id,created_at,read_at').eq('recipient_id',accountUser.id).order('created_at',{ascending:false}).limit(50)
 ]);
 if(!list.isConnected)return;
 if(mineResult.error){list.innerHTML='<p class="account-message error">Tvoje komentáře se nepodařilo načíst: '+esc(mineResult.error.message)+'</p>';return}
 if(notificationResult.error){if(notificationsEl)notificationsEl.innerHTML='<p class="account-message error">Upozornění se nepodařilo načíst: '+esc(notificationResult.error.message)+'</p>'}
 const mine=mineResult.data||[],notifications=notificationResult.data||[];
 const ownTopIds=mine.filter(item=>!item.parent_comment_id).map(item=>item.id);
 const parentIds=[...new Set(mine.filter(item=>item.parent_comment_id).map(item=>item.parent_comment_id))];
 const [repliesResult,parentsResult,notificationRepliesResult,notificationParentsResult]=await Promise.all([
  ownTopIds.length?supabaseClient.from('comments').select('id,parent_comment_id,user_id,author_nickname,author_avatar_path,content,created_at').in('parent_comment_id',ownTopIds).eq('is_visible',true).order('created_at',{ascending:true}):Promise.resolve({data:[],error:null}),
  parentIds.length?supabaseClient.from('comments').select('id,entity_type,entity_id,content').in('id',parentIds):Promise.resolve({data:[],error:null}),
  notifications.length?supabaseClient.from('comments').select('id,entity_type,entity_id,author_nickname,content').in('id',notifications.map(item=>item.reply_id)).eq('is_visible',true):Promise.resolve({data:[],error:null}),
  notifications.length?supabaseClient.from('comments').select('id,entity_type,entity_id,content').in('id',notifications.map(item=>item.comment_id)):Promise.resolve({data:[],error:null})
 ]);
 const repliesByParent=new Map();for(const reply of repliesResult.data||[]){const bucket=repliesByParent.get(reply.parent_comment_id)||[];bucket.push(reply);repliesByParent.set(reply.parent_comment_id,bucket)}
 const parentById=new Map((parentsResult.data||[]).map(item=>[item.id,item]));
 const replyById=new Map((notificationRepliesResult.data||[]).map(item=>[item.id,item]));
 const notificationParentById=new Map((notificationParentsResult.data||[]).map(item=>[item.id,item]));
 const unread=notifications.filter(item=>!item.read_at).length;
 if(tab)tab.innerHTML='Moje komentáře'+(unread?'<span class="account-tab-count">'+unread+'</span>':'');
 if(notificationsEl){
  notificationsEl.innerHTML=notifications.length?'<h3>Upozornění na odpovědi</h3>'+notifications.map(note=>{
   const reply=replyById.get(note.reply_id),parent=notificationParentById.get(note.comment_id);
   const place=reply?favoriteTitle(reply.entity_type,reply.entity_id):'Sportovní místo';
   return '<article class="account-notification '+(!note.read_at?'unread':'')+'"><div><b>'+(!note.read_at?'Nová odpověď':'Odpověď')+'</b><p><strong>'+esc(reply?.author_nickname||'Sportovec')+'</strong> reagoval/a na tvůj komentář u <strong>'+esc(place)+'</strong>.</p><small>'+esc((reply?.content||'').slice(0,180))+'</small>'+(parent?.content?'<small class="account-notification-context">Tvůj komentář: '+esc(parent.content.slice(0,120))+'</small>':'')+'</div><button type="button" data-open-notification="'+esc(note.id)+'" data-notification-type="'+esc(reply?.entity_type||parent?.entity_type||'club')+'" data-notification-entity="'+esc(reply?.entity_id||parent?.entity_id||'')+'">Zobrazit</button></article>';
  }).join(''):'<p class="account-muted">Zatím nikdo neodpověděl na tvoje komentáře.</p>';
 }
 $$('[data-open-notification]').forEach(button=>button.onclick=async()=>{
  const note=notifications.find(item=>item.id===button.dataset.openNotification);
  if(note&&!note.read_at)await supabaseClient.from('comment_notifications').update({read_at:new Date().toISOString()}).eq('id',note.id).eq('recipient_id',accountUser.id);
  openComments(button.dataset.notificationType,button.dataset.notificationEntity);
  renderAccountComments();
 });
 list.innerHTML=mine.length?mine.map(item=>{
  const parent=item.parent_comment_id?parentById.get(item.parent_comment_id):null;
  const place=esc(favoriteTitle(item.entity_type,item.entity_id));
  const date=new Date(item.created_at),dateText=Number.isNaN(date.getTime())?'':date.toLocaleString('cs-CZ',{dateStyle:'short',timeStyle:'short'});
  const replies=!item.parent_comment_id?(repliesByParent.get(item.id)||[]):[];
  return '<article class="account-comment-row"><div class="account-comment-top"><b>'+place+'</b><time>'+esc(dateText)+'</time></div><p>'+esc(item.content)+'</p>'+(item.parent_comment_id?'<small class="account-muted">Tvoje odpověď na: '+esc(parent?.content||'původní komentář')+'</small>':'')+
   (replies.length?'<div class="account-comment-replies"><b>Odpovědi ('+replies.length+')</b>'+replies.map(reply=>'<div class="account-comment-reply"><strong>'+esc(reply.author_nickname||'Sportovec')+'</strong><p>'+esc(reply.content)+'</p><small>'+esc(new Date(reply.created_at).toLocaleString('cs-CZ',{dateStyle:'short',timeStyle:'short'}))+'</small></div>').join('')+'</div>':'')+
   '<button type="button" class="account-comment-open" data-open-own-comment="'+esc(item.id)+'" data-own-comment-type="'+esc(item.entity_type)+'" data-own-comment-entity="'+esc(item.entity_id)+'">Otevřít diskuzi</button></article>';
 }).join(''):'<p class="account-muted">Zatím jsi nikde žádný komentář nenapsal.</p>';
 $$('[data-open-own-comment]').forEach(button=>button.onclick=()=>openComments(button.dataset.ownCommentType,button.dataset.ownCommentEntity));
}

function accountProgressHtml(){
 const points=Math.max(0,Number(accountPoints)||0),level=profileLevelInfo(points,accountSupporter);
 const next=profileLevelInfo(points,false).next,remaining=next===null?0:Math.max(0,next-points);
 const tiers=[
  {name:'Nadšený sportovec',range:'0–49 bodů',min:0,max:50,className:'enthusiast'},
  {name:'Aktivní sportovec',range:'50–149 bodů',min:50,max:150,className:'active'},
  {name:'Sportovní srdcař',range:'150–299 bodů',min:150,max:300,className:'heart'},
  {name:'Ambasador sportu',range:'300 a více bodů',min:300,max:null,className:'ambassador'}
 ];
 const current=tiers.findIndex(item=>points>=item.min&&(item.max===null||points<item.max));
 const progress=next===null?100:Math.max(0,Math.min(100,Math.round((points-(current<0?0:tiers[current].min))/(next-(current<0?0:tiers[current].min))*100)));
 return '<section class="account-progress-overview" '+(accountSupporter?'hidden':'')+'><div class="account-progress-top"><div><small>TVÁ AKTUÁLNÍ ÚROVEŇ</small><h3>'+esc(level.name)+'</h3></div><span class="profile-level-badge level-'+level.className+'">'+esc(level.name)+'</span></div><div class="account-progress-points"><b>'+points+'</b><span>bodů</span></div>'+
  (accountSupporter?'':next!==null?'<div class="account-progress-track"><span style="width:'+progress+'%"></span></div><p class="account-progress-next">Do další úrovně ti chybí <b>'+remaining+' bodů</b> · '+esc(tiers[current+1]?.name||'další úroveň')+'</p>':'<p class="account-progress-next">Dosáhl/a jsi nejvyšší bodové úrovně.</p>')+
  '</section><section class="account-section account-points-how"><h3>Jak získáváš body</h3><div class="account-point-rule"><span class="account-point-value">+20</span><div><b>Přidání komentáře nebo odpovědi</b><small>Za každý nový komentář i každou odpověď u klubu či sportoviště.</small></div></div><div class="account-point-rule"><span class="account-point-value">+5</span><div><b>Přidání do oblíbených</b><small>Za uložení klubu nebo sportoviště do oblíbených míst.</small></div></div><p class="account-muted">Za smazání komentáře nebo odpovědi se odečte stejných 20 bodů, které byly přiděleny za jejich přidání. Za odebrání oblíbené položky se odečte 5 bodů. Body se přidělují automaticky.</p></section>'+
  '<section class="account-section"><h3>Přehled úrovní</h3><div class="account-tier-list">'+tiers.map((item,index)=>'<div class="account-tier-row '+(!accountSupporter&&index===current?'is-current':'')+'"><span class="account-tier-dot level-'+item.className+'"></span><div><b>'+esc(item.name)+'</b><small>'+esc(item.range)+'</small></div>'+(!accountSupporter&&index===current?'<span class="account-tier-current">Tvoje úroveň</span>':!accountSupporter&&index<current?'<span class="account-tier-done">Splněno</span>':'')+'</div>').join('')+(accountSupporter?'<div class="account-tier-row is-current"><span class="account-tier-dot level-professional"></span><div><b>Profesionál</b><small>Zvláštní status za finanční podporu</small></div><span class="account-tier-current">Tvoje úroveň</span></div>':'')+'</div></section>'+
  '<section class="account-section account-professional-note"><h3>Zvláštní status: Profesionál</h3><p>'+(accountSupporter?'Děkujeme za finanční podporu Sportovního atlasu. Máš aktivní status Profesionál.':'Tento status není bodová úroveň. Získává se jako poděkování za skutečně přijatou finanční podporu Sportovního atlasu.')+'</p><p class="account-muted">Samotné otevření platebního odkazu ani kliknutí na něj body nebo status nepřiděluje.</p></section>';
}
async function showAccount(message='',activeSection='manage'){
 if(accountUser)await loadAccountNickname();
 if(!supabaseClient){modal('Uživatelský účet','<p>Účty se právě načítají. Zkus to prosím za chvíli.</p>');return}
 const signedIn=!!accountUser;
 modal(signedIn?'Můj účet':'Uživatelský účet',signedIn?
  '<nav class="account-section-nav" aria-label="Sekce účtu"><button type="button" data-account-tab="manage">Správa účtu</button><button type="button" data-account-tab="progress">Body a úrovně</button><button type="button" data-account-tab="favorites">Oblíbená místa</button><button type="button" data-account-tab="comments">Moje komentáře</button></nav>'+
  '<div class="account-panels">'+
  '<section class="account-panel" data-account-panel="manage"><section class="account-section account-profile-section"><h3>Profil</h3><div class="account-profile-head"><div class="account-avatar level-ring level-'+profileLevelInfo(accountPoints,accountSupporter).className+'" id="accountAvatarPreview">'+(accountAvatarUrl?'<img src="'+esc(accountAvatarUrl)+'" alt="Profilová fotografie">':'<span>'+accountAvatarFallback()+'</span>')+'</div><div class="account-profile-identity"><b>'+esc(accountNickname||'Sportovec')+'</b><span>'+esc(accountUser.email||'')+'</span>'+profileLevelBadgeHtml(accountPoints,accountSupporter)+'<small class="account-points">'+accountPoints+' bodů'+(profileLevelInfo(accountPoints,accountSupporter).next!==null?' · dalších '+Math.max(0,profileLevelInfo(accountPoints,accountSupporter).next-accountPoints)+' k další úrovni':'')+'</small></div></div><div class="avatar-actions"><label class="avatar-upload-button" for="accountAvatarFile">Změnit fotografii</label><input id="accountAvatarFile" type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden><button type="button" class="avatar-remove-button" id="accountAvatarRemove" '+(accountAvatarPath?'':'hidden')+'>Odebrat</button></div><p class="account-hint">JPG, PNG, WebP nebo AVIF · maximálně 3 MB. Fotografie je veřejná a zobrazí se u tvých komentářů.</p></section>'+
  '<section class="account-section"><h3>Osobní údaje</h3><form id="accountNicknameForm" class="account-form"><label>Přezdívka<input id="accountNicknameEdit" minlength="3" maxlength="24" required value="'+esc(accountNickname)+'" autocomplete="nickname"></label><button class="primary" type="submit">Uložit přezdívku</button></form><form id="accountPasswordForm" class="account-form account-subform"><label>Nové heslo<input id="accountPasswordEdit" type="password" minlength="8" required autocomplete="new-password" placeholder="Alespoň 8 znaků"></label><button class="secondary" type="submit">Změnit heslo</button></form></section>'+
  '<section class="account-section"><h3>Relace</h3><button class="primary" id="accountSignOut">Odhlásit se</button></section>'+
  '<section class="account-section account-danger-zone"><h3>Zrušení účtu</h3><p class="account-hint">Trvale smaže tvůj účet, profil, oblíbená místa, komentáře, odpovědi i profilovou fotografii. Tuto akci nelze vrátit.</p><button type="button" class="account-delete-button" id="accountDelete">Trvale zrušit účet</button></section></section>'+
  '<section class="account-panel" data-account-panel="progress" hidden><h3>Body a úrovně</h3>'+accountProgressHtml()+'</section><section class="account-panel" data-account-panel="favorites" hidden><h3>Moje oblíbená místa</h3><div id="accountFavoriteSummary" class="favorite-summary"><p class="account-muted">Načítám přehled…</p></div><div id="accountFavoritesList"><p class="account-muted">Načítám…</p></div></section>'+
  '<section class="account-panel" data-account-panel="comments" hidden><h3>Moje komentáře</h3><div id="accountCommentNotifications"></div><div id="accountCommentsList"><p class="account-muted">Načítám…</p></div></section></div><p id="accountMessage" class="account-message" hidden></p>':
  '<div class="account-tabs"><button type="button" class="selected" id="accountLoginTab">Přihlášení</button><button type="button" id="accountSignupTab">Registrace</button></div>'+
  '<form id="accountForm" class="account-form"><label id="nicknameField" hidden>Přezdívka<input id="accountNickname" name="nickname" minlength="3" maxlength="24" autocomplete="nickname" placeholder="Např. Sportovec24"></label><label>E-mail<input id="accountEmail" name="email" type="email" required autocomplete="email" placeholder="vas@email.cz"></label><label>Heslo<input id="accountPassword" name="password" type="password" required minlength="8" autocomplete="current-password" placeholder="Alespoň 8 znaků"></label><button class="primary" id="accountSubmit" type="submit">Přihlásit se</button></form>'+
  '<button class="account-text-button" id="accountForgot" type="button">Zapomenuté heslo?</button><p class="account-muted">Profil je soukromý. U veřejných komentářů se zobrazuje přezdívka a profilová fotografie.</p><p id="accountMessage" class="account-message" '+(message?'':'hidden')+'>'+esc(message)+'</p>');
 if(signedIn){
  loadAccountFavorites().then(()=>{syncFavoriteButtons();renderAccountFavorites()});
  renderAccountComments();
  const setAccountSection=name=>{ $$('[data-account-tab]').forEach(tab=>{const active=tab.dataset.accountTab===name;tab.classList.toggle('selected',active);tab.setAttribute('aria-current',active?'page':'false')}); $$('[data-account-panel]').forEach(panel=>panel.hidden=panel.dataset.accountPanel!==name); if(name==='comments')renderAccountComments() };
  $$('[data-account-tab]').forEach(tab=>tab.onclick=()=>setAccountSection(tab.dataset.accountTab));
  setAccountSection(activeSection);
  $('#accountSignOut').onclick=async()=>{const {error}=await supabaseClient.auth.signOut();if(error)accountNotice(error.message,'error');else $('#modal').close()};
  $('#accountDelete').onclick=async()=>{
   if(!confirm('Opravdu chceš trvale zrušit svůj účet? Smažou se také tvoje oblíbená místa, komentáře, odpovědi a profilová fotografie. Tuto akci nelze vrátit.'))return;
   const button=$('#accountDelete');button.disabled=true;button.textContent='Mažu účet…';
   if(accountAvatarPath){
    const {error:avatarError}=await supabaseClient.storage.from('profile-avatars').remove([accountAvatarPath]);
    if(avatarError){button.disabled=false;button.textContent='Trvale zrušit účet';accountNotice('Profilovou fotografii se nepodařilo bezpečně odstranit, účet proto nebyl smazán: '+avatarError.message,'error');return}
   }
   const {error}=await supabaseClient.rpc('delete_own_account');
   if(error){button.disabled=false;button.textContent='Trvale zrušit účet';accountNotice('Účet se nepodařilo smazat: '+error.message,'error');return}
   await supabaseClient.auth.signOut({scope:'local'}).catch(()=>{});
   accountUser=null;accountNickname='';accountAvatarPath='';accountAvatarUrl='';accountFavorites=[];
   renderAccountButton();$('#modal').close();
  };
  $('#accountNicknameForm').onsubmit=async event=>{
   event.preventDefault();const nickname=$('#accountNicknameEdit').value.trim();
   if(!/^[\p{L}\p{N}_ .-]{3,24}$/u.test(nickname)){accountNotice('Přezdívka musí mít 3–24 znaků a může obsahovat písmena, čísla, mezery, tečku, pomlčku nebo podtržítko.','error');return}
   const {error}=await supabaseClient.from('profiles').update({nickname}).eq('id',accountUser.id);
   if(error){accountNotice(error.code==='23505'?'Tuto přezdívku už používá někdo jiný.':error.message,'error');return}
   accountNickname=nickname;renderAccountButton();accountNotice('Přezdívka byla uložena.','success');
  };
  $('#accountPasswordForm').onsubmit=async event=>{
   event.preventDefault();const password=$('#accountPasswordEdit').value;
   const {error}=await supabaseClient.auth.updateUser({password});
   if(error)accountNotice(error.message,'error');else{$('#accountPasswordEdit').value='';accountNotice('Heslo bylo změněno.','success')}
  };
  $('#accountAvatarFile').onchange=async()=>{const file=$('#accountAvatarFile').files?.[0];if(!file)return;const allowed=['image/jpeg','image/png','image/webp','image/avif'];if(!allowed.includes(file.type)){accountNotice('Použij JPG, PNG, WebP nebo AVIF.','error');return}if(file.size>3145728){accountNotice('Fotografie může mít maximálně 3 MB.','error');return}const path=accountUser.id+'/avatar';const {error:uploadError}=await supabaseClient.storage.from('profile-avatars').upload(path,file,{upsert:true,contentType:file.type,cacheControl:'3600'});if(uploadError){accountNotice('Fotografii se nepodařilo nahrát: '+uploadError.message,'error');return}const {error:profileError}=await supabaseClient.from('profiles').update({avatar_path:path}).eq('id',accountUser.id);if(profileError){accountNotice('Fotografie se nahrála, ale profil ji neuložil: '+profileError.message,'error');return}accountAvatarPath=path;await loadAccountAvatar();renderAccountAvatar();$('#accountAvatarRemove').hidden=false;$('#accountAvatarFile').value='';accountNotice('Profilová fotografie byla uložena.','success')};
  $('#accountAvatarRemove').onclick=async()=>{if(!accountAvatarPath)return;const path=accountAvatarPath;const {error:profileError}=await supabaseClient.from('profiles').update({avatar_path:null}).eq('id',accountUser.id);if(profileError){accountNotice('Fotografii se nepodařilo odebrat: '+profileError.message,'error');return}accountAvatarPath='';accountAvatarUrl='';renderAccountAvatar();$('#accountAvatarRemove').hidden=true;accountNotice('Profilová fotografie byla odebrána. U starších komentářů může zůstat zachována.','success')};
  renderAccountAvatar();
  if(message)accountNotice(message,'success');
  return;
 }
 let mode='login';const form=$('#accountForm'),nicknameField=$('#nicknameField'),submit=$('#accountSubmit'),password=$('#accountPassword');
 function setMode(next){mode=next;nicknameField.hidden=mode!=='signup';$('#accountLoginTab').classList.toggle('selected',mode==='login');$('#accountSignupTab').classList.toggle('selected',mode==='signup');submit.textContent=mode==='login'?'Přihlásit se':'Vytvořit účet';password.autocomplete=mode==='login'?'current-password':'new-password'}
 $('#accountLoginTab').onclick=()=>setMode('login');$('#accountSignupTab').onclick=()=>setMode('signup');
 $('#accountForgot').onclick=async()=>{const email=$('#accountEmail').value.trim();if(!email){accountNotice('Nejprve vyplň e-mailovou adresu.','error');return}
  const {error}=await supabaseClient.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/'});
  accountNotice(error?error.message:'Pokud je e-mail v systému registrovaný, pošleme na něj odkaz pro obnovu hesla.','info')};
 form.onsubmit=async event=>{
  event.preventDefault();submit.disabled=true;accountNotice('');const email=$('#accountEmail').value.trim(),pass=password.value;let result;
  if(mode==='signup'){
   const nickname=$('#accountNickname').value.trim();
   if(!/^[\p{L}\p{N}_ .-]{3,24}$/u.test(nickname)){accountNotice('Přezdívka musí mít 3–24 znaků a může obsahovat písmena, čísla, mezery, tečku, pomlčku nebo podtržítko.','error');submit.disabled=false;return}
   result=await supabaseClient.auth.signUp({email,password:pass,options:{data:{nickname},emailRedirectTo:location.origin+'/' }});
   if(!result.error){if(result.data.session){await setAccountUser(result.data.user);showAccount('Účet byl vytvořen a jsi přihlášen.')}else accountNotice('Registrace proběhla. Otevři potvrzovací e-mail a klikni na odkaz. Potom se můžeš přihlásit.','success')}
  }else{result=await supabaseClient.auth.signInWithPassword({email,password:pass});if(!result.error){await setAccountUser(result.data.user);showAccount('')}}
  if(result?.error)accountNotice(result.error.message,'error');submit.disabled=false;
 };
 if(message)accountNotice(message,'success');
}
function showPasswordUpdate(){
 modal('Nastavit nové heslo','<form id="passwordUpdateForm" class="account-form"><label>Nové heslo<input id="newAccountPassword" type="password" minlength="8" required autocomplete="new-password"></label><button class="primary" type="submit">Uložit nové heslo</button></form><p id="accountMessage" class="account-message" hidden></p>');
 $('#passwordUpdateForm').onsubmit=async event=>{event.preventDefault();const {error}=await supabaseClient.auth.updateUser({password:$('#newAccountPassword').value});accountNotice(error?error.message:'Heslo bylo změněno. Můžeš pokračovat.',error?'error':'success');if(!error)setTimeout(()=>$('#modal').close(),1200)};
}
initAccount();

$('#closeModal').onclick=()=>$('#modal').close();
function listButtons(list){return '<div class="results-list">'+list.slice(0,100).map(c=>'<button data-id="'+c.id+'"><b>'+esc(c.name)+'</b> · '+esc(c.city)+'</button>').join('')+'</div>'}
function wireList(){$$('[data-id]').forEach(b=>b.onclick=()=>{$('#modal').close();select(b.dataset.id)})}
$('#search').oninput=e=>{
 let q=norm(e.target.value.trim());if(!q){$('#results').innerHTML='';return}
 let clubHits=clubs.filter(c=>clubMatchesFilter(c)&&norm(c.name+' '+c.city+' '+c.venue+' '+(c.disciplines||[]).join(' ')).includes(q)).slice(0,80);
 let facilityHits=sportFacilities.filter(f=>(filter==='all'||(f.sports||[f.sport]).includes(filter))&&norm(f.name+' '+f.city+' '+f.address+' '+f.type+' '+(f.sportLabel||(f.sports||[f.sport]).map(id=>sportConfig(id)?.label||id).join(' '))+' '+(f.disciplines||[]).join(' ')).includes(q)).slice(0,30);
 $('#results').innerHTML=(clubHits.length?listButtons(clubHits):'')+(facilityHits.length?'<div class="results-list">'+facilityHits.map(f=>'<button data-facility="'+esc(f.id)+'"><b>'+esc(f.name)+'</b> · '+esc(f.type)+'<small>'+esc(f.city||'')+'</small></button>').join('')+'</div>':'');
 wireList();$$('[data-facility]').forEach(b=>b.onclick=()=>showSportFacility(b.dataset.facility));
};
$('#sportFilter').onchange=e=>setSportFilter(e.target.value);
updateSportFilterOptions();
function showLeague(initial='F1',focusClubId=null){
 let current=initial;openLeague=current;
 function draw(){
  let region=catalog[current],data=regionalFeed[current],rows=region?(data?.rows||[]):(feed?.tables?.[current]||[]);
  let fixtures=region?(data?.fixtures||[]):(feed?.fixtures?.[current]||[]);
  let live=fixtures.filter(m=>m.status==='live');
  let upcoming=fixtures.filter(m=>m.status==='scheduled').sort((a,b)=>a.timestamp-b.timestamp).slice(0,12);
  let played=fixtures.filter(m=>m.status==='finished'||m.status==='unconfirmed'&&m.score).sort((a,b)=>b.timestamp-a.timestamp).slice(0,12);
  const matchRows=(items,label)=>items.length?'<h3>'+label+'</h3><div class="directory-list">'+items.map(m=>'<div class="match"><div class="match-head">'+esc(m.start||'')+(m.competition?' · '+esc(m.competition):'')+'</div><div class="score-row"><span>'+esc(m.home)+'</span><b>'+esc(m.score?.join(' : ')||'–')+'</b><span>'+esc(m.away)+'</span></div>'+(m.url?'<div class="match-note"><a href="'+esc(m.url)+'" target="_blank" rel="noopener">Detail zápasu ↗</a></div>':'')+'</div>').join('')+'</div>':'<p>Žádné zápasy nejsou ve zdroji aktuálně dostupné.</p>';
  let source=region?{page:region.source,table:region.source,games:region.source}:(feed?.sources?.[current]||{});
  $('#modalBody').innerHTML=(focusClubId?'':'<label class="league-picker">Soutěž <select id="leagueSelect">'+Object.entries(leagues).map(([k,v])=>'<option value="'+esc(k)+'" '+(k===current?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>')+
  (region&&!data?'<p>Načítám tabulku…</p>':'')+
  (rows.length?'<div class="table-wrap"><table class="standings"><thead><tr><th>Místo</th><th>Klub</th><th>Z</th><th>Body</th></tr></thead><tbody>'+rows.map(r=>'<tr'+(focusClubId&&(r.clubId===focusClubId||lookup(focusClubId)?.aliases?.includes(r.clubId)||clubKey(r.name)===clubKey(lookup(focusClubId)?.name))?' class="focus-team"':'')+'><td>'+esc(r.rank)+'</td><td>'+(r.clubId&&lookup(r.clubId)?'<button data-id="'+esc(r.clubId)+'">'+esc(r.name)+'</button>':esc(r.name))+'</td><td>'+esc(r.played)+'</td><td>'+esc(r.points)+'</td></tr>').join('')+'</tbody></table></div>':'<p>Tabulka není dostupná.</p>')+
  (current[0]==='H'?'<section class="league-fixtures">'+matchRows(live,'Právě probíhá')+matchRows(upcoming,'Nadcházející zápasy')+matchRows(played,'Odehrané zápasy')+'</section>':'')+
  '<p><a href="'+esc(source.page||source.games||source.table||'#')+'" target="_blank" rel="noopener">Oficiální stránka soutěže ↗</a> · <a href="'+esc(source.games||'#')+'" target="_blank" rel="noopener">Rozpis a výsledky ↗</a> · <a href="'+esc(source.table||'#')+'" target="_blank" rel="noopener">Oficiální tabulka ↗</a></p>'+
  (current[0]==='F'?'<p><a href="https://www.fotbal.cz/souteze" target="_blank" rel="noopener">Další fotbalové soutěže v systému FAČR ↗</a></p>':'');
  if(!focusClubId)$('#leagueSelect').onchange=e=>{current=e.target.value;openLeague=current;draw();loadCurrent()};
  wireList();
 }
 function loadCurrent(){let id=current;if(catalog[id])loadRegion(id).then(()=>{if($('#modal').open&&current===id&&openLeague===id)draw()})}
 let onUpdate=()=>{if($('#modal').open&&openLeague===current)draw()};
 document.addEventListener('league-data',onUpdate);
 $('#modal').addEventListener('close',()=>document.removeEventListener('league-data',onUpdate),{once:true});
 modal('České soutěže','');draw();loadCurrent();
}
$('#leagueBtn').onclick=()=>showCompetitionExplorer();
$('#closeModal').addEventListener('click',()=>openLeague=null);
$('#modal').addEventListener('close',()=>openLeague=null);
$('#aboutBtn').onclick=()=>modal('O sportovním atlasu','<p>Mapa využívá OpenFreeMap, OpenStreetMap a výšková data Mapzen. Budovy jsou zobrazeny podle dostupných mapových dat. </p><p>Výsledky a tabulky se načítají z webů profesionálních soutěží, Českého hokeje, MSFL a Jihočeského krajského fotbalového svazu. Pokrytí nižších soutěží je zatím částečné. Při nedostupnosti zdroje se údaje nezobrazují. Osvětlení vyžaduje potvrzený živý zápas i stadion.</p><p>Zvuková atmosféra se mění podle prostředí pod kamerou: městské ulice a doprava, venkovští ptáci a psi nebo klidná příroda. Zapněte ji tlačítkem v záhlaví. Hlasitost lze upravit posuvníkem. Použité zvukové efekty a jejich licence najdete v části Podklady a licence.</p><p><a href="/credits.html" target="_blank">Podklady a licence</a></p>');
async function refresh(){
 try{
  let r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error();
  let incoming=await r.json();
  // Keep the last known good rows visible while a freshly-awakened server
  // rebuilds its live feeds in the background.
  if(feed?.tables){
   for(let [id,rows] of Object.entries(feed.tables||{})){
    if(!incoming.tables?.[id]?.length&&rows?.length)incoming.tables[id]=rows;
    if(!incoming.fixtures?.[id]?.length&&feed.fixtures?.[id]?.length)incoming.fixtures[id]=feed.fixtures[id];
   }
   incoming.standings={...(feed.standings||{}),...(incoming.standings||{})};
   incoming.matches={...(feed.matches||{}),...(incoming.matches||{})};
   incoming.europe=incoming.europe?.length?incoming.europe:(feed.europe||[]);
   incoming.status={...(feed.status||{}),...(incoming.status||{})};
  }
  feed=incoming;
  try{localStorage.setItem('sportatlas-state-v1',JSON.stringify(feed))}catch{}
  let statuses=Object.values(feed.status||{});
  let warming=!statuses.length||statuses.some(x=>!x.tableFetchedAt||!x.gamesFetchedAt);
  if(warming&&Date.now()-stateWarmupStartedAt<120000&&!stateWarmupTimer){
   stateWarmupTimer=setTimeout(()=>{stateWarmupTimer=null;refresh()},2500);
  }
  let n=statuses.filter(x=>x.available).length;
  try{let rr=await fetch('/api/regional',{cache:'no-store'});if(rr.ok)Object.assign(regionalFeed,await rr.json())}catch{}
  europeFixtures=feed.europe||[];
  $('#dataPill span').textContent=n===Object.keys(feed.status).length?'Oficiální zdroje':n?('Zdroje '+n+'/'+Object.keys(feed.status).length):'Zdroje nedostupné';$('#dataPill').classList.toggle('ok',n>0);renderDetail();updateMarkers();updateLighting();document.dispatchEvent(new Event('league-data'));
  if(selected?.facr)loadFacr(selected.league);
  for(let id of new Set([selected?.league,openLeague]))if(catalog[id])loadRegion(id).then(()=>{renderDetail();updateMarkers()});
 }catch{feed=null;$('#dataPill span').textContent='Zdroje nedostupné';$('#dataPill').classList.remove('ok');renderDetail();updateMarkers();updateLighting()}
}
function updateLighting(){
 if(!map?.getLayer('building-3d')||!map.getSource('venues'))return;
 if(!map.getLayer('live-light'))map.addLayer({id:'live-light',type:'circle',source:'venues',minzoom:13,filter:['==',['get','live'],true],paint:{'circle-radius':['interpolate',['exponential',2],13,6,16,48,18,192],'circle-color':'#ffe3a0','circle-opacity':.6,'circle-blur':.65}},'building-3d');
}
function createMap(){
 night=dark();$('#themeText').textContent=night?'Noc · auto':'Den · auto';
 const mobileMap=innerWidth<700;
 map=new maplibregl.Map({container:'map',style:styleFor(night),center:[16.61,49.20],zoom:mobileMap?10.0:10.2,minZoom:4,maxBounds:[[-12,34],[35,72]],pitch:mobileMap?0:54,bearing:mobileMap?0:-12,maxPitch:75,dragRotate:false,renderWorldCopies:false,maxTileCacheZoomLevels:mobileMap?1:3,pixelRatio:mobileMap?Math.min(window.devicePixelRatio||1,1.25):undefined,fadeDuration:0,attributionControl:{customAttribution:'<a href="https://fotbalvokoli.cz/o-webu/" target="_blank">Fotbal v okolí</a> · <a href="https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer" target="_blank">Ortofoto © ČÚZK</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a>'},padding:{left:innerWidth<700?0:310,right:0,top:0,bottom:0}});
 map.touchZoomRotate.disableRotation();map.scrollZoom.setWheelZoomRate(.002);
 window.atlasMap=map;installCameraControls();
 map.once('load',()=>loadFacilitiesForViewport());
 map.addControl(new maplibregl.NavigationControl({showZoom:false,showCompass:true}),'bottom-right');
 function syncTerrain(){
  if(innerWidth<700){if(map.getTerrain())map.setTerrain(null);return}
  const zoom=map.getZoom();
  // Avoid loading elevation tiles for the first country-wide view.
  // Defer elevation tiles until close regional navigation; the 3D
  // buildings are part of the original vector style and remain unchanged.
  if((zoom<10.5||zoom>=12)&&map.getTerrain())map.setTerrain(null);
  else if(zoom>=10.5&&zoom<12&&!map.getTerrain())map.setTerrain({source:'dem',exaggeration:1.15});
 }
 map.on('style.load',()=>{
   syncTerrain();
   // A new style creates empty GeoJSON sources; force each cached source to republish.
   lastVenueDataKey='';lastFacilityDataKey='';lastBiathlonDataKey='';
   // setStyle() replaces style layers and drops layer-scoped handlers; bind them again.
   mapInteractionsBound=false;
   try{initLayers();updateLighting();bindMapInteractions();updateMarkers();loadFacilitiesForViewport()}
   catch(error){console.error('Map layer initialization failed:',error);$('#mapError').hidden=false;$('#mapError').textContent='Vrstvy mapy se nepodařilo načíst. Zkouším je obnovit.';setTimeout(()=>{try{if(map?.isStyleLoaded())initLayers()}catch(retryError){console.error('Map layer retry failed:',retryError)}},500)}
  });
 map.on('zoomend',()=>{
  syncTerrain();
  // Load the catalogue once the visitor reaches a useful regional zoom.
  // A street-level threshold delayed venue dots unnecessarily.
  // Facility loading now starts at startup; avoid a duplicate zoom-triggered fetch.
 });
 let mapInteractionsBound=false;
 function bindMapInteractions(){
  if(mapInteractionsBound)return;
  mapInteractionsBound=true;
  function selectVenuePoint(e){
  let p=e.point,features=map.queryRenderedFeatures([[p.x-10,p.y-10],[p.x+10,p.y+10]],{layers:['venue-dot','venue-candidate']}),ids=[...new Set(features.map(f=>f.properties.id))];
  if(ids.length===1)select(ids[0]);else if(ids.length){modal('Stadiony v okolí',listButtons(ids.map(lookup).filter(Boolean)));wireList()}
 }
 map.on('click','venue-dot',selectVenuePoint);map.on('click','venue-candidate',selectVenuePoint);
 map.on('click','biathlon-club-dot',e=>{
  const p=e.point,features=map.queryRenderedFeatures([[p.x-11,p.y-11],[p.x+11,p.y+11]],{layers:['biathlon-club-dot']});
  const candidates=[...new Set(features.map(feature=>feature.properties.id))].map(lookup).filter(Boolean);
  if(candidates.length===1)select(candidates[0].id);
  else if(candidates.length){modal('Biatlonové kluby v okolí',listButtons(candidates));wireList()}
 });
 map.on('mouseenter','biathlon-club-dot',()=>map.getCanvas().style.cursor='pointer');
 map.on('mouseleave','biathlon-club-dot',()=>map.getCanvas().style.cursor='');
 map.on('click','venue-clusters',e=>expandCluster('venues',e.features[0]));
 map.on('click','sport-facility-clusters',e=>expandCluster('sport-facilities',e.features[0]));
 map.on('click','football-pitch-clusters',e=>expandCluster('football-pitches',e.features[0]));
 for(const id of ['venue-clusters','sport-facility-clusters','football-pitch-clusters']){
  map.on('mouseenter',id,()=>map.getCanvas().style.cursor='pointer');
  map.on('mouseleave',id,()=>map.getCanvas().style.cursor='');
 }
 map.on('click','football-pitches',e=>{
  let p=e.point;if(map.queryRenderedFeatures([[p.x-9,p.y-9],[p.x+9,p.y+9]],{layers:['venue-dot','venue-candidate']}).length)return;
  let index=Number(e.features[0].properties.index),coord=footballMap.pitches[index],candidates=footballMap.clubs.filter(c=>Number(c.pitch)===index).map(entry=>lookup(entry.clubId||entry.match||entry.id)||clubs.find(club=>club.sport==='football'&&clubKey(club.name)===clubKey(entry.name))).filter(Boolean);
  let title=candidates.length?'Fotbalové hřiště s přiřazeným klubem':'Samostatné sportoviště';
  let note=candidates.length?'Přiřazení ke klubu vychází z fotbalového adresáře a může být orientační.':'V dostupném klubovém adresáři k tomuto hřišti není přiřazený klub.';
  modal(title,'<p><b>Typ sportoviště:</b> Fotbalové hřiště</p><p>'+note+'</p>'+(candidates.length?listButtons(candidates):'')+'<p><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat='+coord[1]+'&amp;mlon='+coord[0]+'#map=17/'+coord[1]+'/'+coord[0]+'">Otevřít polohu v OpenStreetMap ↗</a></p>');wireList();
 });
 map.on('click','sport-facility-dot',e=>showSportFacility(String(e.features[0].properties.id)));
 map.on('mouseenter','sport-facility-dot',()=>map.getCanvas().style.cursor='pointer');
 map.on('mouseleave','sport-facility-dot',()=>map.getCanvas().style.cursor='');
 map.on('mouseenter','venue-dot',()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave','venue-dot',()=>map.getCanvas().style.cursor='');
 }
 let walkRefresh;
 map.on('moveend',()=>{
  if(rotationActive)return;
  updateSettlement();
  updatePitch();updateStadium();
  loadFacilitiesForViewport();
 });
 // Detailed pitch/arena geometry is expensive and only useful at close zoom.
 // Do not repeatedly query all vector features while the user is looking at the country.
 map.on('sourcedata',e=>{
  if(e.sourceId!=='openmaptiles'||!e.isSourceLoaded||map.getZoom()<14.8)return;
  clearTimeout(walkRefresh);
  walkRefresh=setTimeout(()=>{
   if(!map?.isStyleLoaded()||map.getZoom()<14.8)return;
   if(selected?.sport==='football')updatePitch();
   else if(selected?.sport==='hockey')updateStadium();
  },450);
 });
 let facilityMarkerTimer=null;
 map.on('moveend',()=>{
  clearTimeout(facilityMarkerTimer);
  facilityMarkerTimer=setTimeout(()=>{lastFacilityDataKey='';updateMarkers()},180);
 });
 const mapSourceErrors=new Set();
 map.on('error',e=>{
  const message=String(e.error?.message||'Neznámá chyba').replace(/\s+/g,' ').slice(0,220);
  const source=String(e.sourceId||'neznámý zdroj');
  console.warn('3D map source/tile error:',source,message,e.error);
  if(['openmaptiles','ne2_shaded','dem'].includes(source)){
   mapSourceErrors.add(source);
   $('#mapError').hidden=false;
   $('#mapError').textContent='Mapové podklady se načítají s chybou ('+source+'): '+message+'. Zkouším načíst dostupnou část mapy.';
  }
 });
 map.on('sourcedata',e=>{
  if(e.isSourceLoaded&&['openmaptiles','ne2_shaded','dem'].includes(e.sourceId)){
   mapSourceErrors.delete(e.sourceId);
   if(!mapSourceErrors.size)$('#mapError').hidden=true;
  }
 });
 map.on('idle',()=>{if(!mapSourceErrors.size)$('#mapError').hidden=true});
}
$('#overview').onclick=cameraHome;$('#reset').onclick=cameraHome;$('#plus').onclick=()=>map?.zoomIn();
$('#imageryBtn').onclick=()=>{
 orthophotoVisible=!orthophotoVisible;
 applyOrthophotoMode();
};$('#minus').onclick=()=>map?.zoomOut();
$('#rotateL').onclick=()=>map?.easeTo({bearing:map.getBearing()-15,duration:400});
$('#rotateR').onclick=()=>map?.easeTo({bearing:map.getBearing()+15,duration:400});
$('#themeBtn').onclick=()=>{
 modal('Osvětlení mapy','<div class="league-tabs">'+[['auto','Automaticky'],['day','Den'],['night','Noc']].map(([v,n])=>'<button data-mode="'+v+'" class="'+(v===mode?'selected':'')+'">'+n+'</button>').join('')+'</div>');
 $$('[data-mode]').forEach(b=>b.onclick=()=>{setTheme(b.dataset.mode);$('#modal').close()});
};
let settlements=[],urbanAtCenter=false;
function updateStadium(){
 let source=map?.getSource('stadium-stands');if(!source)return;
 let center=venues[selected?.id]?.coord;
 if(venues[selected?.id]?.approximate||!center||map.getZoom()<15){source.setData(empty());return}
 try{
  let scale=Math.cos(center[1]*Math.PI/180),local=p=>[(p[0]-center[0])*111320*scale,(p[1]-center[1])*111320];
  let rings=f=>f.geometry.type==='Polygon'?[f.geometry.coordinates[0]]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates.map(p=>p[0]):[];
  let inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){let a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit};
  let pitch=map.querySourceFeatures('openmaptiles',{sourceLayer:'landuse'}).filter(f=>f.properties.class==='pitch').flatMap(rings).find(r=>inside(center,r))?.map(local);
  let edgeDistance=p=>{let best=Infinity;for(let i=1;i<(pitch?.length||0);i++){let a=pitch[i-1],b=pitch[i],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));best=Math.min(best,Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy))}return best};
  let features=[],seen=new Set();
  for(let f of map.querySourceFeatures('openmaptiles',{sourceLayer:'building'})){
   for(let ring of rings(f)){
    if(!ring.length||distance(center,ring[0])>200)continue;
    let pts=ring.map(local),area=Math.abs(pts.reduce((s,p,i)=>{let q=pts[(i+1)%pts.length];return s+p[0]*q[1]-q[0]*p[1]},0))/2;
    let match=selected.sport==='hockey'?inside(center,ring):pitch&&area>220&&pts.some(p=>edgeDistance(p)<14);
    if(!match)continue;
    let key=JSON.stringify(ring[0].map(x=>x.toFixed(5)));if(seen.has(key))continue;seen.add(key);
    features.push({type:'Feature',geometry:{type:'Polygon',coordinates:[ring]},properties:{render_height:Number(f.properties.render_height)||6,render_min_height:Number(f.properties.render_min_height)||0}});
   }
  }
  source.setData({type:'FeatureCollection',features});return;
 }catch{}
 source.setData(empty());
}
function updateSettlement(){
 if(!map?.getSource('openmaptiles'))return;
 try{
  settlements=map.querySourceFeatures('openmaptiles',{sourceLayer:'place'})
   .filter(f=>f.geometry.type==='Point'&&['city','town','village','suburb','hamlet'].includes(f.properties.class))
   .map(f=>({coord:f.geometry.coordinates,type:f.properties.class,name:f.properties.name||''}));
  let c=map.getCenter(),p=map.project(c);
  urbanAtCenter=map.getZoom()>=13&&map.queryRenderedFeatures([[p.x-18,p.y-18],[p.x+18,p.y+18]],{layers:['building-3d','landuse_residential']}).length>0;
 }catch{urbanAtCenter=false;settlements=[]}
}
function updatePitch(){
 let source=map?.getSource('pitch-markings');if(!source)return;
 if(venues[selected?.id]?.approximate||map.getZoom()<15||selected?.sport!=='football'||!venues[selected.id]?.coord){source.setData(empty());return}
 let center=venues[selected.id].coord,scale=Math.cos(center[1]*Math.PI/180),toLocal=p=>[(p[0]-center[0])*111320*scale,(p[1]-center[1])*111320];
 let inside=(p,ring)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){let a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit};
 try{
  let candidates=map.querySourceFeatures('openmaptiles',{sourceLayer:'landuse'}).filter(f=>f.properties.class==='pitch').flatMap(f=>f.geometry.type==='Polygon'?[f.geometry.coordinates[0]]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates.map(p=>p[0]):[]).filter(r=>inside(center,r));
  for(let ring of candidates){
   let pts=ring.map(toLocal),edge=null,max=0;
   for(let i=1;i<pts.length;i++){let d=[pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]],len=Math.hypot(...d);if(len>max){max=len;edge=d}}
   if(!edge||max<35)continue;
   let u=edge.map(x=>x/max),v=[-u[1],u[0]],xs=pts.map(p=>p[0]*u[0]+p[1]*u[1]),ys=pts.map(p=>p[0]*v[0]+p[1]*v[1]),xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
   let L=xmax-xmin,W=ymax-ymin;if(W>L){[L,W]=[W,L];[u,v]=[v,u];[xmin,xmax,ymin,ymax]=[ymin,ymax,xmin,xmax]}
   if(L<65||L>160||W<35||W>100||L/W<1.2)continue;
   let cx=(xmin+xmax)/2,cy=(ymin+ymax)/2;L*=.92;W*=.90;
   let point=(x,y)=>{let a=cx+x*u[0]+y*v[0],b=cy+x*u[1]+y*v[1];return [center[0]+a/(111320*scale),center[1]+b/111320]};
   let lines=[],line=p=>lines.push({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:p.map(([x,y])=>point(x,y))}});
   let x=L/2,y=W/2;line([[-x,-y],[x,-y],[x,y],[-x,y],[-x,-y]]);line([[0,-y],[0,y]]);
   let radius=Math.min(W/9,9.15);line(Array.from({length:49},(_,i)=>[radius*Math.cos(i*Math.PI/24),radius*Math.sin(i*Math.PI/24)]));
   for(let sign of [-1,1])for(let [depth,width] of [[16.5,40.32],[5.5,18.32]]){let a=sign*x,b=sign*(x-Math.min(depth,L/5)),w=Math.min(width/2,y*.85);line([[a,-w],[b,-w],[b,w],[a,w]])}
   source.setData({type:'FeatureCollection',features:lines});return;
  }
 }catch{}
 source.setData(empty());
}
function distance(a,b){if(!a||!b)return Infinity;let rad=Math.PI/180,dy=(a[1]-b[1])*rad,dx=(a[0]-b[0])*rad;return 6371000*Math.hypot(dy,dx*Math.cos((a[1]+b[1])*rad/2))}
let nodes={},masterVolume=1,audioScene=null,audioEventTimer=null,audioNext={},audioFadeTimers=new WeakMap(),audioPauseTimers=new WeakMap(),audioSceneGain=0,audioSceneLevels={};
const AUDIO_ASSETS={
 cityA:'https://soundimage.org/wp-content/uploads/2019/09/Street-Corner_P29.mp3',
 cityB:'https://soundimage.org/wp-content/uploads/2019/09/Street-Corner_P30.mp3',
 citySiren:'https://soundimage.org/wp-content/uploads/2019/08/Street-Corner_M30.mp3',
 cityRail:'https://soundimage.org/wp-content/uploads/2022/06/Light-Rail-Train.mp3',
 birds:'https://soundimage.org/wp-content/uploads/2016/05/Morning-Birds_Looping_01.mp3',
 birdsDawn:'https://soundimage.org/wp-content/uploads/2022/06/Birds-Before-Dawn_2.mp3',
 dog:'https://soundimage.org/wp-content/uploads/2023/05/Small-Dog-Barking.mp3',
 farm:'https://orangefreesounds.com/wp-content/uploads/2022/04/Farm-noises-sound-effect.mp3',
 villageAmbience:'https://soundimage.org/wp-content/uploads/2022/05/Amb_Suburban-Neighborhood_5-31-22.mp3',
 // Soundimage.org · Street Corner P29_2 (2:20), urban street ambience; attribution required.
 nightCity:'https://soundimage.org/wp-content/uploads/2019/09/Street-Corner_P29_2.mp3',
 // Soundimage.org · Ambience Suburban Night (1:47), crickets, distant traffic and dogs; attribution required.
 nightVillage:'https://soundimage.org/wp-content/uploads/2019/04/Ambience_Suburban_Night.mp3',
 // Orange Free Sounds · Free Night Sounds For Sleep (2:21), insects and frogs; CC BY 4.0, credit Alexander.
 nightForest:'https://orangefreesounds.com/wp-content/uploads/2023/06/Free-night-sounds-for-sleep.mp3'
};
function makeAmbientAudio(url,loop=false){
 const audio=new Audio(url);audio.preload='none';audio.loop=loop;audio.volume=0;audio.playsInline=true;return audio;
}
function fadeAudio(audio,target,duration=2800){
 if(!audio)return;
 const previous=audioFadeTimers.get(audio);if(previous)clearInterval(previous);
 const from=audio.volume,steps=Math.max(24,Math.round(duration/45)),stepMs=Math.max(30,duration/steps);let step=0;
 const timer=setInterval(()=>{
  step++;const t=Math.min(1,step/steps),eased=t*t*(3-2*t);
  audio.volume=Math.max(0,Math.min(1,from+(target-from)*eased));
  if(step>=steps){clearInterval(timer);audioFadeTimers.delete(audio);}
 },stepMs);
 audioFadeTimers.set(audio,timer);
}
function startOneShot(audio,volume=0.5){
 if(!audio||!sound)return;
 try{audio.pause();audio.currentTime=0;audio.volume=Math.max(0,Math.min(1,masterVolume*volume));audio.play().catch(()=>{});}catch{}
}
function setupAudio(){
 if(nodes.cityA)return;
 nodes.cityA=makeAmbientAudio(AUDIO_ASSETS.cityA,true);
 nodes.cityB=makeAmbientAudio(AUDIO_ASSETS.cityB,true);
 nodes.citySiren=makeAmbientAudio(AUDIO_ASSETS.citySiren,false);
 nodes.cityRail=makeAmbientAudio(AUDIO_ASSETS.cityRail,false);
 nodes.villageBirds=makeAmbientAudio(AUDIO_ASSETS.birds,true);
 nodes.forestBirds=makeAmbientAudio(AUDIO_ASSETS.birds,true);
 nodes.forestDawn=makeAmbientAudio(AUDIO_ASSETS.birdsDawn,true);
 nodes.dog=makeAmbientAudio(AUDIO_ASSETS.dog,false);
 nodes.farm=makeAmbientAudio(AUDIO_ASSETS.farm,true);
 nodes.villageAmbience=makeAmbientAudio(AUDIO_ASSETS.villageAmbience,true);
 nodes.nightCity=makeAmbientAudio(AUDIO_ASSETS.nightCity,true);
 nodes.nightVillage=makeAmbientAudio(AUDIO_ASSETS.nightVillage,true);
 nodes.nightForest=makeAmbientAudio(AUDIO_ASSETS.nightForest,true);
 audioScene=null;audioNext={};audioSceneGain=0;audioSceneLevels={};
 audioEventTimer=setInterval(()=>{if(sound)scheduleAmbientEvent()},1000);
}
function setAudioVolume(audio,value,duration=1000){
 if(!audio)return;
 const target=Math.max(0,Math.min(1,masterVolume*value));
 const pauseTimer=audioPauseTimers.get(audio);if(pauseTimer){clearTimeout(pauseTimer);audioPauseTimers.delete(audio);}
 if(audio.paused&&target>0){audio.volume=0;audio.play().catch(()=>{});}
 fadeAudio(audio,target,duration);
 if(target===0){
  const timer=setTimeout(()=>{if(audio.volume<.01){audio.pause();audio.currentTime=0;}audioPauseTimers.delete(audio);},duration+180);
  audioPauseTimers.set(audio,timer);
 }
}
function scheduleAmbientEvent(){
 const now=Date.now(),ready=key=>!audioNext[key]||now>audioNext[key];
 const later=(key,min,max)=>audioNext[key]=now+(min+Math.random()*(max-min))*1000;
 if(audioScene==='city-day'){
  if(ready('siren')&&Math.random()<.006){startOneShot(nodes.citySiren,.48);later('siren',150,260);}
  if(ready('rail')&&Math.random()<.008){startOneShot(nodes.cityRail,.42);later('rail',100,190);}
 }
 if(audioScene==='village-day'){
  if(ready('villageDog')&&Math.random()<.0035){startOneShot(nodes.dog,.22);later('villageDog',150,240);}
 }
}
function nearestSettlement(){
 if(!map)return null;
 const center=map.getCenter(),point=[center.lng,center.lat];let best=null;
 for(const place of settlements){const d=distance(point,place.coord);if(!best||d<best.distance)best={...place,distance:d};}
 return best;
}
function audioLevelsForScene(scene){
 const all=Object.values(nodes).filter(a=>a instanceof HTMLAudioElement).map(a=>[a,0]);
 const levels=new Map(all);
 const add=(name,value)=>{if(nodes[name])levels.set(nodes[name],value);};
 if(scene==='city-day'){add('cityA',.52);add('cityB',.28);}
 else if(scene==='village-day'){add('villageBirds',.25);add('villageAmbience',.35);add('farm',.40);}
 else if(scene==='nature-day'){add('forestBirds',.64);add('forestDawn',.50);}
 else if(scene==='city-night'){add('nightCity',.24);}
 else if(scene==='village-night'){add('nightVillage',.22);}
 else if(scene==='nature-night'){add('nightForest',.30);}
 return levels;
}
function applyAudioLevels(duration=900){
 for(const [audio,level] of audioSceneLevels)setAudioVolume(audio,level*audioSceneGain,duration);
}
function updateAudio(force=false){
 if(!sound||!map||!nodes.cityA)return;
 const zoom=map.getZoom(),place=nearestSettlement(),type=place?.type||'';
 const cityNearby=place&&['city','town','suburb'].includes(type)&&place.distance<1500;
 const villageNearby=place&&['village','hamlet'].includes(type)&&place.distance<900;
 const city=!!((urbanAtCenter&&!villageNearby)||(cityNearby&&zoom>=12.2));
 const village=!!(!city&&villageNearby);
 const area=city?'city':village?'village':'nature';
 const nextScene=area+(night?'-night':'-day');
 // Ambience fades in only when the map is close enough, and fades fully out
 // when zoomed out. This avoids a hard on/off edge around the old threshold.
 const nextGain=Math.max(0,Math.min(1,(zoom-11.45)/.55));
 const sceneChanged=nextScene!==audioScene;
 const gainChanged=Math.abs(nextGain-audioSceneGain)>=.025;
 if(!sceneChanged&&!gainChanged&&!force)return;
 audioScene=nextScene;audioSceneGain=nextGain;
 if(sceneChanged){audioNext={};audioSceneLevels=audioLevelsForScene(nextScene);}
 // Longer equal-power-feeling fades make day/night scene changes less abrupt.
 applyAudioLevels(sceneChanged?4800:1100);
}
async function enableAudioPlayback(){
 setupAudio();
 updateAudio(true);
}
function renderSoundButton(){
 $('#soundBtn').setAttribute('aria-pressed',String(sound));
 $('#soundBtn').innerHTML=sound?'🔊 <span>Zvuk zapnutý</span>':'🔇 <span>Zapnout zvuk</span>';
 $('#volumeWrap').hidden=!sound;
}
$('#soundBtn').onclick=async()=>{
 if(!sound){
  sound=true;try{await enableAudioPlayback()}catch{sound=false;modal('Zvuk není dostupný','<p>Prohlížeč nepovolil přehrávání zvuku. Zkuste znovu kliknout na tlačítko zvuku.</p>')}
 }else{
  sound=false;Object.values(nodes).forEach(n=>{if(n instanceof HTMLAudioElement){const timer=audioFadeTimers.get(n);if(timer)clearInterval(timer);const pauseTimer=audioPauseTimers.get(n);if(pauseTimer)clearTimeout(pauseTimer);n.pause();n.currentTime=0;n.volume=0}});
 }
 try{localStorage.setItem('atlasSoundPreferenceV2',sound?'1':'0')}catch{}
 renderSoundButton();
};
if(sound){
 renderSoundButton();
 // Browsers require a user gesture before starting audible media. On desktop,
 // start the default-on ambience at the first interaction anywhere on the page.
 const startDefaultAudio=async(event)=>{
  if(event.target?.closest?.('#soundBtn'))return;
  document.removeEventListener('pointerdown',startDefaultAudio,true);
  try{await enableAudioPlayback();renderSoundButton()}
  catch{sound=false;renderSoundButton();try{localStorage.setItem('atlasSoundPreferenceV2','0')}catch{}}
 };
 document.addEventListener('pointerdown',startDefaultAudio,true);
}else renderSoundButton();
$('#volume').oninput=e=>{
 masterVolume=Number(e.target.value)/100;
 applyAudioLevels(220);
};
setInterval(()=>updateAudio(),500);
setInterval(refresh,15000);
setInterval(()=>{
 let n=dark();if(mode==='auto'&&n!==night&&map)setTheme('auto');
},60000);
async function ensureMapLibre(){
 if(window.maplibregl&&typeof window.maplibregl.Map==='function')return window.maplibregl;
 const sources=[
  '/assets/maplibre-gl.js?v=maplibre-recovery-20261227-08',
  'https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js',
  'https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.1/dist/maplibre-gl.js'
 ];
 let lastError=null;
 for(const src of sources){
  try{
   await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const timeout=window.setTimeout(()=>{script.remove();reject(new Error('Vypršel čas načítání mapové knihovny: '+src))},15000);
    script.src=src;
    script.onload=()=>{window.clearTimeout(timeout);resolve()};
    script.onerror=()=>{window.clearTimeout(timeout);script.remove();reject(new Error('Mapovou knihovnu se nepodařilo načíst: '+src))};
    document.head.appendChild(script);
   });
   if(window.maplibregl&&typeof window.maplibregl.Map==='function')return window.maplibregl;
   lastError=new Error('Soubor se načetl, ale nevytvořil window.maplibregl: '+src);
  }catch(error){lastError=error}
 }
 throw new Error('MapLibre GL se nepodařilo načíst ani z lokálního souboru, ani ze záložních CDN. '+(lastError?.message||''));
}
async function start(){
 const startupNotice=document.getElementById('startupNotice');
 if(startupNotice){
  const startupNoticeDuration=window.matchMedia('(max-width: 700px)').matches?10000:6500;
  window.setTimeout(()=>{startupNotice.classList.add('is-hidden');window.setTimeout(()=>startupNotice.remove(),450)},startupNoticeDuration);
 }
 startupPhase='načítání mapové knihovny';
 try{
  await ensureMapLibre();
  startupPhase='načítání základních dat';
  // Only the two map-critical files block the first visible map. Competition
  // catalogues and club metadata are loaded afterwards without holding up it.
  const loadJson=async(url,fallback,critical=false)=>{
   const attempts=critical?3:1;
   let lastError=null;
   for(let attempt=0;attempt<attempts;attempt++){
    try{
     const response=await fetch(url,{cache:critical?'no-cache':'default'});
     if(!response.ok)throw Error(url+' · HTTP '+response.status);
     return await response.json();
    }catch(error){
     lastError=error;
     if(attempt+1<attempts)await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
    }
   }
   console.warn('Atlas data unavailable:',url,lastError?.message||lastError);
   if(critical)throw lastError||Error('Nepodařilo se načíst '+url);
   return fallback;
  };
  let [v,s,initialSports]=await Promise.all([
   loadJson('/venues.json',{},true),
   loadJson('/assets/base-style.json?v=viewport-start-20261226',null,true),
   loadJson('/sports.json',[],true)
  ]);
  if(!s?.sources?.openmaptiles||!Array.isArray(s.layers))throw Error('Základní 3D styl mapy nemá platnou strukturu.');
  if(!v||typeof v!=='object')v={};
  if(!Array.isArray(initialSports))initialSports=[];
  startupPhase='příprava základního vzhledu mapy';
  venues=v;baseStyle=s;sportTypes=Array.isArray(initialSports)?initialSports:[];updateSportFilterOptions();
  try{
   let saved=JSON.parse(localStorage.getItem('sportatlas-state-v1')||'null');
   if(saved&&saved.mode==='official'&&saved.tables){feed=saved;europeFixtures=saved.europe||[]}
  }catch{}
  startupPhase='vytváření mapy';
  renderDetail();
  createMap();
  // Initial regional data is requested after MapLibre has completed its first style load.
  // Large nationwide club and pitch indexes are fetched independently so
  // the first usable map and its initial club markers are not held up by them.
  // National catalogues are optional for the first paint. A failed data feed
  // must never turn an already-created map into a full-page startup error.
  startupPhase='načítání katalogů klubů a soutěží';
  const regionalPromise=loadJson('/regional.json',{},false);
  const footballMapPromise=loadJson('/football-map.json',{pitches:[],clubs:[]},false);
  let [fc,cc,tp,si,overrides,extraClubs]=await Promise.all([
   loadJson('/facr-catalog.json',[],false),
   loadLargeJsonOffMainThread('/facr-clubs.json').catch(error=>{console.warn('Adresář fotbalových klubů se nepodařilo načíst:',error.message);return {}}),
   loadJson('/ticket-portals.json',{},false),
   loadJson('/sportmap-index.json',{},false),
   loadJson('/club-overrides.json',{},false),
   loadJson('/supplemental-clubs.json',[],false)
  ]);
  if(!Array.isArray(fc))fc=[];
  if(!cc||typeof cc!=='object')cc={};
  if(!tp||typeof tp!=='object')tp={};
  if(!si||typeof si!=='object')si={};
  if(!overrides||typeof overrides!=='object')overrides={};
  if(!Array.isArray(extraClubs))extraClubs=[];
  // Start downloading the two large nationwide data sets now, while club
  // catalogues are being merged. Their processing stays non-blocking and is
  // applied as soon as the initial map data are ready.
  const preloadJson=(url,label)=>fetch(url,{cache:'default'}).then(response=>{
   if(!response.ok)throw Error(label+' · HTTP '+response.status);
   return response.json();
  }).catch(error=>{console.warn(label+' could not be preloaded:',error.message);return null});
  // On phones and low-memory devices, wait until the first map frame is visible
  // before downloading/parsing the two largest data sets. Desktop keeps the
  // original parallel preload behavior.
  const deferLargeMapData=(()=>{
   try{return matchMedia('(max-width: 700px)').matches||
    (navigator.deviceMemory&&navigator.deviceMemory<=4)||
    (navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4)}catch{return false}
  })();
  deferLargeMapDataForDevice=!!deferLargeMapData;
  const multisportDirectoryPromise=deferLargeMapData?null:loadLargeJsonOffMainThread('/multisport-clubs.json').catch(error=>{console.warn('Adresář klubů se nepodařilo načíst:',error.message);return null});
  ticketPortals=tp;sportmapIndex=si;updateSportFilterOptions();
  try{
   let saved=JSON.parse(localStorage.getItem('sportatlas-state-v1')||'null');
   if(saved&&saved.mode==='official'&&saved.tables){feed=saved;europeFixtures=saved.europe||[]}
  }catch{}
  startupPhase='příprava katalogu soutěží a klubů';
  facrCatalog=Object.fromEntries(fc.map(c=>[c.id,c]));
  rebuildFacrDirectoryIndex(cc);
  footballMap={pitches:[],clubs:[]};catalog={};
  const byName=new Map(),byId=new Map(),byRawName=new Map();
  const addClubToIndices=club=>{
   if(!club)return;
   for(const id of [club.id,club.facrId,club.cusDirectoryId,club.cusId,...(club.aliases||[])])
    if(id!=null)byId.set(String(id),club);
   const nameKey=club.sport+'|'+clubKey(club.name),bucket=byName.get(nameKey)||[];
   if(!bucket.includes(club))bucket.push(club);
   byName.set(nameKey,bucket);
   const rawKey=club.sport+'|'+norm(club.name),rawBucket=byRawName.get(rawKey)||[];
   if(!rawBucket.includes(club))rawBucket.push(club);
   byRawName.set(rawKey,rawBucket);
  };
  const rebuildNameIndices=()=>{
   byName.clear();byRawName.clear();byId.clear();
   for(const club of clubs)addClubToIndices(club);
  };
  for(const club of clubs)addClubToIndices(club);
  function sameClub(c,other){
   if(c.sport!==other.sport||clubKey(c.name)!==clubKey(other.name))return false;
   return !!(c.city&&other.city&&norm(c.city)===norm(other.city))||c.name.length>=10&&norm(c.name)===norm(other.name);
  }
  function sameClubCandidates(other){
   const bucket=byName.get(other.sport+'|'+clubKey(other.name))||[];
   return bucket.filter(club=>sameClub(club,other));
  }
  function footballClubCandidates(entry){
   const bucket=byName.get('football|'+clubKey(entry.name))||[];
   const city=norm(entry.city||''),raw=norm(entry.name||'');
   return bucket.filter(club=>(club.city&&norm(club.city)===city)||norm(club.name)===raw);
  }
  for(const clubRecord of Object.values(cc)){
   const matches=sameClubCandidates(clubRecord),existing=matches.length===1?matches[0]:null;
   if(existing){
    // A matched map club must inherit its FAČR competition, not only its old ID.
    existing.facr=true;existing.directoryOnly=false;
    existing.facrId=clubRecord.facrId||clubRecord.id;
    existing.league=clubRecord.leagues?.[0]||existing.league;
    existing.leagues=[...new Set([...(existing.leagues||[]),...(clubRecord.leagues||[])])];
    if(!existing.officialWebsite)existing.website=facrCatalog[existing.league]?.url||clubRecord.website||'https://www.fotbal.cz/souteze';
    if(!existing.city&&clubRecord.city)existing.city=clubRecord.city;
    if(!existing.venue&&clubRecord.venue)existing.venue=clubRecord.venue;
    if(clubRecord.location&&!venues[existing.id])venues[existing.id]=clubRecord.location;
    addClubToIndices(existing);
    continue;
   }
   clubRecord.facr=true;clubRecord.league=clubRecord.leagues?.[0];clubRecord.facrId=clubRecord.facrId||clubRecord.id;
   clubRecord.website=facrCatalog[clubRecord.league]?.url||'https://www.fotbal.cz/souteze';
   clubs.push(clubRecord);addClubToIndices(clubRecord);
   if(clubRecord.location)venues[clubRecord.id]=clubRecord.location;
  }
  for(const addition of (Array.isArray(extraClubs)?extraClubs:[])){
   const key=''+addition.sport+'|'+clubKey(addition.name)+'|'+norm(addition.city||'');
   const nameBucket=byName.get(addition.sport+'|'+clubKey(addition.name))||[];
   const cityMatches=nameBucket.filter(club=>club.city&&addition.city&&norm(club.city)===norm(addition.city));
   const existing=byId.get(String(addition.id))||(cityMatches.length===1?cityMatches[0]:null);
   const target=existing||{...addition};
   if(existing)Object.assign(existing,addition,{id:existing.id});else clubs.push(target);
   if(addition.location)venues[target.id]=addition.location;
   addClubToIndices(target);
  }
  startupPhase='vykreslování prvních klubů';
  // Draw the first usable map before waiting for regional and nationwide indexes.
  renderDetail();updateMarkers();
  startupPhase='dokončení načítání regionálních dat';
  const [regions,fm]=await Promise.all([regionalPromise,footballMapPromise]);
  catalog=regions&&typeof regions==='object'?regions:{};
  footballMap=fm&&Array.isArray(fm.pitches)&&Array.isArray(fm.clubs)?fm:{pitches:[],clubs:[]};
  for(const league of Object.values(catalog)){
   leagues[league.id]=league.title;
   for(const regionalClub of league.clubs){
    const matches=sameClubCandidates(regionalClub),existing=matches.length===1?matches[0]:null;
    if(existing){
     (existing.aliases??=[]).push(regionalClub.id);
     if(regionalClub.location&&!venues[existing.id])venues[existing.id]=regionalClub.location;
     addClubToIndices(existing);
     continue;
    }
    clubs.push(regionalClub);addClubToIndices(regionalClub);
    if(regionalClub.location)venues[regionalClub.id]=regionalClub.location;
   }
  }
  for(const entry of footballMap.clubs){
   const candidates=footballClubCandidates(entry);
   let club=entry.match?byId.get(String(entry.match))||lookup(entry.match):(candidates.length===1?candidates[0]:null);
   if(!club){
    club={id:entry.id,name:entry.name,city:entry.city,venue:'',sport:'football',league:'',directoryOnly:true,website:entry.source};
    clubs.push(club);addClubToIndices(club);
   }
   entry.clubId=club.id;
   if(entry.logo&&!club.logo)club.logo=entry.logo;
   if(!club.city)club.city=entry.city;
   if(entry.officialWebsite&&!club.officialWebsite){club.website=entry.officialWebsite;club.officialWebsite=true;club.profileSource=entry.source}
   if(entry.venueData&&(!venues[club.id]||venues[club.id].approximate)){
    venues[club.id]=entry.venueData;club.venue=entry.venueData.label;
   }
   let hasMappedPitch=false;
   if(entry.pitch!=null&&(!venues[club.id]?.coord||venues[club.id].approximate)){
    const coord=footballMap.pitches[entry.pitch];
    if(Array.isArray(coord)&&coord.length===2&&coord.every(Number.isFinite)){
     venues[club.id]={coord,label:'Hřiště přiřazené podle vzdálenosti',approximate:true,pitchCandidate:true,source:'https://www.openstreetmap.org/?mlat='+coord[1]+'&mlon='+coord[0]+'#map=17/'+coord[1]+'/'+coord[0]};
     hasMappedPitch=true;
    }
   }
   // Prefer a mapped club-seat coordinate over a city-centroid fallback when
   // no linked pitch is available; keep exact venue coordinates untouched.
   if(!hasMappedPitch&&Array.isArray(entry.seat)&&entry.seat.length===2&&entry.seat.every(Number.isFinite)&&(!venues[club.id]?.coord||venues[club.id].approximate)){
    venues[club.id]={coord:entry.seat,label:'Orientační poloha sídla klubu',approximate:true,pitchCandidate:true,source:entry.source||null};
   }
   addClubToIndices(club);
  }
  rebuildClubLookupIndex();
  for(let [id,o] of Object.entries(overrides)){
   let c=lookup(id);if(!c)continue;
   if(o.name)c.name=o.name;if(o.city)c.city=o.city;if(o.venue)c.venue=o.venue;if(o.description)c.description=o.description;
   if(o.website){c.website=o.website;c.officialWebsite=true}
   if(o.logo)c.logo=o.logo;if(o.location)venues[c.id]=o.location;
   if(o.ticketPortal)ticketPortals[c.id]={portal:o.ticketPortal};
   if(o.facrId&&facrCatalog[o.league]){c.facr=true;c.facrId=o.facrId;c.league=o.league;c.directoryOnly=false}
  }
  // Give clubs without a verified venue a useful, explicitly approximate
  // camera target instead of leaving the map without coordinates (which used
  // to make "Přiblížit" fall back toward the country view).
  // Recognized city districts are more precise than the municipality center.
  const districtFallbacks=[
   {keys:['zidenice','židenice'],coord:[16.682,49.202],label:'Židenice, Brno'},
   {keys:['zizkov','žižkov'],coord:[14.466,50.087],label:'Žižkov, Praha'},
   {keys:['smichov','smíchov'],coord:[14.404,50.071],label:'Smíchov, Praha'},
   {keys:['dejvice'],coord:[14.393,50.103],label:'Dejvice, Praha'},
   {keys:['vrsovice','vršovice'],coord:[14.474,50.067],label:'Vršovice, Praha'},
   {keys:['poruba'],coord:[18.16,49.83],label:'Poruba, Ostrava'},
   {keys:['vitkovice','vítkovice'],coord:[18.27,49.81],label:'Vítkovice, Ostrava'},
   {keys:['lisen','líšeň'],coord:[16.69,49.21],label:'Líšeň, Brno'},
   {keys:['bystrc'],coord:[16.52,49.23],label:'Bystrc, Brno'},
   {keys:['kralovo pole','královo pole'],coord:[16.596,49.226],label:'Královo Pole, Brno'}
  ];
  for(const c of clubs){
   const current=venues[c.id];
   if(Array.isArray(current?.coord)&&current.locationAccuracy!=='unresolved')continue;
   const identity=norm([c.name,c.city,c.address].filter(Boolean).join(' '));
   const district=districtFallbacks.find(item=>item.keys.some(key=>identity.includes(norm(key))));
   const cityCoord=cities[c.city];
   const coord=district?.coord||cityCoord;
   if(!Array.isArray(coord)||coord.length!==2||!coord.every(Number.isFinite))continue;
   const label=district?.label||('Orientační poloha · '+(c.city||c.name));
   venues[c.id]={...(current||{}),coord:[...coord],label,approximate:true,
    locationAccuracy:'approximate',source:'https://www.openstreetmap.org/?mlat='+coord[1]+'&mlon='+coord[0]+'#map=12/'+coord[1]+'/'+coord[0]};
  }
  rebuildClubLookupIndex();
  startupPhase='závěrečné obnovení mapy a dat';
  metric('club',selected);renderDetail();updateMarkers();updatePitch();updateStadium();refresh();
  if(deferLargeMapData){
   // The map and its first markers are already visible. Load the smaller
   // biathlon/ČUS directory automatically afterwards; mobile users must not
   // need to change filters or zoom before official biathlon clubs appear.
   setTimeout(()=>loadMultisportDirectory(),900);
  }else{
   loadMultisportDirectory(multisportDirectoryPromise);
  }
 }catch(e){
  $('#mapError').hidden=false;
  const stack=e?.stack||String(e);
  $('#mapError').style.whiteSpace='pre-wrap';
  $('#mapError').style.maxWidth='min(760px, calc(100vw - 24px))';
  $('#mapError').style.maxHeight='48vh';
  $('#mapError').style.overflow='auto';
  $('#mapError').textContent='Inicializace atlasu selhala při kroku: '+startupPhase+'\n'+(e?.message||'neznámá chyba')+'\n\n'+stack;
  console.error('Atlas startup failed at '+startupPhase+':',e);
 }
}
start();

let cameraSensitivity=.8,rotationActive=false;
try{let n=Number(localStorage.getItem('cameraSensitivity'));if(n>=.25&&n<=2)cameraSensitivity=n}catch{}
function installCameraControls(){
 let canvas=map.getCanvas(),drag=null;
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse'||e.button!==2)return;
  e.preventDefault();e.stopImmediatePropagation();rotationActive=true;drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
 },true);
 canvas.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  e.preventDefault();e.stopImmediatePropagation();
  let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
  map.jumpTo({bearing:map.getBearing()+dx*.45*cameraSensitivity,pitch:Math.max(0,Math.min(75,map.getPitch()-dy*.3*cameraSensitivity))});
 },true);
 function end(e){if(!drag||e.pointerId!==drag.id)return;drag=null;rotationActive=false;canvas.style.cursor='';updatePitch();updateStadium();updateSettlement();loadFacilitiesForViewport()}
 canvas.addEventListener('pointerup',end,true);canvas.addEventListener('pointercancel',end,true);canvas.addEventListener('lostpointercapture',end,true);
}
$('#cameraBtn').onclick=()=>{
 modal('Nastavení kamery','<label class="camera-setting">Citlivost otáčení <b id="sensitivityValue">'+cameraSensitivity.toFixed(2)+'×</b><input id="sensitivity" type="range" min="0.25" max="2" step="0.05" value="'+cameraSensitivity+'"></label><p>Otáčejte a naklánějte mapu tažením pravým tlačítkem myši.</p><button class="secondary" id="resetSensitivity">Výchozí citlivost</button>');
 function set(n){cameraSensitivity=n;$('#sensitivity').value=n;$('#sensitivityValue').textContent=n.toFixed(2)+'×';try{localStorage.setItem('cameraSensitivity',String(n))}catch{}}
 $('#sensitivity').oninput=e=>set(+e.target.value);$('#resetSensitivity').onclick=()=>set(.8);
};

function focusClubOnMap(club){
 if(!club)return;
 const fromVenue=venues[club.id],fromClub=club.location;
 const coord=Array.isArray(fromVenue?.coord)&&fromVenue.locationAccuracy!=='unresolved'
  ?fromVenue.coord:Array.isArray(fromClub?.coord)?fromClub.coord:null;
 if(coord){
  const current=fromVenue?.coord?fromVenue:fromClub;
  venues[club.id]={...current,coord:[...coord],approximate:current.approximate??true,
   label:current.label||('Orientační poloha · '+(club.city||club.name))};
 }
 $('#modal').close();
 setSportFilter('all');
 // Use the normal selection path with camera movement enabled.
 select(club.id,true);
 const target=venues[club.id]?.locationAccuracy==='unresolved'?null:(venues[club.id]?.coord||club.location?.coord);
 if(!Array.isArray(target)||target.length!==2||!target.every(Number.isFinite))return;
 const fly=()=>{
  if(!map||typeof map.flyTo!=='function')return;
  try{if(map.getTerrain())map.setTerrain(null)}catch{}
  map.flyTo({
   center:target,
   zoom:(venues[club.id]||club.location)?.approximate?12:16.7,
   pitch:innerWidth<700?0:60,bearing:innerWidth<700?0:-25,
   padding:{left:innerWidth<700?0:310,right:0,top:0,bottom:0},
   duration:1800,
   essential:true
  });
 };
 // Wait for the style/source update triggered by selection and filtering.
 if(map&&typeof map.isStyleLoaded==='function'&&!map.isStyleLoaded())map.once('idle',fly);
 else fly();
}
function showSportClubDirectory(){
 const sportOptions='<option value="all">Všechny sporty</option>'+sportTypes.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.label)+'</option>').join('');
 modal('Kluby','<div class="directory-filters"><label>Sport <select id="clubDirectorySport">'+sportOptions+'</select></label><label>Hledat klub <input id="clubDirectorySearch" placeholder="Název klubu, obec nebo adresa"></label></div><div id="clubDirectoryCount"></div><div id="clubDirectoryList"></div>');
 let limit=60;
 const list=$('#clubDirectoryList');
 function filteredClubs(){
  const sport=$('#clubDirectorySport').value,q=norm($('#clubDirectorySearch').value.trim());
  return clubs.filter(c=>{
   const available=sportsForClub(c);
   if(sport!=='all'&&!available.includes(sport))return false;
   return !q||norm([c.name,c.city,c.address,c.region].filter(Boolean).join(' ')).includes(q);
  }).sort((a,b)=>a.name.localeCompare(b.name,'cs')||String(a.city||'').localeCompare(String(b.city||''),'cs'));
 }
 function draw(reset=true){
  if(reset)limit=60;
  const filtered=filteredClubs(),sport=$('#clubDirectorySport').value;
  $('#clubDirectoryCount').innerHTML='<p class="list-count">'+filtered.length.toLocaleString('cs-CZ')+' klubů'+(sport!=='all'?' · '+esc(sportConfig(sport)?.label||sport):' napříč sporty')+'</p>';
  list.innerHTML='<div class="directory-list">'+filtered.slice(0,limit).map(c=>{
   const tags=sportsForClub(c).map(id=>{const s=sportConfig(id);return s?'<small>'+esc(s.label)+'</small>':''}).join(' · ');
   const location=venues[c.id]||c.location;
   const locationLabel=location?.locationAccuracy==='unresolved'?'Poloha neuvedena':location?.facilityDerived?(location.approximate?'Orientačně přiřazené sportoviště':'Přesné sportoviště'):location?.approximate?'Orientační poloha obce':location?.coord?'Přesná poloha':'Poloha neuvedena';
   return '<button type="button" data-directory-club="'+esc(c.id)+'"><b>'+esc(c.name)+'</b><small>'+esc(c.city||c.address||'Obec neuvedena')+' · '+locationLabel+(tags?' · '+tags:'')+'</small></button>';
  }).join('')+'</div>'+(filtered.length>limit?'<button type="button" class="secondary" id="moreClubDirectory">Zobrazit další ('+(filtered.length-limit)+')</button>':'');
 }
 list.onclick=event=>{
  const more=event.target.closest('#moreClubDirectory');
  if(more){limit+=60;draw(false);return}
  const button=event.target.closest('[data-directory-club]');
  if(button)focusClubOnMap(lookup(button.dataset.directoryClub));
 };
 $('#clubDirectorySport').onchange=()=>draw();
 $('#clubDirectorySearch').oninput=()=>draw();
 draw();
}
function showFacrDirectory(){
 let entries=Object.values(facrCatalog),regions=[...new Set(entries.map(c=>c.org))].sort((a,b)=>a.localeCompare(b,'cs'));
 const directorySportOptions=['football','hockey','basketball',...atlasDirectorySportIds].map(id=>{const s=sportConfig(id);return s?'<option value="'+esc(id)+'">'+esc(s.label)+'</option>':''}).join('');
 modal('Soutěže','<div class="directory-filters"><label>Sport <select id="facrSport">'+directorySportOptions+'</select></label><div id="facrFootballFilters"><label>Oblast <select id="facrRegion"><option value="">Celé Česko</option>'+regions.map(r=>'<option>'+esc(r)+'</option>').join('')+'</select></label><label>Kategorie <select id="facrType"><option value="men">Muži</option><option value="women">Ženy</option><option value="youth">Mládež</option><option value="all">Všechny</option></select></label><label>Hledat <input id="facrSearch" placeholder="Název soutěže nebo oblast"></label></div><div id="facrBasketballFilters" hidden><label>Kategorie <select id="facrBasketballType"><option value="all">Všechny</option><option value="men">Muži</option><option value="women">Ženy</option><option value="youth">Mládež</option></select></label><label>Hledat <input id="facrBasketballSearch" placeholder="Název soutěže, tým nebo fáze"></label></div><div id="facrOtherFilters" hidden><label>Hledat klub <input id="facrOtherSearch" placeholder="Název klubu nebo obec"></label></div></div><p id="facrIntro">Fotbalové soutěže podle veřejného přehledu FAČR. Údaje jednotlivých soutěží se načítají při otevření.</p><div id="facrList"></div>');
 let limit=60;
 function draw(){
  const sport=$('#facrSport').value;
  $('#facrFootballFilters').hidden=sport!=='football';$('#facrBasketballFilters').hidden=sport!=='basketball';$('#facrOtherFilters').hidden=!atlasDirectorySportIds.has(sport);
  if(sport==='basketball'){
   $('#facrIntro').textContent='Basketbalové soutěže podle oficiálního exportu ČBF · sezóna 2026/27. Zobrazené jsou soutěžní fáze s připravenou tabulkou nebo rozpisem.';
   if(!basketballCompetitionIndex){
    $('#facrList').innerHTML='<p>Načítám soutěže ČBF…</p>';
    loadBasketballCompetitionIndex().then(()=>{if($('#modal').open&&$('#facrSport')?.value==='basketball')draw()}).catch(error=>{if($('#modal').open&&$('#facrSport')?.value==='basketball')$('#facrList').innerHTML='<p class="multisport-note">Soutěže ČBF se nepodařilo načíst: '+esc(error.message)+'</p>'});return;
   }
   const category=$('#facrBasketballType').value,q=norm($('#facrBasketballSearch').value.trim());
   const matches=(basketballCompetitionIndex.competitions||[]).filter(item=>basketballCategoryMatches(item,category)&&(!q||norm([item.division,item.league,item.category,item.phase,(item.teamNames||[]).join(' ')].join(' ')).includes(q)));
   matches.sort((a,b)=>String(a.division||'').localeCompare(String(b.division||''),'cs',{numeric:true})||String(a.phase||'').localeCompare(String(b.phase||''),'cs'));
   $('#facrList').innerHTML='<p>'+matches.length+' napojených soutěžních fází</p><div class="directory-list">'+matches.slice(0,limit).map(item=>'<button data-basketball-phase="'+esc(item.id)+'"><b>'+esc(item.division||item.league||'Basketbalová soutěž')+'</b><small>'+esc([item.category,item.phase].filter(Boolean).join(' · '))+' · '+esc(item.teamCount||0)+' týmů</small></button>').join('')+'</div>'+(matches.length>limit?'<button id="moreFacr" class="secondary">Zobrazit další</button>':'');
   $$('[data-basketball-phase]').forEach(button=>button.onclick=()=>showBasketballCompetition(button.dataset.basketballPhase,null,'facr'));
   if($('#moreFacr'))$('#moreFacr').onclick=()=>{limit+=60;draw()};return;
  }
  if(sport==='hockey'){
   $('#facrIntro').textContent='Vyberte hokejovou soutěž. Tabulky, odehrané výsledky i nadcházející zápasy se načítají z Českého hokeje.';
   let hockey=[['H1','Tipsport extraliga'],['H2','Maxa liga · 1. hokejová liga'],['H3','2. hokejová liga']];
   $('#facrList').innerHTML='<p>3 celostátní hokejové soutěže</p><div class="directory-list">'+hockey.map(([id,name])=>'<button data-hockeyleague="'+id+'"><b>'+esc(name)+'</b><small>Muži · Český hokej · sezóna 2026/27</small></button>').join('')+'</div>';
   $$('[data-hockeyleague]').forEach(b=>b.onclick=()=>showLeague(b.dataset.hockeyleague));return;
  }
  if(atlasDirectorySportIds.has(sport)){
   const info=sportConfig(sport),q=norm($('#facrOtherSearch').value.trim());
   const clubsForSport=clubs.filter(c=>sportsForClub(c).includes(sport)&&(!q||norm(c.name+' '+c.city+' '+c.address).includes(q))).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
   const portal=info?.competitionUrl||info?.federationUrl;
   $('#facrIntro').textContent=info.label+' · klubový adresář ČUS. Aktuální soutěžní systém a případné tabulky otevřete u oficiálního svazu.';
   $('#facrList').innerHTML='<p>'+clubsForSport.length+' klubů v evidenci</p>'+(portal?'<p><a href="'+esc(portal)+'" target="_blank" rel="noopener">Oficiální soutěže a výsledky ↗</a></p>':'')+'<div class="directory-list">'+clubsForSport.slice(0,limit).map(c=>'<button data-sport-club="'+esc(c.id)+'"><b>'+esc(c.name)+'</b><small>'+esc(c.city||c.address||'Obec neuvedena')+'</small></button>').join('')+'</div>'+(clubsForSport.length>limit?'<button id="moreFacr" class="secondary">Zobrazit další</button>':'');
   $('[data-sport-club]').forEach(b=>b.onclick=()=>{$('#modal').close();select(b.dataset.sportClub)});
   if($('#moreFacr'))$('#moreFacr').onclick=()=>{limit+=60;draw()};return;
  }
  $('#facrIntro').textContent='Fotbalové soutěže podle veřejného přehledu FAČR. Údaje jednotlivých soutěží se načítají při otevření.';
  let region=$('#facrRegion').value,type=$('#facrType').value,q=norm($('#facrSearch').value.trim());
  let matches=entries.filter(c=>(!region||c.org===region)&&(!q||norm(c.name+' '+c.org).includes(q))&&(type==='all'||type==='men'&&c.type.startsWith('Muži')||type==='women'&&c.type.startsWith('Ženy')||type==='youth'&&/Dorost|Žáci|Přípravka/i.test(c.type)));
  $('#facrList').innerHTML='<p>'+matches.length+' soutěží</p><div class="directory-list">'+matches.slice(0,limit).map(c=>'<button data-facr="'+esc(c.id)+'"><b>'+esc(c.name)+'</b><small>'+esc(c.org)+' · '+esc(c.type)+'</small></button>').join('')+'</div>'+(matches.length>limit?'<button id="moreFacr" class="secondary">Zobrazit další</button>':'');
  $$('[data-facr]').forEach(b=>b.onclick=()=>showFacrLeague(b.dataset.facr));if($('#moreFacr'))$('#moreFacr').onclick=()=>{limit+=60;draw()};
 }
 $('#facrSport').onchange=()=>{limit=60;draw()};
 for(let id of ['facrRegion','facrType','facrSearch','facrBasketballType','facrBasketballSearch','facrOtherSearch'])$('#'+id).oninput=()=>{limit=60;draw()};
 draw();
}
function showFacrLeague(id){
 let c=facrCatalog[id];if(!c)return;
 modal(c.name,'');
 function draw(){
  if(!$('#modal').open||$('#modalTitle').textContent!==c.name)return;
  let d=facrFeed[id],indexed=clubs.filter(x=>x.facr&&x.leagues?.includes(id)),rows=d?.rows||[];
  let list=rows.length?rows.map(r=>({name:r.name,id:r.clubId,rank:r.rank,points:r.points})):indexed.map(x=>({name:x.name,id:x.id}));
  $('#modalBody').innerHTML='<button class="secondary" id="backFacr">← Rozcestník FAČR</button><p>'+esc(c.org)+' · '+esc(c.type)+'</p>'+
   (!d||d.pending?'<p>Načítám údaje FAČR…</p>':d.error?'<p>Aktuální tabulka a zápasy nejsou z FAČR dostupné. Zobrazený seznam může být neúplný.</p>':'')+
   (list.length?'<div class="directory-list">'+list.map(x=>'<button '+(x.id?'data-club="'+esc(x.id)+'"':'disabled')+'><b>'+(x.rank?x.rank+'. ':'')+esc(x.name)+'</b><small>'+(x.points!=null?esc(x.points)+' bodů':'Klub z dostupného seznamu')+'</small></button>').join('')+'</div>':'<p>Seznam klubů zatím není k dispozici.</p>')+
   '<p><a href="'+esc(c.url)+'" target="_blank" rel="noopener">Oficiální rozpis FAČR ↗</a> · <a href="'+esc(c.table)+'" target="_blank" rel="noopener">Oficiální tabulka ↗</a></p>';
  $('#backFacr').onclick=showFacrDirectory;
  $$('[data-club]').forEach(b=>b.onclick=()=>{
   let item=lookup(b.dataset.club),r=rows.find(x=>x.clubId===b.dataset.club);
   if(!item&&r){item={id:r.clubId,name:r.name,sport:'football',facr:true,league:id,leagues:[id],website:c.url,city:'',venue:''};clubs.push(item)}
   if(item){item.league=id;if(!item.officialWebsite)item.website=c.url;$('#modal').close();select(item.id)}
  });
 }
 const request=loadFacr(id);draw();request.then(draw);
}
$('#facrBtn').onclick=showSportClubDirectory;

const districts={
 'Jihočeský kraj':'České Budějovice|Český Krumlov|Jindřichův Hradec|Písek|Prachatice|Strakonice|Tábor',
 'Jihomoravský kraj':'Blansko|Brno - město|Brno - venkov|Břeclav|Hodonín|Vyškov|Znojmo',
 'Karlovarský kraj':'Cheb|Karlovy Vary|Sokolov',
 'Královéhradecký kraj':'Hradec Králové|Jičín|Náchod|Rychnov nad Kněžnou|Trutnov',
 'Liberecký kraj':'Česká Lípa|Jablonec nad Nisou|Liberec|Semily',
 'Moravskoslezský kraj':'Bruntál|Frýdek-Místek|Karviná|Nový Jičín|Opava|Ostrava - město',
 'Olomoucký kraj':'Jeseník|Olomouc|Prostějov|Přerov|Šumperk',
 'Pardubický kraj':'Česká Třebová|Chrudim|Pardubice|Svitavy|Ústí nad Orlicí',
 'Plzeňský kraj':'Domažlice|Klatovy|Plzeň - město|Plzeň - jih|Plzeň - sever|Rokycany|Tachov',
 'Praha':'Hl. město Praha',
 'Středočeský kraj':'Benešov|Beroun|Kladno|Kolín|Kutná Hora|Mělník|Mladá Boleslav|Nymburk|Praha - východ|Praha - západ|Příbram|Rakovník',
 'Ústecký kraj':'Děčín|Chomutov|Litoměřice|Louny|Most|Teplice|Ústí nad Labem',
 'Vysočina kraj':'Havlíčkův Brod|Jihlava|Pelhřimov|Třebíč|Žďár nad Sázavou',
 'Zlínský kraj':'Kroměříž|Uherské Hradiště|Vsetín|Zlín'
};
const regionOf=org=>Object.entries(districts).find(([r,d])=>r===org||d.split('|').some(x=>norm(x)===norm(org)))?.[0]||'';
function scopeOf(c){
 if(/ČFL|MSFL|Divize|(?:^|\s)[12]\.\s*liga/i.test(c.type)||/Řídící komise|Fotbalová asociace/i.test(c.org))return 'national';
 if(/Okresní|[34]\.\s*třída/i.test(c.type)||!c.org.includes('kraj')&&c.org!=='Hl. město Praha'&&regionOf(c.org))return 'district';
 return 'regional';
}
function showCompetitionExplorer(){
 let entries=Object.values(facrCatalog);
 const directorySportOptions=['football','hockey','basketball',...atlasDirectorySportIds].map(id=>{const s=sportConfig(id);return s?'<option value="'+esc(id)+'">'+esc(s.label)+'</option>':''}).join('');
 modal('Tabulky a soutěže','<div class="explorer-intro">Vyberte sport. U napojených soutěží zobrazíme tabulku a rozpis; u ostatních přejdete na oficiální svaz a klubový adresář.</div><div class="directory-filters explorer-filters"><label>Úroveň<select id="scope"><option value="national">Celorepublikové</option><option value="regional">Krajské</option><option value="district">Okresní</option><option value="all">Všechny</option></select></label><label>Sport<select id="sportScope">'+directorySportOptions+'</select></label><label>Kategorie<select id="categoryScope"><option value="men">Muži</option><option value="women">Ženy</option><option value="youth">Mládež</option><option value="all">Všechny</option></select></label><label>Kraj<select id="regionScope"><option value="">Všechny kraje</option>'+Object.keys(districts).map(r=>'<option>'+esc(r)+'</option>').join('')+'</select></label><label>Okres<select id="districtScope"></select></label><label>Hledat<input id="competitionSearch" placeholder="Název, kraj nebo okres"></label></div><div id="competitionList"></div>');
 let limit=50;
 function draw(reset=true){
  if(reset)limit=50;
  let scope=$('#scope').value,sport=$('#sportScope').value,cat=$('#categoryScope').value,region=$('#regionScope').value,q=norm($('#competitionSearch').value.trim()),old=$('#districtScope').value;
  const isBasketball=sport==='basketball',isDirectorySport=atlasDirectorySportIds.has(sport);
  $('#scope').closest('label').hidden=isBasketball||isDirectorySport;$('#regionScope').closest('label').hidden=isBasketball||isDirectorySport;$('#districtScope').closest('label').hidden=isBasketball||isDirectorySport;
  if(isBasketball){
   $('#districtScope').disabled=true;
   if(!basketballCompetitionIndex){
    $('#competitionList').innerHTML='<p>Načítám basketbalové soutěže ČBF…</p>';
    loadBasketballCompetitionIndex().then(()=>{if($('#modal').open&&$('#sportScope')?.value==='basketball')draw(false)}).catch(error=>{if($('#modal').open&&$('#sportScope')?.value==='basketball')$('#competitionList').innerHTML='<p class="multisport-note">Soutěže ČBF se nepodařilo načíst: '+esc(error.message)+'</p>'});return;
   }
   const matches=(basketballCompetitionIndex.competitions||[]).filter(item=>basketballCategoryMatches(item,cat)&&(!q||norm([item.division,item.league,item.category,item.phase,(item.teamNames||[]).join(' ')].join(' ')).includes(q)));
   matches.sort((a,b)=>String(a.division||'').localeCompare(String(b.division||''),'cs',{numeric:true})||String(a.phase||'').localeCompare(String(b.phase||''),'cs'));
   $('#competitionList').innerHTML='<p class="list-count">'+matches.length+' basketbalových soutěžních fází</p><div class="directory-list">'+matches.slice(0,limit).map(item=>'<button data-basketball-phase="'+esc(item.id)+'"><b>'+esc(item.division||item.league||'Basketbalová soutěž')+'</b><small>'+esc([item.category,item.phase].filter(Boolean).join(' · '))+' · '+esc(item.teamCount||0)+' týmů</small></button>').join('')+'</div>'+(matches.length>limit?'<button class="secondary" id="moreCompetition">Zobrazit další</button>':'');
   $$('[data-basketball-phase]').forEach(button=>button.onclick=()=>showBasketballCompetition(button.dataset.basketballPhase,null,'explorer'));
   if($('#moreCompetition'))$('#moreCompetition').onclick=()=>{limit+=50;draw(false)};return;
  }
  if(isDirectorySport){
   const info=sportConfig(sport),clubsForSport=clubs.filter(c=>sportsForClub(c).includes(sport)&&(!q||norm(c.name+' '+c.city+' '+c.address).includes(q))).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
   const portal=info?.competitionUrl||info?.federationUrl;
   $('#categoryScope').closest('label').hidden=true;
   $('#competitionList').innerHTML='<p class="list-count">'+clubsForSport.length+' klubů v evidenci ČUS · '+esc(info?.label||sport)+'</p>'+(portal?'<p><a href="'+esc(portal)+'" target="_blank" rel="noopener">Oficiální soutěže a výsledky ↗</a></p>':'')+'<div class="directory-list">'+clubsForSport.slice(0,limit).map(c=>'<button data-sport-club="'+esc(c.id)+'"><b>'+esc(c.name)+'</b><small>'+esc(c.city||c.address||'Obec neuvedena')+'</small></button>').join('')+'</div>'+(clubsForSport.length>limit?'<button class="secondary" id="moreCompetition">Zobrazit další</button>':'');
   $('[data-sport-club]').forEach(b=>b.onclick=()=>{$('#modal').close();select(b.dataset.sportClub)});
   if($('#moreCompetition'))$('#moreCompetition').onclick=()=>{limit+=50;draw(false)};return;
  }
  $('#categoryScope').closest('label').hidden=false;$('#scope').closest('label').hidden=false;$('#regionScope').closest('label').hidden=false;$('#districtScope').closest('label').hidden=false;
  let ds=region?(districts[region]||'').split('|').filter(Boolean):[];
  $('#districtScope').innerHTML='<option value="">Všechny okresy</option>'+ds.map(d=>'<option '+(d===old?'selected':'')+'>'+esc(d)+'</option>').join('');
  $('#districtScope').disabled=!region||scope==='national';
  let district=$('#districtScope').value;
  let pro=Object.entries(leagues).filter(([id])=>/^[FH][123]$/.test(id)).map(([id,name])=>({id,name,org:'Celá ČR',type:'Muži',sport:id[0]==='F'?'football':'hockey',scope:'national',pro:true}));
  let all=[...pro,...entries.map(c=>({...c,sport:'football',scope:scopeOf(c)}))];
  let matches=all.filter(c=>(scope==='all'||c.scope===scope)&&(sport==='all'||c.sport===sport)&&
   (cat==='all'||cat==='men'&&c.type.startsWith('Muži')||cat==='women'&&c.type.startsWith('Ženy')||cat==='youth'&&/Dorost|Žáci|Přípravka/i.test(c.type))&&
   (!region||c.scope!=='national'&&regionOf(c.org)===region)&&(!district||c.org===district)&&(!q||norm(c.name+' '+c.org+' '+c.type+' '+(regionOf(c.org)||'')).includes(q)));
  let labels={national:'Celorepublikové',regional:'Krajské',district:'Okresní'};
  matches.sort((a,b)=>['national','regional','district'].indexOf(a.scope)-['national','regional','district'].indexOf(b.scope)||a.org.localeCompare(b.org,'cs')||a.name.localeCompare(b.name,'cs',{numeric:true}));
  $('#competitionList').innerHTML='<p class="list-count">'+matches.length+' soutěží</p><div class="directory-list">'+matches.slice(0,limit).map(c=>'<button data-competition="'+esc(c.id)+'" data-pro="'+!!c.pro+'"><b>'+esc(c.name)+'</b><small>'+esc(labels[c.scope]+' · '+c.org+(regionOf(c.org)&&c.scope==='district'?' · '+regionOf(c.org):''))+'</small></button>').join('')+'</div>'+(matches.length>limit?'<button class="secondary" id="moreCompetition">Zobrazit další</button>':'');
  $$('[data-competition]').forEach(b=>b.onclick=()=>b.dataset.pro==='true'?showLeague(b.dataset.competition):showCompetitionTable(b.dataset.competition));
  if($('#moreCompetition'))$('#moreCompetition').onclick=()=>{limit+=50;draw(false)};
 }
 for(let id of ['scope','sportScope','categoryScope','regionScope','districtScope'])$('#'+id).onchange=()=>{if(id==='regionScope')$('#districtScope').value='';draw()};
 $('#competitionSearch').oninput=()=>draw();draw();
}
function showCompetitionTable(id,focusClubId=null){
 let c=facrCatalog[id];if(!c)return;
 modal(c.name,'');
 function draw(){
  if(!$('#modal').open||$('#modalTitle').textContent!==c.name)return;
  let d=facrFeed[id],rows=d?.rows||[];
  $('#modalBody').innerHTML=(focusClubId?'':'<button class="secondary" id="backCompetition">← Rozcestník soutěží</button>')+'<p>'+esc(c.org+' · '+c.type)+'</p>'+
  (!d||d.pending?'<p>Načítám tabulku…</p>':d.error?'<p>FAČR nyní neposkytla dostupnou tabulku. Otevřete oficiální zdroj.</p>':'')+
  (rows.length?'<div class="table-wrap"><table class="standings"><thead><tr><th>Pořadí</th><th>Klub</th><th>Z</th><th>Skóre</th><th>B</th></tr></thead><tbody>'+rows.map(r=>'<tr'+(focusClubId&&(r.clubId===focusClubId||lookup(focusClubId)?.aliases?.includes(r.clubId)||clubKey(r.name)===clubKey(lookup(focusClubId)?.name))?' class="focus-team"':'')+'><td>'+esc(r.rank)+'</td><td>'+(r.clubId?'<button data-team="'+esc(r.clubId)+'">'+esc(r.name)+'</button>':esc(r.name))+'</td><td>'+esc(r.played)+'</td><td>'+esc(r.stats?.score||'–')+'</td><td>'+esc(r.points)+'</td></tr>').join('')+'</tbody></table></div>':'')+
  '<p><a href="'+esc(c.table)+'" target="_blank" rel="noopener">Oficiální tabulka FAČR ↗</a> · <a href="'+esc(c.url)+'" target="_blank" rel="noopener">Rozpis a výsledky ↗</a></p>';
  if(!focusClubId)$('#backCompetition').onclick=showCompetitionExplorer;
  $$('[data-team]').forEach(b=>b.onclick=()=>{let x=lookup(b.dataset.team);if(x){if(x.facr)x.league=id;$('#modal').close();select(x.id)}});
 }
 const request=loadFacr(id);draw();request.then(draw);
}
function showClubCompetition(c){
 let hint=c.competitionHint||'',known=(c.leagues||[]).map(id=>facrCatalog[id]).filter(Boolean);
 let inferred=known.length?known:suggestCompetitions(hint);
 let choices=[...new Map(inferred.map(x=>[x.id,x])).values()];
 modal('Najít soutěž · '+c.name,'<p>'+(known.length?'Soutěže propojené s klubem podle evidence FAČR.':'Návrhy podle dostupných údajů; správnost ověřte v oficiální tabulce.')+'</p>'+
 (choices.length?'<div class="directory-list">'+choices.map(x=>'<button data-choice="'+esc(x.id)+'"><b>'+esc(x.name)+'</b><small>'+esc(x.org+' · '+x.type)+'</small></button>').join('')+'</div>':'<p>Automatické přiřazení zatím není ověřeno. Vyhledejte klub v oficiálním rozcestníku FAČR.</p>')+
 '<p><a href="https://www.fotbal.cz/souteze" target="_blank" rel="noopener">Oficiální rozcestník soutěží FAČR ↗</a></p>'+
 '<button class="secondary" id="openExplorer">Otevřít celý rozcestník atlasu</button>');
 $$('[data-choice]').forEach(b=>b.onclick=()=>showCompetitionTable(b.dataset.choice));$('#openExplorer').onclick=showCompetitionExplorer;
}
function suggestCompetitions(hint){
 let h=norm(hint),org=Object.keys(districts).flatMap(r=>[r,...districts[r].split('|')]).sort((a,b)=>b.length-a.length).find(o=>h.includes(norm(o)));
 if(!org)return [];
 let level=null;
 if(/\b5\s*\.?\s*liga\b/.test(h)||/krajsky prebor/.test(h))level=5;
 else if(/\b6\s*\.?\s*liga\b/.test(h)||/1\s*\.?\s*a\s*\.?\s*tr|i\s*\.?\s*a\s*\.?\s*tr/.test(h))level=6;
 else if(/\b7\s*\.?\s*liga\b/.test(h)||/1\s*\.?\s*b\s*\.?\s*tr|i\s*\.?\s*b\s*\.?\s*tr/.test(h))level=7;
 else if(/\b8\s*\.?\s*liga\b/.test(h)||/okresni prebor/.test(h))level=8;
 else if(/\b9\s*\.?\s*liga\b/.test(h)||/2\s*\.?\s*tr|ii\s*\.?\s*tr/.test(h))level=9;
 else if(/\b10\s*\.?\s*liga\b/.test(h)||/3\s*\.?\s*tr|iii\s*\.?\s*tr/.test(h))level=10;
 else if(/4\s*\.?\s*tr|iv\s*\.?\s*tr/.test(h))level=11;
 if(!level)return [];
 const group=h.match(/sk(?:upina)?\s*\.?\s*([a-z])/i)?.[1]?.toUpperCase();
 return Object.values(facrCatalog).filter(c=>{
  if(norm(c.org)!==norm(org))return false;
  const name=norm(c.name),type=norm(c.type);
  const number=Number(name.match(/^(\d+)/)?.[1]||0);
  if(number!==level)return false;
  if(group&&!new RegExp('(?:sk\\\\.?\\s*'+group+'\\\b|skupina\\s*'+group+'\\\b)','i').test(c.name+' '+c.type))return false;
  return true;
 });
}
$('#leagueBtn').onclick=showCompetitionExplorer;
$('#contactBtn').onclick=()=>modal('Podpora a kontakt','<div class="contact-card"><b>Sportovní atlas</b><p>Poznatky, návrhy na zlepšení a stížnosti můžete poslat na</p><a href="mailto:sportovniatlas@seznam.cz?subject=Sportovní%20atlas">sportovniatlas@seznam.cz</a></div><section class="support-card"><div class="support-card-heading"><span>♥</span><div><b>Podpořit Sportovní atlas</b><small>Pomozte nám atlas dál rozvíjet.</small></div></div>'+(PAYPAL_ME_URL?'<a class="support-paypal" href="'+esc(PAYPAL_ME_URL)+'" target="_blank" rel="noopener">Podpořit přes PayPal ↗</a><img class="support-qr" alt="QR kód pro podporu přes PayPal" src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data='+encodeURIComponent(PAYPAL_ME_URL)+'"><div class="support-instructions"><h3>★ Jak získat status Profesionál</h3><p class="support-intro">Status získáš po splnění těchto podmínek:</p><ol><li><b>Měj založený profil</b> ve Sportovním atlasu.</li><li>Pošli přes PayPal alespoň <b>50 Kč</b>.</li><li>Do poznámky k platbě napiš <b>e-mail, kterým se přihlašuješ do atlasu</b>. Podle něj platbu přiřadíme k tvému profilu.</li></ol><p class="support-note"><b>Status přidělujeme ručně</b> po ověření skutečně přijaté platby v Kč. Může to chvíli trvat. Pokud ho nezískáš do <b>48 hodin</b>, napiš nám na <a href="mailto:sportovniatlas@seznam.cz">sportovniatlas@seznam.cz</a>. Děkujeme za trpělivost!</p></div>':'<p class="support-note">Platební odkaz zatím není aktivní.</p>')+'</section><p class="support-level-note">Aktivita v atlasu přináší body. Finanční podpora je samostatná cesta k úrovni Profesionál.</p>');

