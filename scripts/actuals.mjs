// The released number for a red-folder event, from the St. Louis Fed's public data (ALFRED keeps each number as first released).
// Returns '' when there is no number, or it is not out yet.
import {nyParts} from './planned.mjs';
const MM = {'Core CPI m/m': 'CPILFESL', 'CPI m/m': 'CPIAUCSL', 'Core PPI m/m': 'PPIFES', 'PPI m/m': 'PPIFIS', 'Core Retail Sales m/m': 'RSFSXMV', 'Retail Sales m/m': 'RSAFS', 'Core PCE Price Index m/m': 'PCEPILFE', 'Average Hourly Earnings m/m': 'CES0500000003'};
const YY = {'CPI y/y': 'CPIAUCNS', 'Core CPI y/y': 'CPILFENS'};
const iso = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10), pct = x => { const r = Math.round(Math.abs(x) * 1000 + 1e-7) / 10; return (x < 0 && r ? '-' : '') + r.toFixed(1) + '%'; };
const cache = {};
async function series(id, vintage, from) {
  const u = `https://alfred.stlouisfed.org/graph/alfredgraph.csv?id=${id}&vintage_date=${vintage}&cosd=${from}`;
  return cache[u] ??= (async () => { const r = await fetch(u, {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw Error(id + ' ' + r.status);
    return (await r.text()).trim().split('\n').slice(1).map(l => l.split(',')).filter(x => x[1] && x[1].trim() != '.').map(x => [x[0], +x[1]]); })();
}
export async function actual(e, now = Date.now()) {
  const p = nyParts(e.t), day = iso(p.year, p.month, p.day), before = iso(p.year, p.month, p.day - 1), from = iso(p.year, p.month - 15, 1);
  if (e.title == 'Federal Funds Rate') { const next = iso(p.year, p.month, p.day + 1), S = await series('DFEDTARU', iso(p.year, p.month, p.day + 2) < iso(nyParts(now).year, nyParts(now).month, nyParts(now).day) ? iso(p.year, p.month, p.day + 2) : day, before), v = S.find(x => x[0] == next); return v ? v[1].toFixed(2) + '%' : ''; }
  const gdp = /GDP q\/q$/.test(e.title), id = MM[e.title] || YY[e.title] || (gdp ? 'A191RL1Q225SBEA' : {'Non-Farm Employment Change': 'PAYEMS', 'Unemployment Rate': 'UNRATE'}[e.title]);
  if (!id) return '';
  const ref = gdp ? iso(p.year, Math.floor((p.month - 1) / 3) * 3 - 2, 1) : iso(p.year, p.month - 1, 1); // the month or quarter this release is about
  const S = await series(id, day, from), i = S.findIndex(x => x[0] == ref); if (i < 1) return '';
  if (gdp && now - e.t < 20 * 3600e3) { const o = (await series(id, before, from)).find(x => x[0] == ref); if (o && o[1] == S[i][1]) return ''; } // still showing the earlier estimate
  const back = (n) => S.find(x => x[0] == iso(+ref.slice(0, 4), +ref.slice(5, 7) - n, 1))?.[1], v = S[i][1];
  if (gdp || id == 'UNRATE') return v.toFixed(1) + '%';
  const b = back(YY[e.title] ? 12 : 1); if (b == null) return '';
  return id == 'PAYEMS' ? Math.round(v - b) + 'K' : pct(v / b - 1);
}
