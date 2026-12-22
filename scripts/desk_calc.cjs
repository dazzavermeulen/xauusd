// Gold desk: works out the 4-hour bias and the live 4-hour areas from gold candles.
// Same rules as model3.py and the Pine indicator:
//  - 4H candles start at 17:00 New York; only finished 4H candles count.
//  - Bias: the last 4H close through a swing high (bullish) or swing low (bearish); a swing has 3 candles either side.
//  - 4H gap (FVG): bigger than 0.15 x the 4H ATR. Gone once a wick fills it, or after 60 days.
//  - 4H high/low: a swing with 3 candles either side. Gone once a 4H candle closes through it, or after 30 days.
// Runs inside the TradingView tab (the scheduled update) and under node for the tests.
// L: [[time_s, open, high, low, close], ...] oldest first; res: 60 or 240; now: seconds.
function deskCalc(L, res, now) {
  const fmt = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'});
  const offs = {};
  const nyOff = t => { // New York's offset from UTC in seconds, e.g. -18000
    const q = Math.floor(t / 3600);
    if (!(q in offs)) {
      const p = Object.fromEntries(fmt.formatToParts(new Date(t * 1000)).map(x => [x.type, +x.value]));
      offs[q] = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 1000 - Math.floor(t / 60) * 60;
    }
    return offs[q];
  };
  const k4 = t => { const o = nyOff(t); return Math.floor((t + o - 61200) / 14400) * 14400 - o + 61200; };
  let B = [];
  if (res == 240) B = L.map(b => b.slice(0, 5));
  else for (const [t, o, h, l, c] of L) {
    const k = k4(t), q = B[B.length - 1];
    if (q && q[0] == k) { q[2] = Math.max(q[2], h); q[3] = Math.min(q[3], l); q[4] = c; }
    else B.push([k, o, h, l, c]);
  }
  B = B.filter(b => b[0] + 14400 <= now); // finished 4H candles only
  const A = []; let v = null;
  B.forEach((b, i) => { const tr = i == 0 ? b[2] - b[3] : Math.max(b[2], B[i - 1][4]) - Math.min(b[3], B[i - 1][4]); v = v == null ? tr : v + (tr - v) / 14; A.push(v); });
  // events in the order model3.ev3 makes them, plus the bias from backtest.htf
  const E = [], flips = []; let sh = null, sl = null;
  for (let i = 2; i < B.length; i++) {
    const ct = i + 1 < B.length ? B[i + 1][0] : B[i][0] + 14400, j = i - 3;
    E.push([ct, 'close', B[i][4]]);
    if (j >= 3) {
      const win = B.slice(j - 3, i + 1);
      if (B[j][2] == Math.max(...win.map(x => x[2]))) { E.push([ct, 'lvl', B[j][2], 'high']); sh = B[j][2]; }
      if (B[j][3] == Math.min(...win.map(x => x[3]))) { E.push([ct, 'lvl', B[j][3], 'low']); sl = B[j][3]; }
    }
    if (sh && B[i][4] > sh) { flips.push([ct, 1]); sh = null; }
    else if (sl && B[i][4] < sl) { flips.push([ct, -1]); sl = null; }
    if (B[i][3] - B[i - 2][2] > .15 * A[i]) E.push([ct, 'fvg', 1, B[i][3], B[i - 2][2]]);
    if (B[i - 2][3] - B[i][2] > .15 * A[i]) E.push([ct, 'fvg', -1, B[i - 2][3], B[i][2]]);
  }
  // walk the candles like model3.run3 does, keeping only the areas still alive
  let Z = [], lc = null, p = 0;
  const feed = t => {
    while (p < E.length && E[p][0] <= t) {
      const e = E[p++];
      if (e[1] == 'close') {
        lc = e[2];
        for (const z of Z) if (z.k == 'lvl') { const s = lc > z.top ? 1 : -1; if (s != z.s) z.gone = 1; }
        Z = Z.filter(z => !z.gone);
      } else if (e[1] == 'fvg') Z.push({k: 'fvg', s: e[2], top: e[3], bot: e[4], born: e[0]});
      else Z.push({k: 'lvl', s: lc > e[2] ? 1 : -1, top: e[2], bot: e[2], born: e[0], w: e[3]});
    }
  };
  for (const [t, o, h, l] of L) {
    feed(t);
    Z = Z.filter(z => t - z.born < (z.k == 'fvg' ? 60 : 30) * 86400 && !(z.k == 'fvg' && (z.s == 1 ? l <= z.bot : h >= z.top)));
    for (const z of Z) if (z.s == 1 ? l <= z.top : h >= z.bot) z.tap = t;
  }
  feed(now);
  Z = Z.filter(z => now - z.born < (z.k == 'fvg' ? 60 : 30) * 86400);
  let i = flips.length - 1;
  while (i > 0 && flips[i - 1][1] == flips[i][1]) i--;
  const r1 = x => Math.round(x * 10) / 10, last = L[L.length - 1];
  return {
    at: now * 1000, price: last[4], bias: flips.length ? flips[flips.length - 1][1] : 0,
    since: flips.length ? flips[i][0] * 1000 : null, lastBreak: flips.length ? flips[flips.length - 1][0] * 1000 : null,
    atr4: r1(A[A.length - 1]), candles: B.length, from: B.length ? B[0][0] * 1000 : null,
    zones: Z.map(z => ({dir: z.s, tf: z.k == 'fvg' ? '4H' : '4H ' + z.w, top: r1(z.top), bot: r1(z.bot), born: z.born * 1000, tap: z.tap ? z.tap * 1000 : null}))
  };
}
if (typeof module != 'undefined') module.exports = deskCalc;
