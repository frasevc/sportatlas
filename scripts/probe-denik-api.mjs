const base = 'https://fotbalapi.denik.cz/api/front/2';
const headers = { accept: 'application/json', 'user-agent': 'Sportatlas/1.0 (+https://sportatlas.onrender.com)' };

async function get(path) {
  const url = path.startsWith('http') ? path : base + path;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  const body = await response.text();
  if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + body.slice(0, 250));
  try { return JSON.parse(body); }
  catch { throw new Error('Not JSON: ' + body.slice(0, 250)); }
}
function items(data) {
  if (Array.isArray(data)) return data;
  for (const key of ['results', 'data', 'items', 'competitions']) if (Array.isArray(data?.[key])) return data[key];
  return [];
}
function summarize(value, depth = 0) {
  if (depth > 4 || value == null) return value;
  if (Array.isArray(value)) return { type: 'array', length: value.length, sample: value.slice(0, 2).map(x => summarize(x, depth + 1)) };
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 45).map(([k, v]) => [k, summarize(v, depth + 1)]));
  return value;
}
const result = { checkedAt: new Date().toISOString(), probes: {}, candidateDetails: [] };
const paths = [
  '/competitions',
  '/competitions?year=2026',
  '/competitions?competitionYear=13',
  '/competitions?competitionYearId=13',
  '/competitions?current=true',
  '/competitions?limit=500',
  '/competitions?perPage=500',
  '/competitions?per_page=500',
  '/competitions?page=1&limit=500',
  '/competitions/types',
  '/competitions/grades',
  '/competitions/categories',
  '/competition-years',
  '/competition-years/current',
  '/competition-year'
];
for (const path of paths) {
  try {
    const data = await get(path);
    const list = items(data);
    result.probes[path] = {
      ok: true,
      structure: summarize(data),
      count: list.length,
      relevant: list.filter(x => /7\\.?\\s*liga|Brodek|Olomouc|okresn/i.test(JSON.stringify(x))).slice(0, 25)
    };
  } catch (error) {
    result.probes[path] = { ok: false, error: error.message };
  }
}
const candidates = new Map();
for (const [path, probe] of Object.entries(result.probes)) {
  if (!probe.ok) continue;
  for (const c of items(probe.structure)) {
    const slug = c?.slug;
    const name = c?.name || c?.originName || '';
    if (slug && /7\\.?\\s*liga|Olomouc|Prost[eě]jov|okresn/i.test(name + ' ' + JSON.stringify(c))) candidates.set(slug, c);
  }
}
for (const c of candidates.values()) {
  const slug = encodeURIComponent(c.slug);
  for (const [kind, path] of [
    ['competition', '/competition/' + slug + '/2026'],
    ['standing', '/standing/' + slug + '/2026'],
    ['matches', '/matches/get-matches-in-round/' + slug + '/2026']
  ]) {
    try {
      const data = await get(path);
      result.candidateDetails.push({ name: c.name, slug: c.slug, kind, ok: true, structure: summarize(data) });
    } catch (error) {
      result.candidateDetails.push({ name: c.name, slug: c.slug, kind, ok: false, error: error.message });
    }
  }
}
console.log(JSON.stringify(result, null, 2));
if (!result.probes['/competitions']?.ok || !result.probes['/competition-years/current']?.ok) process.exitCode = 1;
