import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const readJson = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const clubs = await readJson('supplemental-clubs.json');
const facilities = await readJson('sport-facilities.json');
const directory = await readJson('facr-clubs.json');
const footballMap = await readJson('football-map.json');
const catalog = await readJson('facr-catalog.json');

assert(Array.isArray(clubs), 'supplemental-clubs.json must be an array');
assert(Array.isArray(facilities), 'sport-facilities.json must be an array');
assert(clubs.some(c => c.id === 'supp-sk-ricany' && c.name === 'SK Říčany'), 'SK Říčany must be in the supplemental club directory');
assert(facilities.some(f => f.id === 'cus-13120' && f.sport === 'tennis'), 'The documented SK Říčany tennis courts must be typed as tennis');
assert(facilities.some(f => f.id === 'skricany-table-tennis' && f.sport === 'table-tennis'), 'The SK Říčany table-tennis hall must be typed correctly');
assert(facilities.some(f => f.id === 'ricany-mareckova-louka' && f.sport === 'multi-sport'), 'Marečkova louka must be identified as a multi-sport venue');
assert(facilities.some(f => f.id === 'ricany-mareckova-louka' && f.clubId === null), 'Municipal multi-sport facilities must not be assigned to the club');
assert(footballMap.clubs.some(c => c.match === 'supp-sk-ricany' && Number(c.pitch) === 1602), 'SK Říčany must be linked to its mapped football pitch');

const knownClubs = new Set([...Object.keys(directory), ...clubs.map(c => c.id)]);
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
for (const facility of facilities) {
  assert(facility.id && facility.name && facility.type && facility.sport, 'Every facility needs a typed identity');
  if (facility.coord) {
    const [lon, lat] = facility.coord;
    assert(Number.isFinite(lon) && lon >= -180 && lon <= 180, 'Invalid facility longitude for ' + facility.id);
    assert(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Invalid facility latitude for ' + facility.id);
  }
  if (facility.clubId) assert(knownClubs.has(facility.clubId), 'Unknown parent club for ' + facility.id);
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
