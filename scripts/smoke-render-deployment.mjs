const origin = 'https://sportatlas.onrender.com';
const competitionId = '1fa89a96-e5b2-4e0b-ad78-30e6659f6d27';
const headers = { accept: 'application/json', 'user-agent': 'Sportatlas deployment smoke test' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fetchJson(path, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(origin + path, {
        headers,
        signal: AbortSignal.timeout(90000)
      });
      const body = await response.text();
      if (!response.ok) throw new Error(path + ' returned HTTP ' + response.status + ': ' + body.slice(0, 180));
      return JSON.parse(body);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await wait(attempt * 10000);
    }
  }
  throw lastError;
}

// Wake a sleeping free Render instance before requesting the data endpoints.
let home = 'not checked';
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    const response = await fetch(origin + '/', { headers, signal: AbortSignal.timeout(90000) });
    if (response.ok) home = 'responded';
    else home = 'HTTP ' + response.status;
    break;
  } catch (error) {
    home = error.message;
    if (attempt < 3) await wait(attempt * 10000);
  }
}
const fixtures = await fetchJson('/api/facr-fixtures?id=' + competitionId);
const state = await fetchJson('/api/facr?id=' + competitionId);

if (state.error) throw new Error('Production table endpoint returned an error: ' + state.message);
if (fixtures.fixturesError) throw new Error('Production fixtures endpoint returned an error: ' + fixtures.fixturesError);
if (!Array.isArray(state.rows) || state.rows.length < 10) throw new Error('Production table is empty or incomplete.');
if (!Array.isArray(fixtures.fixtures) || fixtures.fixtures.length < 100) throw new Error('Production fixture list is empty or incomplete.');
if (state.source !== 'Deník FotbalAPI V2' || fixtures.source !== 'Deník FotbalAPI V2') {
  throw new Error('Production endpoints are not reporting Deník as their data source.');
}
const brodek = state.rows.find(row => /brodek u prost[eě]jova/i.test(row.name));
if (!brodek) throw new Error('Brodek u Prostějova is missing from production standings.');
const brodekMatches = fixtures.fixtures.filter(match =>
  match.homeId === brodek.clubId || match.awayId === brodek.clubId
);
if (brodekMatches.length < 10) throw new Error('Brodek fixtures are not linked to the production standings row.');
if (!brodekMatches.some(match => match.status === 'finished')) throw new Error('Production is missing completed Brodek results.');
if (!brodekMatches.some(match => match.status === 'scheduled')) throw new Error('Production is missing upcoming Brodek fixtures.');

console.log(JSON.stringify({
  production: origin,
  homepageWake: home,
  source: state.source,
  tableTeams: state.rows.length,
  fixtures: fixtures.fixtures.length,
  brodek: {
    rank: brodek.rank,
    played: brodek.played,
    points: brodek.points,
    fixtures: brodekMatches.length
  },
  checkedAt: new Date().toISOString()
}, null, 2));
