// Red-folder US news dates known in advance, from the official schedules (checked 22 Dec 2026):
// jobs, CPI, PPI, retail sales, GDP and PCE: "Schedule of Release Dates for Principal Federal Economic Indicators for 2027" (whitehouse.gov).
// FOMC: federalreserve.gov calendar (updated 9 Dec 2026). 26-27 Oct 2027 is a strategy meeting with no rate decision; it still counts, because anything FOMC is a no-trading day (owner's rule, 22 Dec 2026).
// Minutes come out three weeks after each decision. Forex Factory's weekly feed replaces these once a week is covered.
const nyf = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'});
export const nyParts = t => Object.fromEntries(nyf.formatToParts(new Date(t)).map(x => [x.type, +x.value]));
export const nyTime = (y, m, d, h, mi = 0) => { const g = Date.UTC(y, m - 1, d, h, mi), p = nyParts(g); return g + (g - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)); };
const months = { // January to December 2027
  jobs: [8, 5, 5, 2, 7, 4, 2, 6, 3, 8, 5, 3], cpi: [13, 11, 10, 13, 12, 10, 14, 11, 14, 14, 10, 10], ppi: [14, 12, 12, 14, 13, 11, 15, 10, 10, 15, 12, 15],
  retail: [15, 17, 16, 16, 14, 16, 16, 16, 16, 15, 16, 15], bea: [28, 25, 31, 29, 27, 25, 29, 25, 30, 28, 24, 22]};
const titles = {jobs: ['Average Hourly Earnings m/m', 'Non-Farm Employment Change', 'Unemployment Rate'], cpi: ['Core CPI m/m', 'CPI m/m', 'CPI y/y'], ppi: ['Core PPI m/m', 'PPI m/m'], retail: ['Core Retail Sales m/m', 'Retail Sales m/m']};
const fomc = [[2026, 12, 9], [2027, 1, 27], [2027, 3, 17], [2027, 4, 28], [2027, 6, 9], [2027, 7, 28], [2027, 9, 15], [2027, 11, 17]];
export const plannedUntil = nyTime(2027, 12, 31, 23, 59);
export function planned() {
  const out = [], add = (t, title) => out.push({id: `${t}-${title}`.replaceAll(' ', '_'), t, title, fc: '', prev: '', act: '', plan: 1});
  for (const k in months) months[k].forEach((d, i) => { const t = nyTime(2027, i + 1, d, 8, 30);
    for (const x of titles[k] || ['Core PCE Price Index m/m', ['Advance', 'Prelim', 'Final'][i % 3] + ' GDP q/q']) add(t, x); });
  for (const [y, m, d] of fomc) { const t = nyTime(y, m, d, 14); add(t, 'Federal Funds Rate'); add(t, 'FOMC Statement'); add(nyTime(y, m, d, 14, 30), 'FOMC Press Conference'); add(nyTime(y, m, d + 21, 14), 'FOMC Meeting Minutes'); }
  add(nyTime(2027, 10, 27, 9), 'FOMC Strategy Meeting (no rate decision)'); out[out.length - 1].allday = 1;
  return out.filter(e => e.t <= plannedUntil);
}
