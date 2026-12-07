const weatherParams = new URLSearchParams({
  latitude: '27.47466', longitude: '52.61222',
  current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,cloud_cover,pressure_msl',
  wind_speed_unit: 'ms', timezone: 'auto'
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=300');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'روش درخواست پشتیبانی نمی‌شود.' });
  }
  const apiKey = process.env.OPEN_METEO_API_KEY;
  const evaluationOverride = process.env.OPEN_METEO_ALLOW_EVALUATION;
  // Owner-approved non-commercial demo default; set false to disable public evaluation access.
  const evaluation = evaluationOverride === 'true'
    || (!apiKey && evaluationOverride !== 'false');
  if (!apiKey && !evaluation) {
    return res.status(503).json({
      code: 'commercial_license_required',
      error: 'برای استفادهٔ عملیاتی تجاری، کلید طرح تجاری Open-Meteo را در OPEN_METEO_API_KEY تنظیم کنید. حالت رایگان فقط برای ارزیابی و نمونه‌سازی غیرتجاری است.'
    });
  }
  const endpoint = apiKey ? 'https://customer-api.open-meteo.com/v1/forecast' : 'https://api.open-meteo.com/v1/forecast';
  if (apiKey) weatherParams.set('apikey', apiKey);
  try {
    const upstream = await fetch(`${endpoint}?${weatherParams.toString()}`, { headers: { Accept: 'application/json' } });
    const payload = await upstream.json();
    if (!upstream.ok || payload.error) {
      return res.status(upstream.status >= 400 ? upstream.status : 502).json({ error: payload.reason || payload.error || 'دریافت دادهٔ هواشناسی ناموفق بود.' });
    }
    return res.status(200).json({ current: payload.current, units: payload.current_units, time: payload.current?.time, coordinates: { latitude: payload.latitude, longitude: payload.longitude }, source: 'Open-Meteo', licenseMode: apiKey ? 'commercial' : 'evaluation' });
  } catch {
    return res.status(502).json({ error: 'ارتباط با سرویس هواشناسی برقرار نشد. بعداً دوباره تلاش کنید.' });
  }
}
