// Builds site/data/latest.json (forecast, conditions, alerts, verification) and appends to log/.
// Needs Node 20+ and Chrome (for the ski park page). No npm packages.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {parsePark, parseStation, chainSummary, buildForecast, forecastRow, score, ptDate} from './lib.mjs';

const UA = {headers: {'User-Agent': 'shasta-ski-forecast (personal, non-commercial; github.com/' + (process.env.GITHUB_REPOSITORY || 'local') + ')'}};
const get = async (u, kind = 'json') => {
  for (let i = 0; ; i++) try {
    const r = await fetch(u, {...UA, signal: AbortSignal.timeout(60000)});
    if (!r.ok) throw Error(r.status + ' ' + u);
    return await r[kind]();
  } catch (e) { if (i === 2) throw e; await new Promise(s => setTimeout(s, 5000 * (i + 1))); }
};
const soft = async (name, f) => { try { return await f(); } catch (e) { console.warn('::warning::' + name + ' unavailable: ' + e.message); return null; } };
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f)); } catch { return d; } };

const q = 'latitude=41.3208&longitude=-122.2039&timezone=America%2FLos_Angeles&forecast_days=7&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch';
const F = 'https://api.open-meteo.com/v1/forecast?' + q, G = '&models=gfs_seamless', N = '&models=ncep_nbm_conus&elevation=1676';
const E = 'https://ensemble-api.open-meteo.com/v1/ensemble?' + q + '&elevation=1676&models=ncep_gefs025,ecmwf_ifs025_ensemble';
const main = await get(F + G + '&elevation=1676&temporal_resolution=hourly_3&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,wind_speed_775hPa,wind_direction_775hPa,freezing_level_height,cloud_cover,visibility,precipitation');
const top = await get(F + G + '&elevation=2297&temporal_resolution=hourly_3&hourly=temperature_2m,relative_humidity_2m');
const uv = await get(F + G + '&elevation=1676&hourly=uv_index,uv_index_clear_sky');
const nbm = await get(F + N + '&daily=precipitation_sum,snowfall_sum');
const nbmH = await get(F + N + '&past_days=1&hourly=precipitation,snowfall');
const ens = await get(E + '&daily=precipitation_sum');
const ensH = await soft('Hourly ensemble', () => get(E + '&past_days=1&hourly=precipitation'));

const alerts = await soft('NWS alerts', () => get('https://api.weather.gov/alerts/active?point=41.3208,-122.2039'));
const station = await soft('Old Ski Bowl', async () => parseStation(await get('https://www.shastaavalanche.org/weather/stations/old-ski-bowl', 'text')));
const chains = await soft('Caltrans', async () => chainSummary(await get('https://cwwp2.dot.ca.gov/data/d2/cc/ccStatusD02.json')));
const readPark = () => parsePark(execFileSync(process.env.CHROME || 'google-chrome',
  ['--headless=new', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=25000', '--dump-dom', 'https://www.skipark.com/winter/conditions'],
  {encoding: 'utf8', maxBuffer: 5e7, timeout: 90000, stdio: ['ignore', 'pipe', 'ignore']}));
const gaps = p => p ? p.lifts.filter(l => l.t === null || l.w === null).length : 9;
let park = await soft('Ski park', async () => readPark());
// The lift sensors load separately. If one is missing, read the page once more and keep the fuller copy.
if (gaps(park)) { const again = await soft('Ski park, second read', async () => readPark()); if (gaps(again) < gaps(park)) park = again; }

const D = buildForecast({main, top, uv, nbm, nbmH, ens, ensH, alerts});

// Logs: station hours, and one forecast per day (the first run after 4 AM Pacific).
const obs = read('log/obs.json', {});
for (const r of station || []) obs[r.t] = [r.p, r.h];
const fc = read('log/forecasts.json', {}), today = ptDate(new Date());
const hour = +new Intl.DateTimeFormat('en-US', {timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23'}).format(new Date());
if (hour >= 4 && !fc[today]) fc[today] = forecastRow(D, today);
D.ver = score(fc, obs);
const last = station?.at(-1);
D.cond = {...park, asof: new Date().toISOString(), depth: last ? {v: last.h, t: last.t} : null, chains};

fs.mkdirSync('site/data', {recursive: true});
fs.copyFileSync('index.html', 'site/index.html');
fs.writeFileSync('site/data/latest.json', JSON.stringify(D));
fs.mkdirSync('log', {recursive: true});
fs.writeFileSync('log/obs.json', JSON.stringify(obs, null, 0).replace(/\],/g, '],\n'));
fs.writeFileSync('log/forecasts.json', JSON.stringify(fc, null, 0).replace(/\}\],/g, '}],\n'));
console.log('Built', D.pulled, '| park', !!park, 'lift sensors missing', park ? gaps(park) : 'all', '| station', station?.length || 0, '| chains', !!chains, '| scored days', D.ver.n);
