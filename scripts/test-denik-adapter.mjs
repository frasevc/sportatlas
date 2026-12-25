import assert from 'node:assert/strict';
import { denikState, denikFixtures } from '../denik.mjs';

const competition = {
  id: '1fa89a96-e5b2-4e0b-ad78-30e6659f6d27',
  name: '7. liga sk.A'
};

const [rows, fixtures] = await Promise.all([
  denikState(competition),
  denikFixtures(competition)
]);

assert.ok(Array.isArray(rows) && rows.length >= 10, 'Expected a populated league table');
assert.ok(Array.isArray(fixtures) && fixtures.length >= 20, 'Expected a populated season fixture list');

const brodek = rows.find(row => /brodek u prost[eě]jova/i.test(row.name));
assert.ok(brodek, 'Expected Brodek u Prostějova in the league table');

const brodekMatches = fixtures.filter(match =>
  match.homeId === brodek.clubId || match.awayId === brodek.clubId
);
assert.ok(brodekMatches.length >= 10, 'Expected Brodek season fixtures');
assert.ok(brodekMatches.some(match => match.status === 'finished' && Array.isArray(match.score)),
  'Expected at least one completed Brodek result');
assert.ok(brodekMatches.some(match => match.status === 'scheduled' && !match.score),
  'Expected at least one upcoming Brodek fixture');
assert.ok(fixtures.every(match => Number.isFinite(match.timestamp) && match.timestamp > 0),
  'Every fixture must have a valid timestamp');

console.log(JSON.stringify({
  source: competition.dataSource,
  competition: competition.name,
  tableTeams: rows.length,
  brodek: {
    rank: brodek.rank,
    played: brodek.played,
    points: brodek.points,
    goalDifference: brodek.stats.score
  },
  totalFixtures: fixtures.length,
  brodekFixtures: brodekMatches.length,
  completed: fixtures.filter(match => match.status === 'finished').length,
  upcoming: fixtures.filter(match => match.status === 'scheduled').length
}, null, 2));
