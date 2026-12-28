// Collects the forecast straight from the public services, in the browser.
const Live = (() => {
  const DAYS = 8, STEP = 1, N = DAYS * 24 / STEP, TZ = "America/Los_Angeles";
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const wall = t => { const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
  const off = new Map(), offset = t => { const k = Math.floor(t / 36e5); if (!off.has(k)) off.set(k, Date.parse(wall(k * 36e5) + "Z") - k * 36e5); return off.get(k); };
  const hours = (t, zero) => (t + offset(t) - zero) / 36e5;
  const wait = ms => new Promise(r => setTimeout(r, ms)), rnd = (v, n = 0) => v == null ? null : +v.toFixed(n);
  async function get(u, tries = 3) {
    for (let i = 0; i < tries; i++) {
      const c = new AbortController(), tm = setTimeout(() => c.abort(), 25000);
      try { const r = await fetch(u, { signal: c.signal }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch { } finally { clearTimeout(tm); }
      if (i < tries - 1) await wait(900 * (i + 1));
    }
    return null;
  }
  async function pool(list, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; await f(list[k], k); } })); }
  const dur = p => { const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(p) || []; return (+m[1] || 0) * 24 + (+m[2] || 0); };
  function series(p, key, how, conv, zero) {
    const out = Array.from({ length: N }, () => []);
    for (const v of (p[key] || {}).values || []) {
      if (v.value == null) continue; const [a, b] = v.validTime.split("/"), h0 = hours(Date.parse(a), zero), len = Math.max(1, dur(b));
      for (let h = 0; h < len; h++) { const i = Math.floor((h0 + h) / STEP); if (i >= 0 && i < N) out[i].push(how === "sum" ? v.value / len : v.value); }
    }
    const f = { max: x => Math.max(...x), mean: x => x.reduce((a, b) => a + b, 0) / x.length, sum: x => x.reduce((a, b) => a + b, 0) }[how];
    return out.map(x => x.length ? conv(f(x)) : null);
  }
  async function weather(s, zero) {
    let g = await get("https://api.weather.gov/gridpoints/" + s.grid);
    if (!g) { const p = await get(`https://api.weather.gov/points/${s.lat},${s.lon}`, 2); g = p && await get(p.properties.forecastGridData, 2); }
    if (!g) return null; const p = g.properties, q = (k, h, c) => series(p, k, h, c, zero);
    const w = { upd: p.updateTime, wind: q("windSpeed", "mean", v => rnd(v * .621371)), gust: q("windGust", "max", v => rnd(v * .621371)), dir: q("windDirection", "max", v => Math.trunc(Math.floor(v / 22.5) * 22.5)), temp: q("temperature", "mean", v => rnd(v * 9 / 5 + 32)), pop: q("probabilityOfPrecipitation", "max", v => rnd(v)), rain: q("quantitativePrecipitation", "sum", v => rnd(v / 25.4, 3)), sky: q("skyCover", "mean", v => rnd(v)) };
    return w.wind.some(v => v != null) ? w : null;
  }
  async function marine(list, day0, nowH) {
    const u = "https://marine-api.open-meteo.com/v1/marine?" + new URLSearchParams({ latitude: list.map(s => s.lat).join(), longitude: list.map(s => (s.lon - .03).toFixed(3)).join(), hourly: "wave_height,wave_period,sea_surface_temperature", forecast_days: DAYS, timezone: TZ, length_unit: "imperial", temperature_unit: "fahrenheit", cell_selection: "sea" });
    let d = await get(u); if (!d) return {}; if (!Array.isArray(d)) d = [d]; const out = {};
    d.forEach((x, k) => { const h = x.hourly; if (!h || h.time[0].slice(0, 10) !== day0) return; const pick = (n, r) => Array.from({ length: N }, (_, i) => { const a = h[n].slice(i * STEP, (i + 1) * STEP).filter(v => v != null); return a.length ? rnd(a.reduce((p, q) => p + q, 0) / a.length, r) : null; }); out[list[k].id] = { wave: pick("wave_height", 1), per: pick("wave_period", 0), sst: pick("sea_surface_temperature", 0)[Math.min(24 / STEP - 1, Math.floor(nowH / STEP))] }; });
    return out;
  }
  async function tide(st, day0) {
    const d = i => Fish.ymd(day0, i).replace(/-/g, ""), u = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?" + new URLSearchParams({ station: st, product: "predictions", datum: "MLLW", begin_date: d(-1), end_date: d(DAYS), time_zone: "lst_ldt", units: "english", format: "json", interval: "hilo" }), z = Date.parse(day0 + "T00:00Z");
    for (let i = 0; i < 3; i++) { const r = await get(u, 2); if (r && r.predictions) return r.predictions.map(x => [rnd((Date.parse(x.t.replace(" ", "T") + "Z") - z) / 36e5, 2), rnd(+x.v, 1), x.type]); await wait(1500); }
    return null;
  }
  async function gauges(ids, now) {
    const out = {}, d = await get("https://waterservices.usgs.gov/nwis/iv/?format=json&period=P6D&parameterCd=00060,00010&sites=" + ids.join()); if (!d) return null;
    for (const t of d.value.timeSeries) {
      const id = t.sourceInfo.siteCode[0].value, best = t.values.map(v => v.value).sort((a, b) => b.length - a.length)[0] || [], v = best.map(x => [Date.parse(x.dateTime), +x.value]).filter(x => x[1] > -900), l = v[v.length - 1];
      if (!l || now - l[0] > 18 * 36e5) continue; const o = out[id] = out[id] || {};
      if (t.variable.variableCode[0].value === "00060") { const a = l[0] - 864e5; o.cfs = rnd(l[1]); o.ago = rnd(v.reduce((b, x) => Math.abs(x[0] - a) < Math.abs(b[0] - a) ? x : b)[1]); o.at = wall(l[0]); o.hist = Array.from({ length: 24 }, (_, k) => rnd(v.reduce((m, x) => { const h = (now - x[0]) / 36e5; return h >= 6 * k && h < 6 * k + 6 ? Math.max(m, x[1]) : m; }, 0))); }
      else o.f = rnd(l[1] * 9 / 5 + 32);
    }
    return out;
  }
  async function river(lid, zero) {
    const d = await get(`https://api.water.noaa.gov/nwps/v1/gauges/${lid}/stageflow/forecast`); if (!d || !d.data || !d.data.length) return null;
    const k = d.secondaryUnits === "kcfs" ? 1000 : 1, a = Array.from({ length: N }, () => []); for (const x of d.data) if (x.secondary >= 0) { const i = Math.floor(hours(Date.parse(x.validTime), zero) / STEP); if (i >= 0 && i < N) a[i].push(x.secondary * k); }
    if (!a.some(x => x.length)) return null; const q = a.map(x => x.length ? rnd(x.reduce((p, q) => p + q, 0) / x.length) : null);
    // forecasts come every few hours: draw a straight line between them
    for (let i = 0, l = -1; i < N; i++) if (q[i] != null) { if (l >= 0) for (let j = l + 1; j < i; j++) q[j] = rnd(q[l] + (q[i] - q[l]) * (j - l) / (i - l)); l = i; }
    return { iss: d.issuedTime, q };
  }
  // Slide an older forecast so its first step is today's midnight
  const slide = (a, n) => a ? a.slice(n).concat(Array(Math.min(n, a.length)).fill(null)) : a;
  function shift(D, day0) {
    const d = Math.round((Date.parse(day0) - Date.parse(D.day0)) / 864e5); if (!d) return D; if (d < 0 || d >= DAYS) return null; const n = d * 24 / D.step, S = o => { const r = {}; for (const k in o) r[k] = Array.isArray(o[k]) ? slide(o[k], n) : o[k]; return r; };
    return { ...D, day0, tides: Object.fromEntries(Object.entries(D.tides).map(([k, t]) => [k, t && t.map(p => [rnd(p[0] - d * 24, 2), p[1], p[2]])])), fc: Object.fromEntries(Object.entries(D.fc).map(([k, f]) => [k, { ...f, q: slide(f.q, n) }])), spots: D.spots.map(s => ({ ...s, wx: s.wx && S(s.wx), sea: s.sea && S(s.sea) })) };
  }
  const today = () => wall(Date.now()).slice(0, 10);
  /* first: ids to collect first. show(data, finished) runs as soon as there is something to list, then again as slower
     services answer. A spot still missing something its score depends on carries wait: [names], and gets no score yet. */
  async function collect(SPOTS, old, first, show, tick) {
    const now = Date.now(), made = wall(now), day0 = made.slice(0, 10), zero = Date.parse(day0 + "T00:00Z"), nowH = hours(now, zero); old = old && old.step === STEP ? shift(old, day0) : null;
    const before = new Map((old ? old.spots : []).map(s => [s.id, s])), uniq = k => [...new Set(SPOTS.map(s => s[k]).filter(Boolean))], T = uniq("tide"), F = uniq("lid"), want = new Set(first), A = SPOTS.filter(s => want.has(s.id)), B = SPOTS.filter(s => !want.has(s.id));
    const D = { made: old ? old.made : made, day0, step: STEP, tides: { ...(old && old.tides) }, fc: { ...(old && old.fc) }, low: {}, alerts: old ? old.alerts : [], fresh: {} }, fails = [], wx = new Map(), got = new Set(); // got: everything that has answered or given up
    let sea = {}, g = null, state = null, al = null, done = 0, shown = false, timer = null, over = false, near = false; const total = SPOTS.length + T.length + F.length + 4;
    const put = () => {
      const st = state || (old && old.state) || {}; D.state = st; D.low = st.low || {};
      D.spots = SPOTS.map(s => {
        const o = { ...s }, b = before.get(s.id) || {}, z = new Set(s.z), w = [], need = (k, have, name) => { if (!got.has(k) && !have) w.push(name); };
        o.wx = wx.get(s.id) || b.wx || null; if (s.sh) o.sea = sea[s.id] || b.sea; if (s.g) { const n = g ? g[s.g] : b.now; if (n) o.now = n; } if ((st.plants || {})[s.id]) o.pl = st.plants[s.id]; if ((st.extra || {})[s.id]) o.pl2 = st.extra[s.id];
        o.al = al ? D.alerts.flatMap((a, i) => a.z.some(q => z.has(q)) ? [i] : []) : b.al || [];
        need("wx " + s.id, o.wx, "weather"); need("alerts", old, "weather alerts"); if (s.t === "lake" || s.t === "river") need("state", old && old.state, s.t === "lake" ? "trout plants" : "closures"); if (s.sh) need("waves", o.sea, "waves"); if (s.g) need("gauges", o.now, "river gauge");
        for (const f of [s.lid, s.proxy]) if (f) need("fc " + f, D.fc[f], "river forecast"); if (s.tide) need("tide " + s.tide, D.tides[s.tide], "tides"); if (w.length) o.wait = [...new Set(w)]; return o;
      });
      const span = a => a.length ? [a.sort()[0], a[a.length - 1]] : null, i = x => wall(Date.parse(x));
      D.fresh = { weather: span(D.spots.filter(s => s.wx && (want.has(s.id) || wx.size > want.size)).map(s => i(s.wx.upd))), alerts: al ? made : old && old.fresh.alerts, waves: Object.keys(sea).length ? made : old && old.fresh.waves, gauges: span(D.spots.filter(s => s.now && s.now.at).map(s => s.now.at)), rivers: span(Object.values(D.fc).map(f => i(f.iss))), low: st.lowUpdated, lowMade: st.lowMade, plants: st.plantsMade }; D.fails = [...fails];
    };
    const send = end => { shown = true; put(); show({ ...D, tides: { ...D.tides }, fc: { ...D.fc } }, end); };
    // first look: all nearby weather is in, or 5 seconds have passed and some is. After that, at most one redraw every 2 seconds
    const look = () => { if (over || timer || !wx.size) return; if (shown) timer = setTimeout(() => { timer = null; if (!over) send(false); }, 2000); else if (near || Date.now() - now >= 5000) send(false); };
    const ok = k => { got.add(k); done++; if (tick) tick(Math.min(1, done / total)); if (k.slice(0, 3) !== "wx " || want.has(k.slice(3))) look(); }, cells = new Map(), cell = s => { if (!cells.has(s.grid)) cells.set(s.grid, weather(s, zero)); return cells.get(s.grid); }, // neighbors share one forecast square
      grab = s => cell(s).then(w => { if (w) wx.set(s.id, w); ok("wx " + s.id); }), late = setTimeout(look, 5000);
    await Promise.all([pool(A, 8, grab).then(() => { near = true; look(); return pool(B, 6, grab); }),
      pool(T, 5, async t => { const r = await tide(t, day0); if (r) D.tides[t] = r; else if (!D.tides[t]) { D.tides[t] = null; fails.push("tide " + t); } ok("tide " + t); }),
      pool(F, 5, async f => { const r = await river(f, zero); if (r) D.fc[f] = r; ok("fc " + f); }),
      marine(SPOTS.filter(s => s.sh), day0, nowH).then(r => { sea = r; if (!Object.keys(sea).length) fails.push("waves"); ok("waves"); }),
      gauges(uniq("g"), now).then(r => { g = r; if (!g) fails.push("gauges"); ok("gauges"); }),
      get("state.json?t=" + Math.floor(now / 6e5)).then(r => { state = r; ok("state"); }),
      get("https://api.weather.gov/alerts/active?area=CA").then(r => { al = r; if (al) D.alerts = al.features.map(({ properties: p }) => ({ e: p.event, on: wall(Date.parse(p.onset || p.effective)), to: wall(Date.parse(p.ends || p.expires)), z: p.geocode.UGC || [] })); else fails.push("alerts"); ok("alerts"); })]);
    over = true; clearTimeout(timer); clearTimeout(late);
    if (A.length && A.filter(s => wx.has(s.id)).length < A.length / 2) { if (!shown) return null; fails.push("weather"); } else D.made = made; // no usable connection: keep what we had, with its own age
    send(true); return D;
  }
  return { collect, shift, today, wall };
})();
if (typeof module !== "undefined") module.exports = Live;
