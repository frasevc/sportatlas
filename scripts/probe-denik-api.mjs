const base = 'https://fotbalapi.denik.cz/api/front/2';
const headers = { accept: 'application/json', 'user-agent': 'Sportatlas/1.0 (+https://sportatlas.onrender.com)' };

async function getUrl(url) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  const body = await response.text();
  if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + body.slice(0, 250));
  try { return JSON.parse(body); }
  catch { throw new Error('Not JSON: ' + body.slice(0, 250)); }
}
async function get(path) { return getUrl(base + path); }
function summarize(value, depth = 0) {
  if (depth > 4 || value == null) return value;
  if (Array.isArray(value)) return { type: 'array', length: value.length, sample: value.slice(0, 2).map(x => summarize(x, depth + 1)) };
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 35).map(([k, v]) => [k, summarize(v, depth + 1)]));
  return value;
}
function collect(value, out = []) {
  if (Array.isArray(value)) value.forEach(v => collect(v, out));
  else if (value && typeof value === 'object') {
    const flat = Object.values(value).filter(v => ['string', 'number'].includes(typeof v)).join(' ');
    if (/7\\.?\\s*liga|Brodek|Olomouc|okresn|2026\\/2027/i.test(flat)) out.push(value);
    Object.values(value).forEach(v => collect(v, out));
  }
  return out;
}

const result = {};
const paths = [
  '/competitions',
  '/competitions?year=2026',
  '/competitions?competitionYear=13',
  '/competitions?current=true',
  '/competitions?limit=500',
  '/competitions?perPage=500',
  '/competitions/types',
  '/competitions/grades',
  '/competitions/categories',
  '/competition-years/current'
];
for (const path of paths) {
  try {
    const data = await get(path);
    result[path] = { ok: true, structure: summarize(data), relevant: collect(data).slice(0, 12) };
  } catch (error) { result[path] = { ok: false, error: error.message }; }
}
for (const url of [
  'https://fotbalapi.denik.cz/api/doc/frontend/v2.json',
  'https://fotbalapi.denik.cz/api/doc/frontend/v2?format=json',
  'https://fotbalapi.denik.cz/api/doc/frontend/v2?output=json'
]) {
  try {
    const doc = await getUrl(url);
    result[url] = { ok: true, keys: Object.keys(doc), paths: Object.keys(doc.paths || {}).slice(0, 60), competitionParams: doc.paths?.['/api/front/2/competitions'] || null };
  } catch (error) { result[url] = { ok: false, error: error.message }; }
}
console.log('DENIK_API_PROBE=' + JSON.stringify(result, null, 2));
if (!result['/competitions']?.ok) process.exitCode = 1;
