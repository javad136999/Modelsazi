export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(200).json({ googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || '' });
}
