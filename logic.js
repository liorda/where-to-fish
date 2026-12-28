// Scoring for the fishing app. No page code here, so it can be tested on its own.
const Fish = (() => {
  const TZ = "America/Los_Angeles";
  const lerp = (x, p) => { if (x <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (x <= p[i][0]) { const [a, b] = p[i - 1], [c, d] = p[i]; return b + (d - b) * (x - a) / (c - a); } return p[p.length - 1][1]; };
  const ymd = (day0, i) => { const [y, m, d] = day0.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10); };
  const dow = s => new Date(s + "T00:00:00Z").getUTCDay();
  // hours since midnight of day 0, Pacific time
  const hoursNow = (day0, now = new Date()) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(now).map(x => [x.type, x.value])); return (Date.parse(`${p.year}-${p.month}-${p.day}T00:00Z`) - Date.parse(day0 + "T00:00Z")) / 36e5 + +p.hour + p.minute / 60; };
  const offset = s => { const h = +new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", hour: "2-digit" }).format(new Date(s + "T12:00:00Z")); return h - 12; };
  function sun(date, lat, lon) {
    const r = Math.PI / 180, n = Math.floor(Date.parse(date + "T12:00Z") / 864e5) + 2440588 - 2451545 + .0008, J = n - lon / 360, M = (357.5291 + .98560028 * J) % 360,
      C = 1.9148 * Math.sin(M * r) + .02 * Math.sin(2 * M * r), L = (M + C + 282.9372) % 360, T = J + .0053 * Math.sin(M * r) - .0069 * Math.sin(2 * L * r),
      d = Math.asin(Math.sin(L * r) * Math.sin(23.44 * r)), w = Math.acos((Math.sin(-.833 * r) - Math.sin(lat * r) * Math.sin(d)) / (Math.cos(lat * r) * Math.cos(d))) / r / 360,
      hr = x => ((x - n) * 24 + 12) + offset(date); return [hr(T - w), hr(T + w)];
  }
  const moon = date => { const a = ((Date.parse(date + "T20:00Z") - Date.parse("2000-01-06T18:14Z")) / 864e5) % 29.530588; return { age: a, lit: Math.round((1 - Math.cos(2 * Math.PI * a / 29.530588)) * 50) }; };
  function tideAt(t, h) { for (let i = 1; i < t.length; i++) if (h <= t[i][0]) { const [a, x] = t[i - 1], [b, y] = t[i]; return x + (y - x) * (1 - Math.cos(Math.PI * (h - a) / (b - a))) / 2; } return t[t.length - 1][1]; }
  const HOL = d => { const [y, m, dd] = d.split("-").map(Number); return (m === 1 && dd === 1) || (m === 12 && dd === 25) || (m === 1 && dow(d) === 1 && dd >= 15 && dd <= 21) || (m === 2 && dow(d) === 1 && dd >= 15 && dd <= 21); };

  // Is it legal to fish this water on this date? Rules checked in the 2026 state booklet.
  function legal(s, date, low) {
    const md = date.slice(5);
    if (s.season === "sanpablo" && (md >= "11-01" || md < "02-06")) return { closed: "Closed for the season" };
    if (s.until && date > s.until && md < "05-22") return { closed: "Season closed" };
    if (s.season === "jan1" && md >= "11-01") return { closed: "Opens January 1" };
    if (s.season === "coastal") {
      if (md > "03-07" && md < "12-01") return { closed: "Season closed" };
      if (![0, 3, 6].includes(dow(date)) && !HOL(date) && md !== "12-01" && md !== "03-07") return { closed: "No fishing today", why: "Open only on Wednesdays, weekends and legal holidays." };
    }
    if (s.low) {
      const k = Object.keys(low).find(k => s.low.startsWith(k) || k.startsWith(s.low)), t = k && low[k];
      if (!t) return { note: "Low-flow status not available. Check before you go." };
      if (t[date]) return t[date] === "Open" ? { note: "Open under the state's low-flow call for this date." } : { closed: "Low-flow closure" };
      const last = Object.keys(t).sort().pop();
      return t[last] === "Open" ? { note: "The state has not made its low-flow call for this date yet." } : { closed: "Closed at last check", why: "Low-flow closure in the latest state call. Later dates are not decided." };
    }
    return {};
  }
  // River flow for a step: forecast, else a neighbour's forecast shape, else today's reading
  const kept = new WeakMap();
  function flowAt(s, D, i) { let m = kept.get(s); if (!m || m.fc !== D.fc) kept.set(s, m = { fc: D.fc, a: [] }); return i in m.a ? m.a[i] : m.a[i] = readFlow(s, D, i); }
  function readFlow(s, D, i) {
    const f = s.lid && D.fc[s.lid], now = s.now && s.now.cfs;
    const held = q => { let j = i; while (j >= 0 && q[j] == null) j--; if (j >= 0) return { v: q[j], held: j < i }; j = i; while (j < q.length && q[j] == null) j++; return j < q.length ? { v: q[j], early: true } : null; };
    if (f) { const h = held(f.q); if (h) return { cfs: h.early && now != null ? now : h.v, src: h.held ? "held" : "forecast" }; }
    const p = s.proxy && D.fc[s.proxy];
    if (p && now != null) { const h = held(p.q), base = p.q.find(v => v != null); if (h && base) return { cfs: Math.max(1, Math.round(now * h.v / base)), src: "estimate" }; }
    return now != null ? { cfs: now, src: "reading" } : null;
  }
  // Hours since the river was last too high, from gauge history and the forecast
  function sincePeak(s, D, i, nowH) {
    const top = s.flow[3]; for (let j = i; j >= 0 && j * D.step + D.step > nowH; j--) { const q = flowAt(s, D, j); if (q && q.cfs > top) return (i - j) * D.step; }
    const h = (s.now && s.now.hist) || [], ahead = Math.max(0, i * D.step - nowH); for (let k = 0; k < h.length; k++) if (h[k] > top) return ahead + k * 6; return 999;
  }
  const words = v => v == null ? "" : v >= 70 ? "Good" : v >= 50 ? "Fair" : v >= 30 ? "Poor" : "Skip";
  const recent = (s, date) => { const d = [...(s.pl || []).map(x => isoWeek(x)).filter(Boolean), ...(s.pl2 ? [s.pl2[0]] : [])].filter(x => x <= date).sort(); return d.length ? { on: d[d.length - 1], days: (Date.parse(date) - Date.parse(d[d.length - 1])) / 864e5 } : null; };
  const isoWeek = x => { let m = /(\d{4})-(\d\d)-(\d\d)/.exec(x); if (m) return m[0]; m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(x); return m ? `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[1].padStart(2, 0)}-${m[2].padStart(2, 0)}` : null; };

  // One step is an hour. Rain and tide movement are judged over the three hours around it, so thresholds mean the same at any step length
  function step(s, D, i, plant, nowH) {
    const w = s.wx; if (!w || w.wind[i] == null) return null;
    const S = D.step, side = (3 / S - 1) / 2, near = (a, j) => { while (j >= 0 && a[j] == null) j--; return j < 0 ? 0 : a[j]; };
    const wind = Math.max(w.wind[i], near(w.gust, i) / 1.4), temp = near(w.temp, i), sky = near(w.sky, i);
    let rain = 0; for (let j = Math.max(0, i - side); j <= i + side; j++) rain += w.rain[j] ?? (S === 3 ? near(w.rain, j) : 0);
    let wet = 0; for (let j = Math.max(0, i - 48 / S); j <= i; j++) wet += w.rain[j] || 0;
    const windS = lerp(wind, [[6, 1], [10, .85], [15, .5], [22, .15], [30, 0]]), rainS = lerp(rain, [[0, 1], [.05, .75], [.25, .3], [.6, 0]]), clear = lerp(wet, [[.1, 1], [.6, .75], [1.5, .4], [3, .1]]),
      tempS = lerp(temp, [[30, .1], [40, .6], [48, 1], [75, 1], [90, .5], [100, .1]]);
    let f, cap = 100, x = { wind, rain, temp, wet };
    const tide = () => { const t = D.tides[s.tide]; if (!t) return .5; const m = (i + .5) * S, a = tideAt(t, m - 1.5), b = tideAt(t, m + 1.5); x.move = b - a; return Math.min(1, Math.abs(b - a) / 2.6) * (b > a ? 1 : .85); };
    if (s.t === "surf") {
      const h = s.sea && s.sea.wave[i] != null ? s.sea.wave[i] * s.sh : null; x.surf = h;
      f = [["Waves", h == null ? .4 : lerp(h, [[0, .6], [1.5, 1], [3.5, 1], [5, .55], [7, .12], [8, 0]]), 45], ["Wind", windS, 25], ["Tide movement", tide(), 20], ["Rain and runoff", (rainS + clear) / 2, 10]];
      if (h >= 8) cap = 10; else if (h >= 6) cap = 29; else if (h >= 5) cap = 49;
    } else if (s.t === "lake") {
      const st = plant ? lerp(plant.days, [[0, 1], [14, 1], [30, .7], [60, .4]]) : .4;
      f = [["Wind", windS, 40], ["Rain", rainS, 20], ["Temperature", tempS, 15], ["Recent trout plant", st, 15], ["Cloud cover", lerp(sky, [[0, .6], [60, 1]]), 10]];
    } else if (s.t === "pier") {
      f = [["Tide movement", tide(), 45], ["Wind", windS, 30], ["Water clarity", clear, 15], ["Rain", rainS, 10]];
      // jetties open to ocean swell: waves wash over the rocks, so the caps start lower than on a beach, and no wave forecast means no good score
      if (s.sh) { const h = s.sea && s.sea.wave[i] != null ? s.sea.wave[i] * s.sh : null; x.surf = h; if (h == null) cap = 49; else if (h >= 5) cap = 10; else if (h >= 4) cap = 29; else if (h >= 3) cap = 49; }
    } else if (s.tidal) {
      const q = s.flow && flowAt(s, D, i); if (q) x.flow = q;
      f = [["Tide movement", tide(), 35], ["Wind", windS, 35], ["Water clarity", q ? Math.min(clear, lerp(q.cfs, [[s.flow[2], 1], [s.flow[3], .1]])) : clear, 20], ["Rain", rainS, 10]];
    } else {
      const q = flowAt(s, D, i), [a, b, c, d] = s.flow || []; x.flow = q;
      const known = q && s.flow, fs = known ? lerp(q.cfs, [[a * .6, 0], [a, .35], [b, 1], [c, 1], [(c + d) / 2, .5], [d, .12], [d * 1.4, 0]]) : .45;
      const p = known && flowAt(s, D, Math.max(0, i - 24 / S)), was = known ? (i < 24 / S && s.now && s.now.ago ? s.now.ago : p.cfs) : null, ch = was ? q.cfs / was : 1;
      const hrs = known && s.clr ? sincePeak(s, D, i, nowH) : 999, mud = hrs >= 999 ? 1 : lerp(hrs / s.clr, [[0, 0], [.5, .35], [1, 1]]); if (mud < .9) x.mud = 1;
      f = [["River flow", fs, 50], ["Rising or falling", known ? lerp(ch, [[.7, 1], [1, .85], [1.25, .4], [1.7, .05]]) : .5, 15], ["Water clarity", Math.min(clear, mud), 15], ["Wind and rain", (windS + rainS) / 2, 12], ["Temperature", tempS, 8]];
      if (known && q.cfs > d) cap = 12; else if (mud < .3) cap = 25; else if (mud < .7) cap = 45; else if (known && q.cfs > (c + d) / 2) cap = 45; else if (known && q.cfs < a) cap = 40; if (!known) cap = 60;
    }
    if (s.snow && temp <= 36 && rain > .08) { cap = Math.min(cap, 25); x.snow = 1; }
    if (wind >= 28) cap = Math.min(cap, 20);
    const raw = f.reduce((t, k) => t + k[1] * k[2], 0);
    return { v: Math.round(Math.min(raw, cap)), f, x, cap };
  }
  // Only alerts that make the outing itself unsafe lower a score
  function alertCap(s, e) {
    if (/Tornado|Flash Flood Warning|High Wind Warning|Blizzard|Winter Storm Warning|Avalanche|Extreme/.test(e)) return 15;
    if (/^Flood Warning/.test(e)) return s.t === "river" ? 15 : 40;
    if (s.tide && /Tsunami/.test(e)) return 10; if (s.t === "pier" && /Coastal Flood Warning/.test(e)) return 10;
    if (s.sh) { if (/High Surf Warning|Coastal Flood Warning|Tsunami/.test(e)) return 10; if (/High Surf Advisory/.test(e)) return 29; if (/Beach Hazards|Rip Current/.test(e)) return 45; }
    if (/Wind Advisory/.test(e)) return 45; return 100;
  }
  function day(s, D, d, nowH = -1) {
    const date = ymd(D.day0, d), L = legal(s, date, D.low), [up, down] = sun(date, s.lat, s.lon), per = 24 / D.step, plant = s.t === "lake" ? recent(s, date) : null;
    const al = (s.al || []).map(i => D.alerts[i]).filter(a => a.on.slice(0, 10) <= date && a.to > date + "T05:00" && (s.sh || !/Surf|Beach|Rip/.test(a.e)) && (s.tide || !/Coastal/.test(a.e)));
    const steps = []; for (let k = 0; k < per; k++) { const i = d * per + k, a = k * D.step, r = step(s, D, i, plant, nowH); if (r) steps.push({ i, a, ...r, light: a + D.step > up + D.step / 4 && a < down - D.step / 4, past: i * D.step + D.step <= nowH + D.step / 6 }); }
    const out = { date, L, up, down, plant, al, steps, v: null };
    for (const st of steps) for (const a of al) { const t = `${date}T${String(st.a).padStart(2, 0)}:00`, e = `${date}T${String(st.a + D.step - 1).padStart(2, 0)}:59`; if (a.on <= e && a.to >= t) st.v = Math.min(st.v, alertCap(s, a.e)); }
    // something the score depends on has not arrived yet: no score rather than a guess
    if (s.wait && !L.closed) { for (const st of steps) st.v = null; out.wait = s.wait; return out; }
    const use = steps.filter(x => x.light && !x.past); if (!use.length) { out.late = steps.length > 0; return out; }
    // the best three hours in a row set the day's score, with a little weight on the rest of the day
    const n = Math.min(3 / D.step, use.length), avg = k => use.slice(k, k + n).reduce((t, x) => t + x.v, 0) / n; let top = 0; for (let k = 1; k + n <= use.length; k++) if (avg(k) > avg(top)) top = k;
    const peak = avg(top), mean = use.reduce((t, x) => t + x.v, 0) / use.length, best = out.best = use[top + (n - 1 >> 1)]; let a = use[top].a, b = use[top + n - 1].a + D.step; for (const x of use) { if (x.a === b && x.v >= peak - 5) b += D.step; } for (const x of [...use].reverse()) if (x.a + D.step === a && x.v >= peak - 5) a -= D.step;
    out.win = [Math.max(a, up - .5, nowH - d * 24), Math.min(b, down + .5)]; out.raw = Math.round(.75 * peak + .25 * mean); if (!L.closed) out.v = out.raw; return out;
  }
  // Which kinds of fish a catalog line names. "Bass" alone means black bass: largemouth, smallmouth or spotted
  const KINDS = { trout: /trout|mackinaw/i, steelhead: /steelhead/i, salmon: /kokanee|coho|salmon|chinook/i, bass: /largemouth|smallmouth|spotted|(?<!striped |white )\bbass/i, striper: /striped|white bass/i, perch: /surfperch/i, crab: /crab/i, flat: /halibut|flounder|sand dab/i, corbina: /corbina/i, sturgeon: /sturgeon/i, catfish: /catfish/i, crappie: /crappie|sunfish/i, smelt: /smelt/i, shark: /shark|\bray/i, rockfish: /rockfish|lingcod|cabezon/i };
  const kinds = text => Object.keys(KINDS).filter(k => KINDS[k].test(text));
  function why(s, r) {
    const b = r.best; if (r.L.closed) return r.L.why || ""; if (r.wait) return "Waiting for " + r.wait.join(", "); if (!b) return r.late ? "No daylight left today" : "No forecast"; const x = b.x, p = [];
    if (s.t === "surf") { const h = x.surf; p.push(h == null ? "No wave forecast" : h >= 8 ? `Dangerous surf, about ${Math.round(h)} ft` : h >= 5 ? `Rough surf, about ${Math.round(h)} ft` : `Surf about ${Math.max(1, Math.round(h))} ft`); }
    if (s.t === "pier" && s.sh) { const h = x.surf; p.push(h == null ? "No wave forecast" : h >= 5 ? `Dangerous waves, about ${Math.round(h)} ft` : h >= 3 ? `Rough waves, about ${Math.round(h)} ft` : `Waves about ${Math.max(1, Math.round(h))} ft`); }
    if (s.t === "river" && !s.tidal) { const q = x.flow; if (!q || !s.flow) p.push("No flow reading"); else p.push(q.cfs > s.flow[3] ? "Blown out, too high" : q.cfs > (s.flow[2] + s.flow[3]) / 2 ? "High" : b.x.mud ? "Still muddy after high water" : q.cfs > s.flow[2] ? "A little high" : q.cfs < s.flow[0] ? "Very low" : q.cfs < s.flow[1] ? "Low" : "Good flow"); }
    if (x.snow) p.push("snow"); else if (x.rain >= .1) p.push("rain");
    p.push(x.wind >= 20 ? `strong wind, ${Math.round(x.wind)} mph` : x.wind >= 12 ? `breezy, ${Math.round(x.wind)} mph` : "light wind");
    if (s.t === "lake" && r.plant && r.plant.days <= 21) p.push("trout planted " + (r.plant.days < 7 ? "this week" : r.plant.days < 14 ? "last week" : "this month"));
    if (s.tide && Math.abs(x.move) > 2) p.push(x.move > 0 ? "strong incoming tide" : "strong outgoing tide");
    const t = p.join(", "); return t[0].toUpperCase() + t.slice(1);
  }
  return { day, why, words, sun, moon, tideAt, ymd, dow, hoursNow, flowAt, legal, isoWeek, recent, kinds };
})();
if (typeof module !== "undefined") module.exports = Fish;
