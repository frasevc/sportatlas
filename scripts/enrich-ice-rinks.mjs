import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const load = async name => JSON.parse(await readFile(new URL('../' + name, import.meta.url), 'utf8'));
const facilities = await load('sport-facilities.json');
const metadata = await load('sport-facilities-meta.json');
const sports = await load('sports.json');

assert(Array.isArray(facilities), 'sport-facilities.json must be an array');
const sportIds = new Set(sports.map(item => item.id));
for (const required of ['hockey', 'figure-skating']) {
  assert(sportIds.has(required), 'The sport catalogue must include ' + required);
}

const normalize = value => String(value || '').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();

let converted = 0;
for (const facility of facilities) {
  // OSM explicitly identifies an ice rink here, but often does not say
  // whether it is used for ice hockey, figure skating, or public skating.
  // Keep the classification conservative and explicitly unverified.
  if (normalize(facility.type) !== 'ledova plocha' || facility.sport !== 'unclassified') continue;

  facility.sport = 'hockey';
  facility.sports = ['hockey', 'figure-skating'];
  facility.sportLabel = 'Lední hokej, Krasobruslení';
  facility.classificationConfidence = 'medium';
  facility.classificationMethod = 'osm-ice-rink-type';
  facility.classificationNote =
    'OpenStreetMap označuje objekt jako ledovou plochu. Může sloužit lednímu hokeji, krasobruslení nebo veřejnému bruslení; přesné využití nebylo ověřeno na leteckém snímku.';
  facility.aerialReviewStatus = facility.aerialReviewStatus || 'not-reviewed';
  converted++;
}

assert(metadata.bySport && Number.isInteger(metadata.unclassified) && Number.isInteger(metadata.classified),
  'Facility metadata must contain classification totals');
if (converted > 0) {
  assert(metadata.unclassified >= converted, 'Ice-rink conversion exceeds the unclassified total');

  metadata.bySport.unclassified = Math.max(0, (metadata.bySport.unclassified || 0) - converted);
  metadata.bySport.hockey = (metadata.bySport.hockey || 0) + converted;
  metadata.bySport['figure-skating'] = (metadata.bySport['figure-skating'] || 0) + converted;
  metadata.unclassified -= converted;
  metadata.classified += converted;
  metadata.hockeyIceRinksInferred = (metadata.hockeyIceRinksInferred || 0) + converted;
  metadata.iceRinkClassification = {
    source: 'OpenStreetMap leisure=ice_rink / amenity=ice_rink',
    method: 'Facility-type inference only; not an aerial-image review',
    appliedAt: new Date().toISOString(),
    count: metadata.hockeyIceRinksInferred
  };

  await writeFile(new URL('../sport-facilities.json', import.meta.url), JSON.stringify(facilities) + '\n');
  await writeFile(new URL('../sport-facilities-meta.json', import.meta.url), JSON.stringify(metadata, null, 2) + '\n');
}

console.log(JSON.stringify({
  facilities: facilities.length,
  iceRinksReclassified: converted,
  hockey: metadata.bySport.hockey || 0,
  figureSkating: metadata.bySport['figure-skating'] || 0,
  unclassified: metadata.unclassified,
  note: 'No facility was marked as visually verified.'
}, null, 2));
