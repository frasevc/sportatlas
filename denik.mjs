const API = 'https://fotbalapi.denik.cz/api/front/2';
const HEADERS = {
  accept: 'application/json',
  'user-agent': 'Sportatlas/1.0 (+https://sportatlas.onrender.com)'
};
const CATALOG_TTL = 6 * 60 * 60 * 1000;
const STANDING_TTL = 5 * 60 * 1000;
const FIXTURE_TTL = 90 * 1000;
const TEAM_CONCURRENCY = 4;

let catalogCache = null;
let catalogCacheAt = 0;
let catalogPending = null;
const standingCache = new Map();
const standingPending = new Map();
const fixtureCache = new Map();
const fixturePending = new Map();

async function request(path) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(API + path, {
        headers: HEADERS,
        signal: AbortSignal.timeout(15000)
      });
      const body = await response.text();
      if (!response.ok) {
        const detail = body.slice(0, 250);
        const error = new Error('Deník FotbalAPI HTTP ' + response.status + ': ' + detail);
        if (response.status < 500 && response.status !== 429) throw error;
        lastError = error;
      } else {
        try { return JSON.parse(body); }
        catch { throw new Error('Deník FotbalAPI vrátilo neplatný JSON.'); }
      }
    } catch (error) {
      lastError = error;
    }
    if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 350));
  }
  throw lastError || new Error('Deník FotbalAPI není dostupné.');
}

async function currentCompetitionCatalog() {
  if (catalogCache && Date.now() - catalogCacheAt < CATALOG_TTL) return catalogCache;
  if (catalogPending) return catalogPending;

  catalogPending = (async () => {
    const season = await request('/competition-years/current');
    if (!season?.id || !season?.year) throw new Error('Deník API neposkytlo aktuální sezonu.');

    const byUuid = new Map();
    let total = 0;
    for (let offset = 0; offset < 5000; offset += 500) {
      const page = await request(
        '/competitions?year=' + encodeURIComponent(season.year) +
        '&yearId=' + encodeURIComponent(season.id) +
        '&limit=500&offset=' + offset
      );
      const rows = Array.isArray(page?.results) ? page.results : [];
      if (offset === 0 && !rows.length) throw new Error('Deník API vrátilo prázdný katalog soutěží.');
      for (const row of rows) {
        const uuid = String(row.competitionUuid || '').toLowerCase();
        if (uuid) byUuid.set(uuid, row);
      }
      total += rows.length;
      if (rows.length < 500) break;
    }
    if (!byUuid.size || total < byUuid.size) {
      throw new Error('Katalog soutěží Deníku se nepodařilo načíst celý.');
    }
    catalogCache = { season, byUuid, count: total };
    catalogCacheAt = Date.now();
    return catalogCache;
  })().catch(error => {
    catalogCache = null;
    catalogCacheAt = 0;
    throw error;
  }).finally(() => { catalogPending = null; });

  return catalogPending;
}

async function competitionFor(competition) {
  const id = String(competition?.id || '').toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(id)) {
    throw new Error('Soutěž nemá platné FAČR UUID pro propojení s Deníkem.');
  }
  const catalog = await currentCompetitionCatalog();
  const entry = catalog.byUuid.get(id);
  if (!entry?.slug) {
    throw new Error('Soutěž ' + (competition.name || id) + ' není v aktuálním katalogu Deníku.');
  }
  return { entry, year: catalog.season.year };
}

async function standingsFor(competition) {
  const key = String(competition.id);
  const cached = standingCache.get(key);
  if (cached && Date.now() - cached.at < STANDING_TTL) { competition.dataSource = 'Deník FotbalAPI V2'; return cached.data; }
  if (standingPending.has(key)) return standingPending.get(key);

  const pending = (async () => {
    const { entry, year } = await competitionFor(competition);
    const data = await request('/standing/' + encodeURIComponent(entry.slug) + '/' + year);
    const teams = Array.isArray(data?.rounds) ? data.rounds : [];
    if (!teams.length) throw new Error('Deník API neposkytlo tabulku soutěže ' + entry.name + '.');

    const rows = teams.map(team => {
      const goalsFor = Number(team.goalScored ?? 0);
      const goalsAgainst = Number(team.goalConceded ?? 0);
      return {
        rank: Number(team.rank),
        name: String(team.teamName || ''),
        played: Number(team.totalMatchesPlayed ?? team.totalMatches ?? 0),
        points: Number(team.points ?? 0),
        clubId: String(team.teamId),
        stats: {
          wins: Number(team.win ?? 0),
          draws: Number(team.draw ?? 0),
          losses: Number(team.loss ?? 0),
          score: goalsFor + ':' + goalsAgainst,
          goalsFor,
          goalsAgainst
        },
        teamUrl: null,
        denikTeamSlug: team.teamSlug || null
      };
    }).filter(row => row.name && Number.isFinite(row.rank) && Number.isFinite(row.points));

    if (!rows.length) throw new Error('Tabulku Deníku se nepodařilo převést do formátu Sportatlasu.');
    const result = { rows, teams, entry, year, checkedAt: Date.now() };
    standingCache.set(key, { at: Date.now(), data: result });
    competition.dataSource = 'Deník FotbalAPI V2';
    return result;
  })().finally(() => standingPending.delete(key));

  standingPending.set(key, pending);
  return pending;
}

