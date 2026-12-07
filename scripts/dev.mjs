import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const params = new URLSearchParams({ latitude: '27.47466', longitude: '52.61222', current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,cloud_cover,pressure_msl', wind_speed_unit: 'ms', timezone: 'auto' });

async function weather(res) {
  const apiKey = process.env.OPEN_METEO_API_KEY;
  const evaluationOverride = process.env.OPEN_METEO_ALLOW_EVALUATION;
  const evaluation = evaluationOverride === 'true'
    || (!apiKey && evaluationOverride !== 'false');
  if (!apiKey && !evaluation) return json(res, 503, { code: 'commercial_license_required', error: 'برای استفادهٔ عملیاتی تجاری، کلید طرح تجاری Open-Meteo را در OPEN_METEO_API_KEY تنظیم کنید. حالت رایگان فقط برای ارزیابی و نمونه‌سازی غیرتجاری است.' });
  const endpoint = apiKey ? 'https://customer-api.open-meteo.com/v1/forecast' : 'https://api.open-meteo.com/v1/forecast';
  if (apiKey) params.set('apikey', apiKey);
  try {
    const response = await fetch(`${endpoint}?${params.toString()}`, { headers: { Accept: 'application/json' } });
    const data = await response.json();
    if (!response.ok || data.error) return json(res, response.status || 502, { error: data.reason || data.error || 'دریافت هواشناسی ناموفق بود.' });
    return json(res, 200, { current: data.current, units: data.current_units, time: data.current?.time, coordinates: { latitude: data.latitude, longitude: data.longitude }, source: 'Open-Meteo', licenseMode: apiKey ? 'commercial' : 'evaluation' });
  } catch { return json(res, 502, { error: 'ارتباط با سرویس هواشناسی برقرار نشد.' }); }
}
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }

const server = createServer(async (req, res) => {
  if (req.method !== 'GET') return json(res, 405, { error: 'روش درخواست پشتیبانی نمی‌شود.' });
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/api/config') return json(res, 200, { googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || '' });
  if (pathname === '/api/weather') return weather(res);
  const relative = decodeURIComponent(pathname.slice(1));
  const requested = pathname.startsWith('/vendor/leaflet/') ? `node_modules/leaflet/dist/${relative.slice('vendor/leaflet/'.length)}` : (pathname === '/' ? 'index.html' : relative);
  const file = resolve(root, requested);
  if (!file.startsWith(root + sep) && file !== root) return json(res, 403, { error: 'Forbidden' });
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); }
});
const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log(`Airplume dev server listening on http://0.0.0.0:${port}`));
