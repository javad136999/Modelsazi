
## Map background
- Leaflet stable distribution is locally bundled from npm, avoiding a runtime JavaScript CDN dependency: https://leafletjs.com/examples/quick-start/
- OpenStreetMap standard tiles are loaded only for the visible interactive view from https://tile.openstreetmap.org/{z}/{x}/{y}.png. Official policy: https://operations.osmfoundation.org/policies/tiles/
- Keep visible attribution, browser Referer, and normal browser caching; do not prefetch or bulk-download. Public tile service is best-effort with no SLA; for sustained/high-volume commercial traffic, select a suitable hosted provider or self-host.

## Weather access status
- Open-Meteo pricing and access terms: https://open-meteo.com/en/pricing. Its free endpoint is non-commercial/evaluation only; operational commercial use requires a commercial plan and customer API key.
- MET Norway Locationforecast is a global alternative documented at https://api.met.no/doc/locationforecast/HowTO and data license information at https://api.met.no/doc/License. Its service terms at https://docs.api.met.no/doc/TermsOfService.html require an identifying User-Agent, coordinate precision of at most four decimals, caching, attribution, and acceptance by a human authority. It has not been enabled pending authorized acceptance of those terms.
