import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { denikState, denikFixtures, denikCoverage } from '../denik.mjs';

const catalog = JSON.parse(await readFile(new URL('../facr-catalog.json', import.meta.url), 'utf8'));
const coverage = await denikCoverage(catalog);
assert.ok(coverage.matched > 0, 'Expected Denik to cover current FAČR competitions');

const targets = [
  { id: '892ada13-b455-4a08-9e83-9a094ace6f02', name: '5. liga · Olomoucký kraj', fixtures: false },
  { id: '1fa89a96-e5b2-4e0b-ad78-30e6659f6d27', name: '7. liga sk.A · Olomoucký kraj', fixtures: true },
  { id: '4f684047-1b2a-4988-b21c-5f16339baf03', name: '8. liga · Prostějov', fixtures: true },
  { id: 'e357ad6d-e61f-498f-b5a3-f17695c21f5b', name: '9. liga sk. A · Prostějov', fixtures: true },
  { id: '7cabdb15-edaf-4806-a417-e52a7e17c03c', name: '9. liga sk. B · Prostějov', fixtures: true }
];

const results = [];

const nameSearches = {};

const vsetinId = 'a15eb129-072b-45c3-b501-e49932bd19bf';
const vsetinUrls = [
  'https://www.fotbal.cz/souteze/turnaje/table/' + vsetinId,
  'https://www.fotbal.cz/souteze/turnaje/zapas/' + vsetinId,
  'https://is1.fotbal.cz/souteze/detail-souteze.aspx?req=' + vsetinId + '&sport=fotbal',
  'https://is1.fotbal.cz/souteze/tabulky-souteze.aspx?req=' + vsetinId + '&sport=fotbal',
  'https://is1.fotbal.cz/public/souteze/souteze-detail/?req=' + vsetinId + '&sport=fotbal',
  'https://is.fotbal.cz/public/souteze/souteze-detail/?req=' + vsetinId + '&sport=fotbal',
  'https://is.fotbal.cz/public/souteze/souteze-tabulky/?req=' + vsetinId + '&sport=fotbal'
];
const facrProbes = {};
for (const url of vsetinUrls) {
  try {
    const response = await fetch(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'cs-CZ,cs;q=0.9'
      },
      signal: AbortSignal.timeout(15000)
    });
    const body = await response.text();
    facrProbes[url] = {
      status: response.status,
      ok: response.ok,
      redirected: response.redirected,
      finalUrl: response.url,
      contentType: response.headers.get('content-type'),
      length: body.length,
      preview: body.slice(0, 180).replace(/\\s+/g, ' ')
    };
  } catch (error) {
    facrProbes[url] = { error: error.message };
  }
}

for (const term of ['GOLDEN', 'SILVER', 'BRONZE', '9.liga', 'Vsetín']) {
  const url = 'https://fotbalapi.denik.cz/api/front/2/competitions?year=2026&yearId=13&limit=100&name=' + encodeURIComponent(term);
  try {
    const response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
    const data = await response.json();
    nameSearches[term] = {
      ok: response.ok,
      results: (data.results || []).map(item => ({
        name: item.name, slug: item.slug, uuid: item.competitionUuid,
        org: item.organizationUnit?.name, category: item.category?.name
      }))
    };
  } catch (error) {
    nameSearches[term] = { ok: false, error: error.message };
  }
}

for (const target of targets) {
  const competition = { id: target.id, name: target.name };
  const rows = await denikState(competition);
  assert.ok(rows.length >= 8, 'Expected a populated table for ' + target.name);
  let fixtures = null;
  if (target.fixtures) {
    fixtures = await denikFixtures(competition);
    assert.ok(fixtures.length >= 20, 'Expected a populated fixture list for ' + target.name);
    assert.ok(fixtures.some(match => match.status === 'finished' && Array.isArray(match.score)),
      'Expected completed results for ' + target.name);
    assert.ok(fixtures.every(match => Number.isFinite(match.timestamp) && match.timestamp > 0),
      'Invalid match timestamp in ' + target.name);
  }
  results.push({
    competition: target.name,
    teams: rows.length,
    fixtures: fixtures?.length ?? null,
    completed: fixtures?.filter(match => match.status === 'finished').length ?? null,
    upcoming: fixtures?.filter(match => match.status === 'scheduled').length ?? null
  });
}

const seventh = results.find(item => item.competition.startsWith('7. liga'));
const brodek = await denikState({ id: targets[1].id, name: targets[1].name });
const brodekRow = brodek.find(row => /brodek u prost[eě]jova/i.test(row.name));
assert.ok(brodekRow, 'Expected Brodek u Prostějova in 7. liga sk.A');
const brodekFixtures = await denikFixtures({ id: targets[1].id, name: targets[1].name });
const brodekMatches = brodekFixtures.filter(match =>
  match.homeId === brodekRow.clubId || match.awayId === brodekRow.clubId
);
assert.ok(brodekMatches.length >= 10, 'Expected Brodek season fixtures');
assert.ok(brodekMatches.some(match => match.status === 'finished'), 'Expected Brodek results');
assert.ok(brodekMatches.some(match => match.status === 'scheduled'), 'Expected Brodek upcoming matches');

console.log(JSON.stringify({
  source: 'Deník FotbalAPI V2',
  season: coverage.season,
  currentFacrCatalog: coverage.suppliedCompetitions,
  coveredByDenik: coverage.matched,
  notInDenik: coverage.missing,
  missingCompetitions: coverage.missingCompetitions.map(item => ({ name: item.name, org: item.org, type: item.type })),
  coveragePercent: Number((coverage.matched / coverage.suppliedCompetitions * 100).toFixed(1)),
  sampledLeagues: results,
  nameSearches,
  facrProbes,
  brodek: {
    rank: brodekRow.rank,
    played: brodekRow.played,
    points: brodekRow.points,
    goalDifference: brodekRow.stats.score,
    fixtures: brodekMatches.length
  }
}, null, 2));
