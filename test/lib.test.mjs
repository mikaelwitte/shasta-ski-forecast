import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePark, parseStation, chainSummary, buildForecast, forecastRow, score, alertText} from '../scripts/lib.mjs';

const park = `<style>.x{}</style><h2>Current Conditions</h2><div><b>Douglas</b><span>24°F</span><span>Wind: 1 mph (G 2) • 132°</span></div><div><b>Coyote</b><span>22°F</span><span>Wind: 3 mph (G 5) &bull; 336°</span></div><div><b>Gray Butte</b><span>19&deg;F</span><span>Wind: 16 mph (G 33) • 286°</span></div><div><b>Marmot</b><span>25°F</span><span>Wind: 0 mph • 0°</span></div>
<h2>Daily Conditions Report</h2><p><strong>Operating Hours:</strong> 9-4</p><p><strong>Twilight Skiing:</strong> Closed</p><p><strong>Updated:</strong> 12/26/2026 18:56:25</p><p><strong>Trails Open:</strong> 25</p><p><strong>Lifts Open:</strong> 4</p><p><strong>Ski Park Hwy:</strong> <span>AWD or Chains Advised</span> Chains/4WD advised.</p><p>Weather: Sunny</p><h3>Snow Totals</h3><b>24h:</b> 21"<b>48h:</b> 21"<b>72h:</b> 21"<b>Month‑to‑date:</b> 30.5"<b>Season‑to‑date:</b> 30.5"
<h3>Douglas</h3><b>Status:</b> Closed<b>Hours:</b> 9-4<h3>Marmot</h3><b>Status:</b> Open<b>Hours:</b> 9-4<h3>Coyote</h3><b>Status:</b> Closed<b>Hours:</b> 9:30-3:30<h3>Gray Butte</h3><b>Status:</b> Closed<b>Hours:</b> 10-3`;
test('ski park page', () => {
  const p = parsePark(park);
  assert.deepEqual([p.liftsOpen, p.trails, p.s24, p.season, p.hours, p.hwy, p.updated], [4, 25, 21, 30.5, '9-4', 'AWD or Chains Advised', 'Saturday, Dec 26 at 6:56 PM']);
  assert.deepEqual(p.lifts[3], {n: 'Gray Butte', status: 'Closed', hours: '10-3', t: 19, w: 16, g: 33});
  assert.deepEqual(p.lifts[0], {n: 'Marmot', status: 'Open', hours: '9-4', t: 25, w: 0, g: null});
  const q = parsePark(park.replace('<span>24°F</span><span>Wind: 1 mph (G 2) • 132°</span>', '<span>--</span><span>Wind: 3 mph • 325°</span>'));
  assert.deepEqual(q.lifts[1], {n: 'Douglas', status: 'Closed', hours: '9-4', t: null, w: 3, g: null}); assert.equal(q.lifts[3].t, 19);
  assert.throws(() => parsePark('<p>Redesigned</p>'));
});
const th = ['Time (PST)', 'Temp °F', 'Pcp1 in', 'PcpSum in', 'SnoHt in'].map(x => `<th><span>${x.split(' ')[0]}</span> <span>${x.split(' ')[1]}</span></th>`).join('');
const tbl = r => `<table><thead><tr>${th}</tr></thead><tbody>${r.map(x => '<tr>' + x.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table>`;
test('station table, including the new year', () => {
  const r = parseStation(tbl([['01/01 00:00', '19', '0.05', '1', '64.1'], ['12/31 23:00', '18', '0', '1', '']]), new Date('2027-01-01T09:00Z'));
  assert.deepEqual(r, [{t: '2026-12-31T23:00', p: 0, h: null}, {t: '2027-01-01T00:00', p: .05, h: 64.1}]);
});
test('chain controls take the worst sign on the route', () => {
  const cc = (route, latitude, longitude, status) => ({cc: {inService: 'true', location: {route, latitude, longitude, locationName: status}, statusData: {status}}});
  const c = chainSummary({data: [cc('SR-89', '41.25', '-122.13', 'R-0'), cc('SR-89', '41.27', '-122.21', 'R-2'), cc('SR-89', '40.1', '-121', 'R-3'), cc('I-5', '41.0', '-122.4', 'R-1 Modified')]});
  assert.equal(c[0].c, 'R-2'); assert.equal(c[1].c, 'R-1 MODIFIED');
});
test('overnight window and ensemble range', () => {
  const days = [...Array(7)].map((_, i) => `2027-01-0${i + 1}`), hrs = ds => ds.flatMap(d => [...Array(24)].map((_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
  const ht = hrs(['2026-12-31', ...days]), a = (n, v) => Array(n).fill(v), H = {};
  for (const k of ['temperature_2m', 'relative_humidity_2m', 'wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m', 'wind_speed_775hPa', 'wind_direction_775hPa', 'freezing_level_height', 'cloud_cover', 'visibility', 'precipitation']) H[k] = a(56, 1);
  const ensH = {time: ht}, daily = {}; for (let i = 0; i < 50; i++) { ensH['precipitation_member' + i] = a(192, i / 100); daily[`precipitation_sum_member${i}_${i % 2 ? 'ncep_gefs025' : 'ecmwf_ifs025_ensemble'}`] = a(7, i / 10); }
  const D = buildForecast({main: {hourly: H}, top: {hourly: H}, uv: {hourly: {uv_index: a(168, 1), uv_index_clear_sky: a(168, 1)}}, nbm: {daily: {time: days, precipitation_sum: a(7, 1), snowfall_sum: a(7, 10)}}, nbmH: {hourly: {time: ht, precipitation: a(192, .1), snowfall: a(192, 1)}}, ens: {daily}, ensH: {hourly: ensH}, alerts: null});
  assert.equal(D.on.n[0], 17); assert.equal(D.on.n[6], 17); assert.ok(Math.abs(D.on.q[0][2] - 17 * .245) < .01);
  assert.equal(D.gefs.length + D.ec.length, 50);
  assert.deepEqual(forecastRow(D, '2027-01-01').map(x => x.day), ['2027-01-02', '2027-01-03', '2027-01-04']);
  H.visibility = a(56, null); assert.throws(() => buildForecast({main: {hourly: H}, top: {hourly: H}, uv: {hourly: {uv_index: [], uv_index_clear_sky: []}}, nbm: {daily: {time: days, precipitation_sum: a(7, 1), snowfall_sum: a(7, 1)}}, nbmH: {hourly: {time: ht, precipitation: a(192, 0), snowfall: a(192, 0)}}, ens: {daily}, ensH: null, alerts: null}));
});
test('verification: calendar day, coverage and factor', () => {
  const obs = {}, fc = {};
  for (let i = 1; i <= 16; i++) { const d = new Date(Date.UTC(2027, 0, i)), k = d.toISOString().slice(0, 10), y = new Date(d - 864e5).toISOString().slice(0, 10);
    for (let h = 1; h <= 24; h++) obs[new Date(+d + h * 36e5).toISOString().slice(0, 16)] = [.05, 60];
    fc[y] = [{day: k, q: i % 2 ? [.5, .8, 1, 1.3, 2] : [.5, .8, 1, 1.1, 2], nbm: 1.2}]; }
  const v = score(fc, obs);
  assert.equal(v.n, 16); assert.equal(v.rows[0].o, 1.2); assert.equal(v.cover, .5); assert.equal(v.factor, 1.2); assert.equal(v.nbm, 1); assert.equal(score({}, {}).n, 0);
});
test('alert text keeps only its own part', () => {
  const description = '* WHAT...For the Winter Weather Advisory Above 4000 Feet, snow.\nAdditional snow accumulations up to 6 inches. Winds gusting as high\nas 40 mph. For the Winter Storm Warning, heavy snow expected. Total\nsnow accumulations between 2 and 4 feet. Winds gusting as high as\n65 mph.\n\n* WHERE...Siskiyou';
  assert.equal(alertText({event: 'Winter Storm Warning', description}), 'Heavy snow expected. Total snow accumulations between 2 and 4 feet. Winds gusting as high as 65 mph.');
  assert.equal(alertText({event: 'Winter Weather Advisory', description}), 'Above 4000 Feet, snow. Additional snow accumulations up to 6 inches. Winds gusting as high as 40 mph.');
  assert.equal(alertText({event: 'Avalanche Watch', description: 'AVAMFR\n\nThe Center has issued a watch\n\n* WHAT...AVALANCHE WATCH. The Forest Service has issued an avalanche watch.\n\n* WHERE...'}), 'The Forest Service has issued an avalanche watch.');
  assert.equal(alertText({event: 'High Wind Warning', description: '* WHAT...West winds 40 mph.'}), 'West winds 40 mph.');
  assert.equal(alertText({event: 'X', description: null}), '');
});
