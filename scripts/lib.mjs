export const ptDate = d => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Los_Angeles'}).format(d);
export const quant = (a, q) => { a = [...a].sort((x, y) => x - y); const p = (a.length - 1) * q, i = Math.floor(p); return a[i] + (p - i) * ((a[i + 1] ?? a[i]) - a[i]); };
const Q = [.1, .25, .5, .75, .9], r3 = x => Math.round(x * 1000) / 1000;
const unesc = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&deg;/g, '°').replace(/&bull;/g, '•').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');
export const toText = h => unesc(h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

// The report prints Pacific time as M/D/YYYY H:MM.
const stamp = s => { const m = s?.match(/^(\d+)\/(\d+)\/(\d+) (\d+):(\d+)$/); if (!m) return null; const [, mo, d, y, h, mi] = m;
  return new Date(Date.UTC(+y, mo - 1, +d)).toLocaleDateString('en-US', {weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC'}) + ` at ${h % 12 || 12}:${mi} ${h < 12 ? 'AM' : 'PM'}`; };

export function parsePark(html) {
  const t = toText(html), g = r => t.match(r)?.[1]?.trim() ?? null, num = r => { const v = g(r); return v === null ? null : +v; };
  const cut = Math.max(0, t.indexOf('Daily Conditions Report')), rep = t.slice(cut), now = t.slice(Math.max(0, t.indexOf('Current Conditions')), cut || undefined);
  const o = {
    updated: stamp(g(/Daily Conditions Report.*?Updated:\s*(\d+\/\d+\/\d+ \d+:\d+)/)), hours: g(/Operating Hours:\s*([\d:]+\s*-\s*[\d:]+|Closed)/i),
    liftsOpen: num(/Lifts Open:\s*(\d+)/), trails: num(/Trails Open:\s*(\d+)/), hwy: toText(html.match(/Ski Park Hwy:\s*<\/strong>\s*<\w+[^>]*>([^<]+)</i)?.[1] ?? '').trim() || null,
    s24: num(/24h:\s*([\d.]+)/), s48: num(/48h:\s*([\d.]+)/), s72: num(/72h:\s*([\d.]+)/), season: num(/Season.to.date:\s*([\d.]+)/)};
  o.lifts = ['Marmot', 'Douglas', 'Coyote', 'Gray Butte'].map(n => {
    const c = now.match(new RegExp(n + '((?:(?!Marmot|Douglas|Coyote|Gray Butte|Lodge).)*)'))?.[1] ?? '', T = c.match(/(-?\d+)(?:\.\d+)?\s*°F/), w = c.match(/Wind:\s*(\d+) mph(?:\s*\(G (\d+)\))?/), s = rep.match(new RegExp(n + '\\s+Status:\\s*(\\w+)\\s+Hours:\\s*([\\d:]+-[\\d:]+)?'));
    return {n, status: s?.[1] ?? null, hours: s?.[2] ?? null, t: T ? +T[1] : null, w: w ? +w[1] : null, g: w?.[2] ? +w[2] : null};
  });
  if (o.liftsOpen === null && o.s24 === null) throw Error('page layout not recognised');
  return o;
}

// Station rows carry month/day only; attach the year from the current date.
export function parseStation(html, now = new Date()) {
  const rows = [];
  const names = [...(html.match(/<thead[\s\S]*?<\/thead>/i)?.[0] ?? '').matchAll(/<th[\s\S]*?<\/th>/gi)].map(m => toText(m[0]).trim());
  const ip = names.findIndex(n => /^Pcp1\b/.test(n)), ih = names.findIndex(n => /^SnoHt\b/.test(n));
  if (ip < 0 || ih < 0) throw Error('station table not recognised');
  for (const m of html.matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
    const c = [...m[0].matchAll(/<td[\s\S]*?<\/td>/gi)].map(x => toText(x[0]).trim()), d = c[0]?.match(/^(\d\d)\/(\d\d) (\d\d):(\d\d)$/);
    if (!d) continue;
    const y0 = +ptDate(now).slice(0, 4), y = +d[1] === 12 && +ptDate(now).slice(5, 7) === 1 ? y0 - 1 : y0, v = i => c[i] === '' || isNaN(c[i]) ? null : +c[i];
    rows.push({t: `${y}-${d[1]}-${d[2]}T${d[3]}:${d[4]}`, p: v(ip), h: v(ih)});
  }
  if (!rows.length) throw Error('no station rows');
  return rows.sort((a, b) => a.t < b.t ? -1 : 1);
}

const RANK = ['R-0', 'W', 'VM', 'TS', 'TH', 'R-1 MODIFIED', 'R-1', 'R-2', 'R-3', 'ESC', 'HT', 'RC', 'ROAD CLOSED'];
export function chainSummary(j) {
  const S = j.data.map(x => x.cc).filter(c => c.inService === 'true');
  const worst = (r, f) => {
    const m = S.filter(c => c.location.route === r && f(+c.location.latitude, +c.location.longitude)).map(c => ({c: c.statusData.status.toUpperCase(), where: c.location.locationName})).filter(x => RANK.includes(x.c));
    return m.length ? m.sort((a, b) => RANK.indexOf(b.c) - RANK.indexOf(a.c))[0] : null;
  };
  return [{r: 'Highway 89, I-5 to McCloud', ...worst('SR-89', (a, o) => a > 41.2 && o < -122.1)}, {r: 'I-5, Redding to Weed', ...worst('I-5', a => a > 40.6 && a < 41.46)}];
}

// The WHAT paragraph. Combined products describe several alerts at once ("For the X, ... For the Y, ..."), so keep this alert's part.
export function alertText({event, description}) {
  const paras = (description || '').split(/\n\s*\n/).map(s => s.replace(/\s+/g, ' ').trim()), what = paras.find(s => /^\* WHAT/.test(s)) ?? paras[0] ?? '';
  let t = what.replace(/^\* WHAT\.+\s*/, '');
  const part = t.split(/(?=\bFor the )/).find(s => s.toLowerCase().startsWith('for the ' + event.toLowerCase()));
  if (part) t = part.slice(8 + event.length);
  t = t.replace(/^[\s,.]+/, '').replace(RegExp('^' + event + '\\W+', 'i'), '').trim();
  return t && t[0].toUpperCase() + t.slice(1);
}

export function buildForecast({main, top, uv, nbm, nbmH, ens, ensH, alerts}) {
  const H = main.hourly, days = nbm.daily.time, ft = main.hourly_units?.freezing_level_height === 'm' ? 3.28084 : 1;
  const members = (o, s) => Object.keys(o).filter(k => k.endsWith(s)).map(k => o[k]).filter(r => r.every(x => x != null)).map(r => r.map(r3));
  const cut = k => days.map((_, d) => uv.hourly[k].slice(d * 24 + 8, d * 24 + 18));
  // Night before ski day d: 4 PM to 9 AM. Hourly totals cover the preceding hour, so 17:00 through 09:00.
  const night = (time, v, d) => { const e = time.indexOf(days[d] + 'T09:00'); if (e < 16) return null; const w = v.slice(e - 16, e + 1); return w.some(x => x == null) ? null : w.reduce((a, b) => a + b, 0); };
  const eh = ensH?.hourly, em = eh ? Object.keys(eh).filter(k => k.startsWith('precipitation')) : [];
  const on = {l: days.map((_, d) => night(nbmH.hourly.time, nbmH.hourly.precipitation, d)), n: days.map((_, d) => night(nbmH.hourly.time, nbmH.hourly.snowfall, d)),
    q: days.map((_, d) => { const v = em.map(k => night(eh.time, eh[k], d)).filter(x => x != null); return v.length > 40 ? Q.map(q => r3(quant(v, q))) : null; })};
  const D = {pulled: new Date().toISOString(), days, t: H.temperature_2m, rh: H.relative_humidity_2m, w: H.wind_speed_10m, g: H.wind_gusts_10m, wd: H.wind_direction_10m, rw: H.wind_speed_775hPa, rd: H.wind_direction_775hPa,
    fz: H.freezing_level_height.map(x => x == null ? x : Math.round(x * ft)), cc: H.cloud_cover, vis: H.visibility, p: H.precipitation, tt: top.hourly.temperature_2m, th: top.hourly.relative_humidity_2m,
    uv: cut('uv_index'), uvc: cut('uv_index_clear_sky'), nl: nbm.daily.precipitation_sum, ns: nbm.daily.snowfall_sum, gefs: members(ens.daily, 'ncep_gefs025'), ec: members(ens.daily, 'ecmwf_ifs025_ensemble'), on,
    alerts: (alerts?.features ?? []).map(({properties: p}) => ({event: p.event, onset: p.onset || p.effective, ends: p.ends || p.expires, text: alertText(p)}))};
  const bad = ['t', 'rh', 'w', 'g', 'rw', 'fz', 'vis', 'p', 'tt'].filter(k => D[k].length !== 56 || D[k].some(x => x == null)).concat(['nl', 'ns'].filter(k => D[k].some(x => x == null)));
  if (days.length !== 7 || bad.length || !D.gefs.length || !D.ec.length) throw Error('Incomplete forecast: ' + bad.join(', '));
  return D;
}

// Forecasts for the next three full days, issued today.
export const forecastRow = (D, today) => D.days.map((day, d) => ({day, d})).filter(x => x.day > today).slice(0, 3)
  .map(({day, d}) => ({day, q: Q.map(q => r3(quant([...D.gefs, ...D.ec].map(m => m[d]), q))), nbm: D.nl[d]}));

export function score(fc, obs) {
  const daily = {};
  // Calendar day total: 01:00 through 00:00 next day, each covering the preceding hour.
  for (const [t, [p]] of Object.entries(obs)) { if (p == null) continue; const e = new Date(t + ':00Z'); e.setUTCMinutes(-1); const k = e.toISOString().slice(0, 10); (daily[k] ??= []).push(p); }
  const rows = [];
  for (const [, f] of Object.entries(fc).sort()) { const x = f[0]; if (!x || (daily[x.day]?.length ?? 0) < 22) continue; rows.push({day: x.day, q: x.q, nbm: x.nbm, o: r3(daily[x.day].reduce((a, b) => a + b, 0))}); }
  const wet = rows.filter(r => r.o >= .05 || r.q[2] >= .05), sum = f => wet.reduce((a, r) => a + f(r), 0);
  const fm = sum(r => r.q[2]), o = sum(r => r.o), nb = sum(r => r.nbm);
  return {n: wet.length, need: 15, cover: wet.length ? wet.filter(r => r.o >= r.q[1] && r.o <= r.q[3]).length / wet.length : null,
    ens: o ? r3(fm / o) : null, nbm: o ? r3(nb / o) : null, factor: wet.length >= 15 && fm > 0 && o > 0 ? Math.min(2, Math.max(.5, r3(o / fm))) : null, rows: rows.slice(-10)};
}
