import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { facrState, facrFixtures } from '../facr.mjs';

const catalog = JSON.parse(await readFile(new URL('../facr-catalog.json', import.meta.url), 'utf8'));
const competition = catalog.find(item => item.id === '1fa89a96-e5b2-4e0b-ad78-30e6659f6d27');
assert.ok(competition, 'Expected 7. liga sk.A in the FAČR catalogue');

const [table, fixtureData] = await Promise.all([
  facrState(competition),
  facrFixtures(competition)
]);

assert.equal(table.error, false, 'Integrated table should not be in an error state');
assert.ok(table.rows.length >= 10, 'Expected integrated standings rows');
assert.ok(fixtureData.fixtures.length >= 100, 'Expected integrated season fixtures');
assert.equal(fixtureData.fixturesError, null, 'Fixture source should not report an error');

const brodek = table.rows.find(row => /brodek u prost[eě]jova/i.test(row.name));
assert.ok(brodek, 'Expected Brodek in the integrated standings');
const brodekMatches = fixtureData.fixtures.filter(match =>
  match.homeId === brodek.clubId || match.awayId === brodek.clubId
);
assert.ok(brodekMatches.length >= 10, 'Expected Brodek matches linked to the standings row');
assert.ok(brodekMatches.some(match => match.status === 'finished'), 'Expected completed results');
assert.ok(brodekMatches.some(match => match.status === 'scheduled'), 'Expected upcoming fixtures');

console.log(JSON.stringify({
  source: fixtureData.source,
  tableRows: table.rows.length,
  fixtures: fixtureData.fixtures.length,
  brodek: { rank: brodek.rank, played: brodek.played, points: brodek.points, fixtures: brodekMatches.length },
  errors: { table: table.message, fixtures: fixtureData.fixturesError }
}, null, 2));
