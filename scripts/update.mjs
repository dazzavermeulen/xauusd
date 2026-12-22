// Cloud update for the XAUUSD site, run by GitHub Actions (.github/workflows/update.yml).
// 1. Gold 1-hour candles from Twelve Data (XAU/USD, free account key in the TWELVEDATA_KEY secret).
// 2. The 4H bias and the live 4H areas, worked out by desk_calc.cjs (the same rules as the tested model).
// 3. This week's red-folder US news from Forex Factory's free weekly feed. Results ("act") already saved are kept.
// Writes data.json. With no key it does nothing, so the site keeps what the laptop update last sent.
import fs from 'node:fs';
import {createRequire} from 'node:module';
const deskCalc = createRequire(import.meta.url)('./desk_calc.cjs');

const apikey = process.env.TWELVEDATA_KEY;
if (!apikey) { console.log('No TWELVEDATA_KEY secret yet: nothing to do.'); process.exit(0); }
const old = fs.existsSync('data.json') ? JSON.parse(fs.readFileSync('data.json', 'utf8')) : {};
const now = Math.floor(Date.now() / 1000);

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

// 3. news (USD, high impact), merged with what is saved
const ev = {};
for (const e of old.news?.events || []) ev[e.id] = e;
let until = old.news?.until || 0, from = old.news?.from || 0;
try {
  const week = await (await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {headers: {'User-Agent': 'xauusd-site/1.0'}})).json();
  for (const e of week) {
    const t = Date.parse(e.date);
    until = Math.max(until, t);
    if (e.country != 'USD' || e.impact != 'High') continue;
    const id = `${t}-${e.title}`.replaceAll(' ', '_');
    ev[id] = {id, t, title: e.title, fc: e.forecast || '', prev: e.previous || '', act: ev[id]?.act || ''};
  }
  // the feed runs Sunday to Saturday New York time: count the whole week as covered
  const ny = new Date(until - 5 * 3600e3), dow = ny.getUTCDay();
  until = Date.UTC(ny.getUTCFullYear(), ny.getUTCMonth(), ny.getUTCDate() + (6 - dow), 23, 59) + 5 * 3600e3;
  if (!from) from = until - 7 * 864e5 + 6e4;
} catch (e) { console.log('News feed not reached, keeping saved news:', e.message); }
const keep = Date.now() - 70 * 864e5;
const news = {at: Date.now(), from, until, events: Object.values(ev).filter(e => e.t > keep).sort((a, b) => a.t - b.t)};

fs.writeFileSync('data.json', JSON.stringify({reading, news, built: Date.now()}));
fs.writeFileSync('candles.json', JSON.stringify(L.slice(-300))); // the last 300 hourly candles, for checking against TradingView
console.log(`bias ${reading.bias} price ${reading.price} areas ${reading.zones.length} news ${news.events.length} candles ${L.length}`);
