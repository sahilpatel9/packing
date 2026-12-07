// Place search and daily weather from Open-Meteo (free, no account or key).
// Only the place name and its coordinates are sent.

const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';

// Days ahead (counting today) that we ask the forecast for. The service offers 16;
// one is held back so a destination a day behind your clock is still in range.
export const FORECAST_SPAN = 15;
const TYPICAL_YEARS = 5;

// ---- Dates are handled as 'YYYY-MM-DD' strings and UTC arithmetic, so time zones cannot shift them.
const toUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromUTC(toUTC(iso) + n * 86400000);
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dateRange(start, end) {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}
function shiftYears(iso, years) {
  const [y, m, d] = iso.split('-').map(Number);
  const day = m === 2 && d === 29 ? 28 : d;
  return `${y - years}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

async function getJSON(base, params) {
  let res;
  try {
    res = await fetch(`${base}?${new URLSearchParams(params)}`);
  } catch {
    throw new Error('Could not reach the weather service. Check your connection and try again.');
  }
  if (!res.ok) throw new Error(`The weather service returned an error (${res.status}). Try again in a moment.`);
  return res.json();
}

export async function searchPlaces(name) {
  const data = await getJSON(GEO, { name, count: 6, language: 'en', format: 'json' });
  return (data.results || []).map((r) => ({
    id: r.id,
    name: r.name,
    region: r.admin1 || '',
    country: r.country || '',
    lat: r.latitude,
    lon: r.longitude,
    elevation: r.elevation ?? 0,
  }));
}

function skyFromCode(code) {
  if (code == null) return 'cloud';
  if (code >= 95) return 'storm';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  return code >= 2 ? 'cloud' : 'sun';
}

const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

async function fetchForecast(place, start, end) {
  const data = await getJSON(FORECAST, {
    latitude: place.lat,
    longitude: place.lon,
    start_date: start,
    end_date: end,
    timezone: 'auto',
    daily: 'temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,precipitation_probability_max,snowfall_sum,wind_speed_10m_max,uv_index_max,weather_code',
  });
  const d = data.daily;
  const days = [];
  d.time.forEach((date, i) => {
    if (d.temperature_2m_max[i] == null || d.temperature_2m_min[i] == null) return;
    days.push({
      date,
      tMax: r1(d.temperature_2m_max[i]),
      tMin: r1(d.temperature_2m_min[i]),
      feelsMax: r1(d.apparent_temperature_max[i] ?? d.temperature_2m_max[i]),
      feelsMin: r1(d.apparent_temperature_min[i] ?? d.temperature_2m_min[i]),
      precip: r1(d.precipitation_sum[i] ?? 0),
      precipProb: d.precipitation_probability_max[i],
      snow: r1(d.snowfall_sum[i] ?? 0),
      wind: r1(d.wind_speed_10m_max[i] ?? 0),
      uv: r1(d.uv_index_max[i]),
      sky: skyFromCode(d.weather_code[i]),
      source: 'forecast',
    });
  });
  return days;
}

// Averages the same calendar dates over recent years.
async function fetchTypical(place, start, end) {
  const length = daysBetween(start, end) + 1;
  const requests = [];
  for (let y = 1; y <= TYPICAL_YEARS; y++) {
    const s = shiftYears(start, y);
    requests.push(getJSON(ARCHIVE, {
      latitude: place.lat,
      longitude: place.lon,
      start_date: s,
      end_date: addDays(s, length - 1),
      timezone: 'auto',
      daily: 'temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,snowfall_sum,wind_speed_10m_max',
    }));
  }
  const years = (await Promise.allSettled(requests)).filter((r) => r.status === 'fulfilled').map((r) => r.value.daily);
  if (!years.length) throw new Error('Could not load typical weather for those dates. Try again in a moment.');

  return dateRange(start, end).map((date, i) => {
    const vals = (key) => years.map((y) => y[key]?.[i]).filter((v) => v != null);
    const mean = (key) => { const v = vals(key); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const rain = vals('precipitation_sum');
    const precipProb = rain.length ? Math.round((rain.filter((v) => v >= 1).length / rain.length) * 100) : null;
    const tMax = mean('temperature_2m_max');
    const tMin = mean('temperature_2m_min');
    // One freak snowfall should not put snow boots on the list: count snow only if it fell in 2 of 5 years.
    const snowYears = vals('snowfall_sum');
    const snowOften = snowYears.length && snowYears.filter((v) => v >= 0.5).length / snowYears.length >= 0.4;
    const snow = snowOften ? mean('snowfall_sum') : 0;
    return {
      date,
      tMax: r1(tMax),
      tMin: r1(tMin),
      feelsMax: r1(mean('apparent_temperature_max') ?? tMax),
      feelsMin: r1(mean('apparent_temperature_min') ?? tMin),
      precip: r1(mean('precipitation_sum') ?? 0),
      precipProb,
      snow: r1(snow),
      wind: r1(mean('wind_speed_10m_max') ?? 0),
      uv: null,
      sky: snow >= 0.5 ? 'snow' : precipProb >= 50 ? 'rain' : precipProb >= 20 ? 'cloud' : 'sun',
      source: 'typical',
    };
  }).filter((d) => d.tMax != null && d.tMin != null);
}

// One entry per trip day: forecast where available, typical weather for the rest.
export async function fetchTripWeather(place, start, end, today = todayISO()) {
  const lastForecast = addDays(today, FORECAST_SPAN - 1);
  let days = [];
  if (start <= lastForecast) {
    try {
      days = await fetchForecast(place, start, end < lastForecast ? end : lastForecast);
    } catch (err) {
      if (end <= lastForecast) throw err; // nothing to fall back on for a near trip
    }
  }
  const have = new Set(days.map((d) => d.date));
  const missing = dateRange(start, end).filter((d) => !have.has(d));
  if (missing.length) {
    const typical = await fetchTypical(place, missing[0], missing[missing.length - 1]);
    days = days.concat(typical.filter((d) => !have.has(d.date)));
  }
  days.sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!days.length) throw new Error('No weather data came back for those dates.');
  return days;
}
