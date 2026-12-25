const base = 'https://fotbalapi.denik.cz/api/front/2';
const headers = { accept: 'application/json', 'user-agent': 'Sportatlas/1.0 (+https://sportatlas.onrender.com)' };

async function get(path) {
  const response = await fetch(base + path, { headers, signal: AbortSignal.timeout(20000) });
  const body = await response.text();
  if (!response.ok) throw new Error(path + ' returned HTTP ' + response.status + ': ' + body.slice(0, 300));
  try { return JSON.parse(body); }
  catch { throw new Error(path + ' did not return JSON: ' + body.slice(0, 300)); }
}
function summarize(value, depth = 0) {
  if (depth > 4 || value == null) return value;
  if (Array.isArray(value)) return { type: 'array', length: value.length, sample: value.slice(0, 2).map(x => summarize(x, depth + 1)) };
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).slice(0, 35).map(([k, v]) => [k, summarize(v, depth + 1)]));
  }
  return value;
}
function findCandidates(value, path = '$', out = []) {
  if (Array.isArray(value)) value.forEach((v, i) => findCandidates(v, path + '[' + i + ']', out));
  else if (value && typeof value === 'object') {
    const flat = Object.values(value).filter(v => ['string', 'number'].includes(typeof v)).join(' ');
    if (/7\. liga|Brodek|Olomouc|okresn/i.test(flat)) out.push({ path, value });
    Object.entries(value).forEach(([k, v]) => findCandidates(v, path + '.' + k, out));
  }
  return out;
}

const result = {};
for (const [name, path] of [
  ['competitions', '/competitions'],
  ['currentYears', '/competition-years/current']
]) {
  try {
    const data = await get(path);
    result[name] = { ok: true, structure: summarize(data), candidates: findCandidates(data).slice(0, 30) };
  } catch (error) { result[name] = { ok: false, error: error.message }; }
}
console.log('DENIK_API_PROBE=' + JSON.stringify(result, null, 2));
if (!result.competitions?.ok) process.exitCode = 1;