function parseMatchTimestamp(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return null;
  const [, y, mo, d, h, mi, sec = '0'] = match;
  const target = Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit',
      second: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(guess)).map(part => [part.type, part.value]));
    guess += target - Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second)
    );
  }
  return guess;
}

function displayStart(timestamp) {
  return new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }).format(timestamp);
}

function numericScore(value) {
  return /^\d+$/.test(String(value ?? '').trim()) ? Number(value) : null;
}

async function mapLimit(values, limit, mapper) {
  const results = new Array(values.length);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= values.length) return;
      results[index] = await mapper(values[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker));
  return results;
}

function normalizeMatch(match) {
  const timestamp = parseMatchTimestamp(match.matchDate);
  if (!timestamp) return null;
  const homeScore = numericScore(match.homeScore);
  const awayScore = numericScore(match.guestScore);
  const hasScore = homeScore !== null && awayScore !== null;
  const now = Date.now();
  const status = hasScore
    ? (timestamp <= now + 5 * 60 * 1000 ? 'finished' : 'unconfirmed')
    : (timestamp > now ? 'scheduled' : 'unconfirmed');

  return {
    id: String(match.id),
    home: String(match.homeTeam || ''),
    away: String(match.guestTeam || ''),
    homeId: String(match.homeTeamId),
    awayId: String(match.guestTeamId),
    homeCode: String(match.homeTeamId),
    awayCode: String(match.guestTeamId),
    score: hasScore ? [homeScore, awayScore] : null,
    status,
    timestamp,
    start: displayStart(timestamp),
    venue: String(match.field || ''),
    url: null,
    venueVerified: Boolean(match.field),
    sourceLabel: 'Deník · agregovaná data FAČR'
  };
}

async function fixturesFor(competition) {
  const key = String(competition.id);
  const cached = fixtureCache.get(key);
  if (cached && Date.now() - cached.at < FIXTURE_TTL) { competition.dataSource = 'Deník FotbalAPI V2'; return cached.fixtures; }
  if (fixturePending.has(key)) return fixturePending.get(key);

  const pending = (async () => {
    const standing = await standingsFor(competition);
    const teams = standing.teams.filter(team => team.teamSlug && !team.teamQuitCompetition);
    if (!teams.length) throw new Error('V tabulce Deníku chybí identifikátory týmů pro načtení zápasů.');

    const results = await mapLimit(teams, TEAM_CONCURRENCY, async team => {
      try {
        const data = await request('/team/rounds/' + encodeURIComponent(team.teamSlug));
        if (!Array.isArray(data)) throw new Error('Neplatný rozpis');
        return data;
      } catch (error) {
        return [];
      }
    });

    const matches = new Map();
    for (const teamMatches of results) {
      for (const raw of teamMatches) {
        const match = normalizeMatch(raw);
        if (match && match.home && match.away) matches.set(match.id, match);
      }
    }
    const fixtures = [...matches.values()].sort((a, b) => a.timestamp - b.timestamp);
    if (!fixtures.length) throw new Error('Deník API neposkytlo žádné zápasy této soutěže.');
    const expectedTeams = teams.length;
    const teamsWithMatches = results.filter(list => list.length > 0).length;
    if (!fixtures.length) throw new Error('Deník API neposkytlo žádné zápasy této soutěže.');
    fixtureCache.set(key, { at: Date.now(), fixtures, partial: teamsWithMatches < expectedTeams });
    competition.dataSource = teamsWithMatches < expectedTeams
      ? 'Deník FotbalAPI V2 · částečný rozpis (' + teamsWithMatches + '/' + expectedTeams + ' týmů)'
      : 'Deník FotbalAPI V2';
    return fixtures;
  })().finally(() => fixturePending.delete(key));

  fixturePending.set(key, pending);
  return pending;
}

export async function denikState(competition) {
  const data = await standingsFor(competition);
  return data.rows;
}

export async function denikFixtures(competition) {
  return fixturesFor(competition);
}

export async function denikCoverage(competitions) {
  const catalog = await currentCompetitionCatalog();
  const matched = [];
  const missing = [];
  for (const competition of competitions || []) {
    const id = String(competition?.id || '').toLowerCase();
    const entry = catalog.byUuid.get(id);
    (entry ? matched : missing).push({
      id: competition.id,
      name: competition.name,
      org: competition.org,
      denikName: entry?.name || null,
      slug: entry?.slug || null
    });
  }
  return {
    season: catalog.season.name,
    catalogCompetitions: catalog.count,
    suppliedCompetitions: (competitions || []).length,
    matched: matched.length,
    missing: missing.length,
    matchedCompetitions: matched,
    missingCompetitions: missing
  };
}
