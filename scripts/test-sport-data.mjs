import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extractClubMedia, clubWebProfile } from '../club-web.mjs';

const readJson = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const clubs = await readJson('supplemental-clubs.json');
const facilities = await readJson('sport-facilities.json');
const facilityMeta = await readJson('sport-facilities-meta.json');
const directory = await readJson('facr-clubs.json');
const footballMap = await readJson('football-map.json');
const catalog = await readJson('facr-catalog.json');
const sports = await readJson('sports.json');
const multisportClubs = await readJson('multisport-clubs.json');
const multisportMeta = await readJson('multisport-meta.json');
const basketballData = await readJson('basketball-data.json');
const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const facilityLoaderStart = appSource.indexOf('async function loadSportFacilities(recordsPromise=null){');
const facilityLoaderEnd = appSource.indexOf('async function loadMultisportDirectory(recordsPromise=null){', facilityLoaderStart);
assert(facilityLoaderStart >= 0 && facilityLoaderEnd > facilityLoaderStart, 'Sport facility loader must remain present');
assert(appSource.slice(facilityLoaderStart, facilityLoaderEnd).includes("startupPhase='propojování klubů se sportovišti'"), 'Facility hydration must update the module-scoped startup diagnostics while linking clubs');
assert(appSource.includes("let startupPhase='načítání základních dat',stateWarmupTimer=null"), 'Startup phase diagnostics used by async hydration must be defined in module scope');
const { clubs: baseClubs, cities: baseCities } = await import('../data.js');
const baseVenues = await readJson('venues.json');
const facilitySyncSource = await readFile(new URL('./sync-sport-facilities-osm.mjs', import.meta.url), 'utf8');
const clubSyncSource = await readFile(new URL('./sync-multisport-directory.mjs', import.meta.url), 'utf8');
const biathlonSyncSource = await readFile(new URL('./sync-biathlon-clubs.mjs', import.meta.url), 'utf8');
const clubWebSource = await readFile(new URL('../club-web.mjs', import.meta.url), 'utf8');

