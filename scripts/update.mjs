// Cloud update for the XAUUSD site, run by GitHub Actions (.github/workflows/update.yml).
// 1. Gold 1-hour candles from OANDA (the same feed as the TradingView chart OANDA:XAUUSD), with the owner's demo-account key.
// 2. The 4H bias and the live 4H areas, worked out by desk_calc.cjs (the same rules as the tested model).
// 3. This week's red-folder US news from Forex Factory's free weekly feed. Results ("act") already saved are kept.
// Writes data.json. Needs OANDA_TOKEN; OANDA_HOST defaults to the demo (practice) server.
import fs from 'node:fs';
import {createRequire} from 'node:module';
const deskCalc = createRequire(import.meta.url)('./desk_calc.cjs');

const token = process.env.OANDA_TOKEN, host = process.env.OANDA_HOST || 'https://api-fxpractice.oanda.com';
const side = process.env.OANDA_PRICE || 'M'; // M = mid, B = bid, A = ask
if (!token) { console.log('No OANDA_TOKEN secret yet: nothing to do.'); process.exit(0); }
const old = fs.existsSync('data.json') ? JSON.parse(fs.readFileSync('data.json', 'utf8')) : {};
const now = Math.floor(Date.now() / 1000);

// 1-2. candles and the reading
const r = await fetch(`${host}/v3/instruments/XAU_USD/candles?granularity=H1&count=2500&price=${side}`, {headers: {Authorization: 'Bearer ' + token}});
if (!r.ok) { console.error('OANDA answered', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
const key = {M: 'mid', B: 'bid', A: 'ask'}[side];
const L = (await r.json()).candles.map(c => [Math.floor(Date.parse(c.time) / 1000), +c[key].o, +c[key].h, +c[key].l, +c[key].c]);
if (L.length < 1000) { console.error('Too few candles from OANDA:', L.length); process.exit(1); }
const reading = deskCalc(L, 60, now);
reading.symbol = 'OANDA:XAUUSD';
reading.source = 'oanda-' + key;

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
console.log(`bias ${reading.bias} price ${reading.price} areas ${reading.zones.length} news ${news.events.length} candles ${L.length}`);
