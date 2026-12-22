// Cloud update for the XAUUSD site, run by GitHub Actions (.github/workflows/update.yml).
// 1. Gold 1-hour candles from Twelve Data (XAU/USD, free account key in the TWELVEDATA_KEY secret).
// 2. The 4H bias and the live 4H areas, worked out by desk_calc.cjs (the same rules as the tested model).
// 3. This week's red-folder US news from Forex Factory's free weekly feed. Results ("act") already saved are kept.
// Writes data.json. With no key it does nothing, so the site keeps what the laptop update last sent.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {planned, plannedUntil, nyParts, nyTime} from './planned.mjs';
import {actual} from './actuals.mjs';
const deskCalc = createRequire(import.meta.url)('./desk_calc.cjs');

const apikey = process.env.TWELVEDATA_KEY;
if (!apikey) { console.log('No TWELVEDATA_KEY secret yet: nothing to do.'); process.exit(0); }
const old = fs.existsSync('data.json') ? JSON.parse(fs.readFileSync('data.json', 'utf8')) : {};
const now = Math.floor(Date.now() / 1000);

// GitHub's timer skips many runs, so it is asked four times an hour. Do nothing if the reading is under 45 minutes old
// and no 4-hour candle has closed since (they close at 1, 5, 9, 13, 17 and 21 New York time).
let close = Math.floor(now / 3600) * 3600; while (nyParts(close * 1000).hour % 4 != 1) close -= 3600;
const last = (old.reading?.at || 0) / 1000;
if (process.env.GITHUB_EVENT_NAME == 'schedule' && last > close + 60 && now - last < 2700) { console.log('Still fresh, nothing to do.'); process.exit(0); }


// 1-2. candles and the reading
const host = process.env.TWELVEDATA_HOST || 'https://api.twelvedata.com';
const r = await fetch(`${host}/time_series?symbol=XAU/USD&interval=1h&outputsize=3500&timezone=UTC&order=asc&apikey=${apikey}`);
const j = await r.json().catch(() => ({}));
if (!r.ok || j.status != 'ok') { console.error('Twelve Data answered', r.status, j.code || '', j.message || ''); process.exit(1); }
// Twelve Data also has candles while gold is shut (the 17:00 New York hour each day, and Friday 17:00 to Sunday 18:00).
// OANDA and the TradingView chart have none there, so drop them, or the weekend's quiet candles shrink ATR and add fake swings.
const nyf = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', hourCycle: 'h23'});
const open = t => { const p = Object.fromEntries(nyf.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value])), h = +p.hour, w = p.weekday;
  return !(h == 17 || w == 'Sat' || (w == 'Fri' && h > 17) || (w == 'Sun' && h < 18)); };
const L = j.values.map(v => [Math.floor(Date.parse(v.datetime.replace(' ', 'T') + 'Z') / 1000), +v.open, +v.high, +v.low, +v.close]).filter(b => open(b[0]));
if (L.length < 1000) { console.error('Too few candles from Twelve Data:', L.length); process.exit(1); }
const reading = deskCalc(L, 60, now);
reading.symbol = 'XAU/USD';
reading.source = 'twelvedata';

// 3. news: this week from the feed (it wins for its week), older weeks as saved, later dates from the official schedules
let events = (old.news?.events || []).filter(e => !e.plan), until = old.news?.weekUntil || old.news?.until || Date.now();
try {
  const w = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {headers: {'User-Agent': 'xauusd-site/1.0'}});
  if (!w.ok) throw Error('answered ' + w.status);
  const week = (await w.json()).map(e => ({...e, t: Date.parse(e.date)})), mid = nyParts(week[Math.floor(week.length / 2)].t);
  const dow = new Date(Date.UTC(mid.year, mid.month - 1, mid.day)).getUTCDay(), sun = nyTime(mid.year, mid.month, mid.day - dow, 0);
  until = nyTime(mid.year, mid.month, mid.day - dow + 6, 23, 59);
  const was = events.filter(e => e.t >= sun && e.t <= until);
  events = events.filter(e => e.t < sun || e.t > until).concat(week.filter(e => e.country == 'USD' && e.impact == 'High').map(e =>
    ({id: `${e.t}-${e.title}`.replaceAll(' ', '_'), t: e.t, title: e.title, fc: e.forecast || '', prev: e.previous || '', act: was.find(x => x.title == e.title && Math.abs(x.t - e.t) < 864e5)?.act || ''})));
} catch (e) { console.log('News feed not reached, keeping saved news:', e.message); }
for (const e of events) if (!e.act && e.t < Date.now() - 3e5 && e.t > Date.now() - 14 * 864e5) {
  try { e.act = await actual(e); if (e.act) console.log('result', e.title, e.act); } catch (x) { console.log('No result yet for', e.title, x.message); } }
events = events.concat(planned().filter(e => e.t > until)).filter(e => e.t > Date.now() - 400 * 864e5).sort((a, b) => a.t - b.t);
const news = {at: Date.now(), from: old.news?.from || until - 7 * 864e5, weekUntil: until, until: plannedUntil, events};

fs.writeFileSync('data.json', JSON.stringify({reading, news, built: Date.now()}));
fs.writeFileSync('candles.json', JSON.stringify(L.slice(-300))); // the last 300 hourly candles, for checking against TradingView
console.log(`bias ${reading.bias} price ${reading.price} areas ${reading.zones.length} news ${news.events.length} candles ${L.length}`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'changed=1\n');