assert(Array.isArray(clubs), 'supplemental-clubs.json must be an array');
const activeHockeyTeams = baseClubs.filter(club => club.sport === 'hockey');
assert(activeHockeyTeams.length === 56, 'The map directory must retain all 56 active H1/H2/H3 hockey teams');
assert(activeHockeyTeams.every(club => Array.isArray(baseVenues[club.id]?.coord) && !baseVenues[club.id]?.approximate), 'Every active H1/H2/H3 hockey club must have a precise rink coordinate, not a city-centre fallback');
const hockeyFacilityIds = activeHockeyTeams.map(club => baseVenues[club.id]?.facilityId).filter(Boolean);
const facilityIds = new Set(facilities.map(facility => facility.id));
assert(hockeyFacilityIds.every(id => facilityIds.has(id)), 'Every curated hockey rink link must resolve to a real OSM facility record');
assert(baseVenues['club-49']?.facilityId === 'osm-way-58252878' && Math.abs(baseVenues['club-49'].coord[0] - 15.8038393) < 0.0001, 'Dynamo Pardubice B must be located at its Chrudim home rink, not enteria arena');
assert(baseVenues['club-80']?.facilityId === baseVenues['club-84']?.facilityId, 'Both Prostějov hockey clubs must share the same winter stadium');
assert(appSource.includes("venues[club.id]?.facilityId") && appSource.includes('hockeyFacilityIsLocal') && appSource.includes('distance(clubCoord,facility.coord)<=15000'), 'Curated hockey rink links must be applied and hockey name/ID matches must be geographically checked');
assert(appSource.includes("new Set(['osm-way-57392317|cus-3602244','osm-way-52213600|cus-3602244'])"), 'Both Nový Jičín rinks must reject the unrelated Nový Bydžov club link');
assert(appSource.includes("const additionalHockeyFacilityIds={") && appSource.includes("'cus-3509121':'osm-way-85425116'") && appSource.includes("'cus-3109974':'osm-way-16277279'") && appSource.includes("'cus-3812422':'osm-way-52213600'") && appSource.includes("'cus-3813780':'osm-way-38597651'") && appSource.includes("'cus-3503077':'osm-way-187865333'") && appSource.includes("'cus-3505039':'osm-node-2080175675'") && appSource.includes("'cus-3209071':'osm-way-181169806'"), 'Additional exact-address ČUS hockey clubs must map to their matching local rink');
assert(appSource.includes("facility.classificationMethod='curated-hockey-rink'") && appSource.includes("confidenceType==='curated-hockey-home-rink'"), 'Curated hockey rink details must identify ice hockey and its verified club relationship');
assert(appSource.includes("for(let c of clubs.filter(x=>x.sport==='hockey'))"), 'An approximate city fallback must remain available if a future hockey club lacks a precise rink coordinate');
assert(Array.isArray(facilities), 'sport-facilities.json must be an array');
assert(facilityMeta.facilities === facilities.length, 'Sport facility metadata count must match the facility dataset');
assert(facilityMeta.classified + facilityMeta.unclassified === facilities.length, 'Classified and unclassified facilities must cover the entire dataset');
assert(facilitySyncSource.includes("'osm-name-hint'"), 'Facility classifier must support cautious name-based sport identification');
assert(Object.values(facilityMeta.bySport || {}).reduce((sum, count) => sum + count, 0) >= facilities.length, 'Per-sport facility counts must cover the entire dataset');
assert(Array.isArray(sports) && sports.length >= 30, 'The multisport catalogue must contain at least 30 sports');
assert(Array.isArray(multisportClubs), 'multisport-clubs.json must be an array');
assert(new Set(sports.map(s => s.id)).size === sports.length, 'Sport IDs must be unique');
const sportIds = new Set(sports.map(s => s.id));
for (const required of ['martial-arts','dance','motorsport','water-sports','dog-sports','shooting','aviation-sports','curling','disc-golf','billiards','darts','boules','aikido','kickboxing','muaythai','taekwondo','wushu','jitsu','wrestling','field-hockey','korfball','lacrosse','minigolf','cheerleading','racketlon','ricochet','speed-skating','powerlifting','weightlifting','automotive-sport','water-skiing','water-motor','underwater-sports','wakeboarding','flying-disc','metana','fire-sport','obstacle-sport','tug-of-war','teqball','tchoukball','dodgeball','aerobics','armwrestling','bandy','bobsleigh','boccia','crossminton','footgolf','chanbara','jump-rope','scootering']) assert(sportIds.has(required), 'Missing extended sport category: ' + required);
for (const sport of sports) {
  assert(sport.id && sport.label && /^#[0-9a-f]{6}$/i.test(sport.color), 'Every sport needs an ID, label and valid marker color');
  assert(['league','events','directory'].includes(sport.mode), 'Unknown mode for sport ' + sport.id);
  if (sport.cusSportLabel) assert(typeof sport.cusSportLabel === 'string' && sport.cusSportLabel.length > 0, 'ČUS official label must be non-empty: ' + sport.id);
}
assert(clubs.some(c => c.id === 'supp-sk-ricany' && c.name === 'SK Říčany'), 'SK Říčany must be in the supplemental club directory');
assert(footballMap.clubs.some(c => c.match === 'supp-sk-ricany' && Number(c.pitch) === 1602), 'SK Říčany must be linked to its mapped football pitch');
assert(footballMap.clubs.length >= 1500, 'The national football map must retain its broad lower-league club directory');
assert(footballMap.clubs.every(c => Array.isArray(c.seat) && c.seat.length === 2 && c.seat.every(Number.isFinite)), 'Every mapped football club must retain a fallback seat coordinate');
assert(appSource.includes('Array.isArray(entry.seat)'), 'Football clubs without a linked pitch must still use their mapped seat coordinate');
assert(appSource.includes("clusterMaxZoom:10,promoteId:'id'") && appSource.includes("id:'venue-clusters'") && appSource.includes("id:'sport-facility-dot'") && appSource.includes("const zoom=map.getZoom(),showFacilities=zoom>=7.5") && appSource.includes('facilitiesInBounds(bounds,pad)'), 'Club and facility markers must cluster from the initial Czechia view and remain limited to the visible map area');
assert(appSource.includes("'circle-stroke-color':['case',['boolean',['get','linked'],false],'#d94b45'") && appSource.includes("'circle-stroke-width':['case',['boolean',['get','linked'],false],1.8,0]"), 'Linked facilities must have a red circular outline; unlinked facilities must have no outline');
assert(!appSource.includes('sport-facility-unlinked') && !appSource.includes("'text-field':'■'"), 'All sport facilities must use circular markers, never square glyph markers');
assert(appSource.includes('sportColorExpression()'), 'Map markers must use the selected sport colour');
assert(multisportClubs.filter(c => (c.sports || [c.sport]).includes('football')).length >= 3000, 'The extended directory must retain lower-league football clubs');

const knownClubs = new Set([...Object.keys(directory), ...clubs.map(c => c.id), ...multisportClubs.map(c => c.id), ...multisportClubs.map(c => c.biathlonEvidenceId).filter(Boolean), ...(footballMap.clubs || []).map(c => c.id)].filter(Boolean).map(String));
const brodekClub = multisportClubs.find(c => c.id === 'cus-3709014');
assert(brodekClub, 'TJ Sokol Brodek u Prostějova must exist in the ČUS directory');
const brodekGround = facilities.find(f => f.sport === 'football' && Array.isArray(f.coord) &&
  Math.abs(f.coord[0] - 17.08624) < 0.003 && Math.abs(f.coord[1] - 49.37059) < 0.003);
assert(brodekGround, 'Brodek u Prostějova football ground must be present in the facility dataset');
assert([...(brodekGround.clubIds || []), brodekGround.clubId].includes(brodekClub.id),
  'Brodek u Prostějova football ground must link to TJ Sokol Brodek u Prostějova');
const multisportIds = new Set();
for (const club of multisportClubs) {
  assert(club.id && club.name && Array.isArray(club.sports) && club.sports.length, 'Every ČUS club needs an ID, name and at least one sport');
  assert(!multisportIds.has(club.id), 'Duplicate ČUS club ID ' + club.id);
  multisportIds.add(club.id);
  assert(sportIds.has(club.sport), 'Unknown primary sport for ' + club.id);
  for (const sport of club.sports) assert(sportIds.has(sport), 'Unknown sport ' + sport + ' for ' + club.id);
  if (club.location?.coord) {
    const [lon,lat] = club.location.coord;
    assert(Number.isFinite(lon) && lon >= -180 && lon <= 180, 'Invalid ČUS longitude for ' + club.id);
    assert(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Invalid ČUS latitude for ' + club.id);
    assert(club.location.approximate === true, 'Municipality-centroid coordinates must be marked approximate');
  }
  if(club.biathlonEvidenceId){
    assert(club.profileUrl?.startsWith('https://www.biatlon.cz/o-svazu/kluby'), 'Evidence biathlon club needs its official federation profile link');
    assert(club.sourceUrl === 'https://evidence.biatlon.cz/' && club.biathlonEvidenceStatus === 'ACTIVE', 'Biathlon club needs active official Evidence provenance');
  }else{
    assert(club.profileUrl?.startsWith('https://iscus.cz/web/sportovni-subjekty/'), 'ČUS club needs its source profile link');
  }
}
if (multisportMeta.clubs != null) assert(multisportMeta.clubs === multisportClubs.length, 'Multisport metadata club count must match the directory');
if (multisportClubs.length) assert(multisportMeta.clubs === multisportClubs.length, 'A non-empty multisport directory requires matching metadata');
const evidenceBiathlonClubs=multisportClubs.filter(club=>club.biathlonEvidenceId&&club.sports.includes('biathlon'));
assert(evidenceBiathlonClubs.length>=60, 'Active Czech biathlon clubs must come from the official Evidence directory');
assert(multisportMeta.federationSources?.biathlon?.clubs===evidenceBiathlonClubs.length, 'Biathlon Evidence metadata count must match the club directory');
assert(evidenceBiathlonClubs.every(club=>club.biathlonEvidenceStatus==='ACTIVE'&&club.biathlonEvidenceSource==='https://evidence.biatlon.cz/'&&Array.isArray(club.location?.coord)&&club.location.coord.length===2&&club.location.coord.every(Number.isFinite)), 'Every active official biathlon club must have Evidence provenance and a usable map location');
assert(appSource.includes("raw.biathlonEvidenceId")&&appSource.includes("raw.biathlonEvidenceStatus==='ACTIVE'")&&appSource.includes("raw.biathlonEvidenceSource==='https://evidence.biatlon.cz/'")&&appSource.includes("id==='biathlon'&&officialBiathlon"), 'The map must merge only active official Evidence biathlon clubs');
assert(appSource.includes("if(!map.getSource('biathlon-clubs'))")&&appSource.includes("id:'biathlon-club-dot'")&&appSource.includes("biathlonSource.setData({type:'FeatureCollection',features})"), 'Active official biathlon clubs must use a dedicated independent map source and visible marker layer');
assert(appSource.includes("clubs.filter(isOfficialBiathlonClub)")&&appSource.includes("showEvidenceBiathlon&&isOfficialBiathlonClub(club)"), 'Dedicated biathlon markers must display in All/Biatlon filters without duplicate generic venue markers');
assert(appSource.includes("map.on('click','biathlon-club-dot'"), 'Dedicated biathlon markers must open the correct club detail');
assert(appSource.includes("const biathlonOfficialWebsites={")&&appSource.includes("114:'https://biatlon-prostejov.webnode.cz/'")&&appSource.includes("46:'https://www.strelkabrno.cz/'"), 'Official biathlon club websites must be linked from the Czech Biathlon Union club directory');
assert(appSource.includes("const clubLogo=c.logo?.url||webProfile?.logo||null")&&appSource.includes("114:{url:'https://www.skmpv.cz/wp-content/uploads/2023/06/klub-biatlonu-pv-logo.jpg'"), 'A verified club logo must take priority over generic page imagery');
assert(clubWebSource.includes("function findSchemaLogo")&&clubWebSource.includes("export function extractClubMedia")&&clubWebSource.includes('logo,image,tickets,calendar,events'), 'The club website parser must separately return a logo and a social preview image');
const lazyLogoMedia=extractClubMedia('<html><head><meta property="og:image" content="https://cdn.example/social-cover.jpg"></head><body><img class="club-logo" src="/images/placeholder.gif" data-src="/images/club-logo.png"></body></html>','https://club.example/');
assert.equal(lazyLogoMedia.logo,'https://club.example/images/club-logo.png','Lazy-loaded club logos must be preferred over placeholder images');
assert.equal(lazyLogoMedia.image,'https://cdn.example/social-cover.jpg','Generic social preview imagery must remain separate from logos');
const cssLogoMedia=extractClubMedia('<html><body><div class="brand-logo" style="background-image:url(\'/assets/brand.svg\')"></div></body></html>','https://club.example/');
assert.equal(cssLogoMedia.logo,'https://club.example/assets/brand.svg','CSS background logos must be detected');
const realFetch=globalThis.fetch;
globalThis.fetch=async input=>({
 ok:true,status:200,url:String(input),
 headers:{get:()=> 'text/html; charset=utf-8'},
 text:async()=>'<html><head><title>Testovací klub</title><meta property="og:image" content="https://cdn.example/cover.jpg"></head><body><img class="club-logo" src="/placeholder.gif" data-src="/assets/club-logo.svg"></body></html>'
});
try{
 const loadedProfile=await clubWebProfile('https://profile-test.example/');
 assert.equal(loadedProfile.title,'Testovací klub','Official club profile must preserve the page title');
 assert.equal(loadedProfile.logo,'https://profile-test.example/assets/club-logo.svg','Official club profile must finish loading when logo metadata is present');
 assert.equal(loadedProfile.image,'https://cdn.example/cover.jpg','Profile must keep a generic social preview image separate from its logo');
}finally{globalThis.fetch=realFetch}
assert(appSource.includes("const events=active==='biathlon'?upcomingBiathlonEvents")&&appSource.includes(".slice(0,3)"), 'Biathlon club details must show no more than the three nearest future races');
assert(appSource.includes(`clubImageHtml=clubLogo?'<div class="hero club-logo-hero"> `.trim()), 'Club logos must use contained, uncropped display styling');
assert(appSource.includes("'circle-stroke-color':['case',['boolean',['get','selected'],false],'#ffce70','rgba(0,0,0,0)']")&&appSource.includes("'circle-stroke-width':['case',['boolean',['get','selected'],false],1.1,0]")&&appSource.includes("selected:club.id===selected?.id"), 'Unselected biathlon dots must have no extra white rim; only selected club gets a thin gold edge');
for(const [id,coord] of Object.entries({'csb-114':[16.9863539,49.5144450],'csb-141':[17.988613888889,49.328945555556],'csb-214':[17.992096499957086,49.3307829924649],'csb-133':[17.4705425,49.169328333333],'csb-63':[16.395789166667,49.2129075]})){
 assert(appSource.includes("'"+id+"':{coord:["+coord.join(",")+"]"), 'Biathlon club needs a verified location override: '+id);
}
assert(appSource.includes("id==='football'||id==='hockey'||id==='basketball'") && appSource.includes("id==='biathlon'&&officialBiathlon"), 'Merged clubs must preserve football, hockey, basketball, and official biathlon sport tags');
assert(appSource.includes("sports.includes('hockey')?'hockey':sports.includes('basketball')?'basketball':'biathlon'"), 'New basketball clubs must receive basketball as primary map sport while biathlon remains supported');
assert(appSource.includes("const clubMatchesFilter=club=>filter==='all'||club.sport===filter||(club.sports||[]).includes(filter)")&&appSource.includes("clubs.filter(club=>venues[club.id]?.coord&&clubMatchesFilter(club)"), 'Biathlon clubs must appear in sport filtering and map marker generation');
assert(biathlonSyncSource.includes("rest/club/count")&&biathlonSyncSource.includes("rest/club/list?start="), 'Biathlon club directory must use the official Evidence API');
assert(biathlonSyncSource.includes("const municipality=cityPlace||(postcodeMatchesCity?postcodePlace:null)")&&biathlonSyncSource.includes("const exactExistingLocation="), 'Biathlon geocoding must prioritize the registered municipality and correct old postcode-based centroid mistakes');
const coverageByCusId = new Map((multisportMeta.coverage || []).map(item => [String(item.cusSportId), item]));
for (const sport of sports.filter(item => item.cusSportId)) {
  const coverage = coverageByCusId.get(String(sport.cusSportId));
  assert(coverage, 'ČUS directory coverage is missing for ' + sport.id);
  assert(coverage.pagesFetched === coverage.pagesExpected, 'ČUS directory coverage is incomplete for ' + sport.id + ': ' + coverage.pagesFetched + '/' + coverage.pagesExpected);
}
assert(basketballData && typeof basketballData.clubPhases === 'object' && typeof basketballData.competitions === 'object', 'Basketball index must expose club and competition mappings');
assert(multisportClubs.filter(c=>(c.sports||[]).includes('basketball')).length>=200, 'The ČUS directory must expose the nationwide basketball club list');
assert(Number(basketballData.summary?.publicPhases)>=300, 'The basketball snapshot must include the publicly listed CBF competition phases');
assert(Number(basketballData.summary?.competitions)===Object.keys(basketballData.competitions).length, 'The CBF competition count must match the saved phase records');
assert(Object.keys(basketballData.competitions).length>=300, 'The competition overview must retain the full public phase set, not just clubs with a CUS match');
assert(appSource.includes('basketballTeamKey')&&appSource.includes('showBasketballCompetition')&&appSource.includes('/api/basketball/competitions'), 'Basketball clubs, competition index and phase detail must be wired into the atlas');
for (const [clubId, phaseIds] of Object.entries(basketballData.clubPhases)) {
  assert(clubId.startsWith('cus-') && Array.isArray(phaseIds), 'Basketball club mapping must use ČUS IDs');
  for (const phaseId of phaseIds) assert(basketballData.competitions[phaseId], 'Basketball phase mapping points to a missing competition');
}
for (const [phaseId, competition] of Object.entries(basketballData.competitions)) {
  assert(String(competition.id) === phaseId, 'Basketball competition key must match its phase ID');
  assert(Array.isArray(competition.table) && Array.isArray(competition.fixtures), 'Basketball competition needs a table and fixture list');
  for (const row of competition.table) assert(row.position > 0 && row.teamName, 'Invalid basketball standings row');
  for (const match of competition.fixtures) assert(match.home?.name && match.away?.name && match.date, 'Invalid basketball fixture');
}
for (const club of clubs) {
  assert(club.id && club.name && club.sport, 'Every supplemental club needs id, name and sport');
  if (club.location?.coord) {
    const [lon, lat] = club.location.coord;
    assert(Number.isFinite(lon) && lon >= -180 && lon <= 180, 'Invalid longitude for ' + club.id);
    assert(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Invalid latitude for ' + club.id);
  }
  for (const league of club.leagues || []) {
    assert(catalog.some(c => c.id === league), 'Unknown competition ' + league + ' for ' + club.id);
  }
}
assert(facilities.some(f => f.facilityCount > 1), 'Adjacent courts or fields must be grouped into a single map point');
assert(appSource.includes("(f.address?'<p><b>Adresa:</b> '" ) && appSource.includes("</p>':'')+\n  (f.operator?"), 'Sport facility detail must concatenate address and operator sections safely');
assert(appSource.includes("sport-facilities.json?v=5"), 'Sport facility data must use the refreshed cache version');
assert(facilities.filter(f => f.sport === 'swimming' && /baz[eé]n|plaveck/i.test(f.type || '')).every(f => !!f.poolAccessEvidence), 'Every published swimming pool must carry public-access evidence');
assert(!facilities.some(f => f.sport === 'swimming' && f.clubNames?.some(name => /tenis|tennis/i.test(name))), 'Swimming pools must not be assigned to tennis clubs');
assert(facilitySyncSource.includes('residentialBuildings.has(tags.building)'), 'Residential swimming pools must be excluded');
assert(facilitySyncSource.includes('nearest-football-club-estimate') && facilitySyncSource.includes('football-map-pitch'), 'Lower-league football facilities must support mapped-pitch and explicitly labelled nearest-club fallback matching');
assert(facilitySyncSource.includes('clubsBySport.get(id)'), 'Nationwide football matching must use prebuilt sport indexes rather than repeatedly scanning the full directory');
assert(facilitySyncSource.includes('footballSpatialIndex')&&facilitySyncSource.includes('function groupNearbyFacilities(records)'), 'Nationwide facility matching must use spatial indexes for large imports');
assert(!facilitySyncSource.includes('for(const j of [...remaining])'), 'Facility grouping must not use a quadratic all-pairs scan');
assert(facilitySyncSource.includes('name.length>5&&key.length>5'), 'Empty facility names must never match arbitrary clubs');
assert(facilitySyncSource.includes('publicAccessStatus(tags,facility)'), 'Public facilities without a club must be retained when public access is evidenced');
assert(appSource.includes('f.accessStatus'), 'Standalone facility details must explain public access conditions');
assert(!appSource.includes('Členové v oddílu'), 'Multisport club cards must not display member counts');
assert(!clubSyncSource.includes('membersBySport') && !clubSyncSource.includes('const members='), 'The club directory must not collect or store member counts');
assert(appSource.includes("'/api/club-web?url='"), 'Multisport club profiles must load public metadata from their official website');
assert(appSource.includes('const regionalPromise=') && appSource.includes('const footballMapPromise='), 'Initial map markers must not wait for large nationwide indexes');
assert(appSource.includes('nejbližšího fotbalového klubu (do 400 m)'), 'Estimated football links must be visibly labelled as estimates');
for (const facility of facilities) {
  assert(facility.id && facility.name && facility.type && facility.sport, 'Every facility needs a typed identity');
  assert(sportIds.has(facility.sport), 'Unknown primary facility sport for ' + facility.id);
  for (const sport of facility.sports || [facility.sport]) {
    assert(sportIds.has(sport), 'Unknown facility sport ' + sport + ' for ' + facility.id);
  }
  if (facility.coord) {
    const [lon, lat] = facility.coord;
    assert(Number.isFinite(lon) && lon >= -180 && lon <= 180, 'Invalid facility longitude for ' + facility.id);
    assert(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Invalid facility latitude for ' + facility.id);
  }
  if (facility.source?.includes('openstreetmap.org')) {
    assert(['high','medium','low'].includes(facility.classificationConfidence), 'OSM facility needs a confidence level: ' + facility.id);
    assert(facility.classificationMethod && facility.aerialReviewStatus, 'OSM facility needs provenance and aerial-review status: ' + facility.id);
    if (facility.aerialReviewStatus === 'verified') assert(facility.classificationMethod === 'aerial-image-review', 'Only a documented aerial-image review may mark a facility verified: ' + facility.id);
  }
  const linkedClubIds = [...new Set([...(facility.clubIds || []), ...(facility.clubId ? [facility.clubId] : [])])];
  if (linkedClubIds.length) {
    for (const clubId of linkedClubIds) assert(knownClubs.has(String(clubId)), 'Unknown parent club ' + clubId + ' for ' + facility.id);
  } else {
    assert(facility.publicAccess === true, 'A facility without a club must have public-access evidence: ' + facility.id);
    assert(typeof facility.accessStatus === 'string' && facility.accessStatus.length > 5, 'A standalone public facility must explain its access conditions: ' + facility.id);
  }
  if (facility.facilityCount != null) assert(Number.isInteger(facility.facilityCount) && facility.facilityCount >= 1, 'Invalid grouped facility count for ' + facility.id);
}

const linkedPitches = new Set((footballMap.clubs || []).filter(c => c.pitch != null).map(c => Number(c.pitch)));
const unlinkedPitches = footballMap.pitches.filter((_, index) => !linkedPitches.has(index)).length;
console.log(JSON.stringify({
  supplementalClubs: clubs.length,
  typedFacilities: facilities.length,
  footballPitches: footballMap.pitches.length,
  unassignedFootballPitches: unlinkedPitches,
  status: 'sport directory data valid'
}, null, 2));
