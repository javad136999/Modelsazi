## Map background
- Leaflet stable distribution is locally bundled from npm, avoiding a runtime JavaScript CDN dependency: https://leafletjs.com/examples/quick-start/
- OpenStreetMap standard tiles are loaded only for the visible interactive view from https://tile.openstreetmap.org/{z}/{x}/{y}.png. Official policy: https://operations.osmfoundation.org/policies/tiles/
- Keep visible attribution, browser Referer, and normal browser caching; do not prefetch or bulk-download. Public tile service is best-effort with no SLA; for sustained/high-volume commercial traffic, select a suitable hosted provider or self-host.

## Weather source and access mode
- Open-Meteo Forecast API documentation: https://open-meteo.com/en/docs. The app requests current temperature, relative humidity, 10 m wind speed and direction, cloud cover, and mean-sea-level pressure; wind speed is requested in m/s for the screening calculation.
- Official pricing and access terms: https://open-meteo.com/en/pricing. Free/Open-Access use is restricted to non-commercial evaluation and prototyping; current limits are 600 requests/minute, 5,000/hour, 10,000/day, and 300,000/month, with no uptime guarantee. Commercial use requires a paid plan and customer API key.
- The owner explicitly selected the non-commercial evaluation option for this deployment. When no commercial key is present, the API now defaults to the public endpoint unless `OPEN_METEO_ALLOW_EVALUATION=false`; when `OPEN_METEO_API_KEY` is present, it uses the customer endpoint. The UI labels free-endpoint data as non-commercial evaluation.
- Open-Meteo weather data is licensed under CC BY 4.0; provide attribution and indicate modifications: https://open-meteo.com/en/licence
