import assert from 'node:assert/strict';
import { officialState } from '../official.mjs';

const data = await officialState();
const status = data.status?.H1;
const table = data.tables?.H1 || [];
const games = data.fixtures?.H1 || [];

assert.ok(table.length >= 10, 'Hokej.cz must provide a populated Extraliga standings table.');
assert.equal(status?.tableSource, 'Český hokej', 'Extraliga standings must use the official federation source.');
assert.ok(String(status?.gamesSource||'').includes('Hokej.cz'), 'Recent Extraliga results must be enriched from the official Hokej.cz scoreboard feed.');
assert.ok(games.length > 0, 'The official hockey source or its official fallback must provide matches.');

console.log(JSON.stringify({
  competition: 'Tipsport extraliga',
  standingsSource: status.tableSource,
  matchesSource: status.gamesSource,
  teams: table.length,
  matches: games.length,
  sample: table.slice(0, 3).map(row => ({ rank: row.rank, name: row.name, points: row.points }))
}, null, 2));
