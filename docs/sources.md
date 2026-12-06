# Air pollution modeling portal: implementation source notes

## Initial map center
- Asaluyeh coordinates: 27.47466° N, 52.61222° E (city center, not industrial-source locations).
- Source: Apple Maps place details, https://maps.apple.com/place?auid=4857626033413758780
- Use only as initial map center. Do not pre-populate or label actual industrial emission sources without coordinates/data from the user.

## Weather data
- Open-Meteo Forecast API docs: https://open-meteo.com/en/docs
- Current conditions include `temperature_2m`, `relative_humidity_2m`, `wind_speed_10m`, `wind_direction_10m`, `cloud_cover`, `pressure_msl`, `weather_code`; hourly variables also include `shortwave_radiation`. Wind speed docs permit units km/h, m/s, mph, knots; request `wind_speed_unit=ms` for model calculation.
- Open-Meteo says 10 m wind is a standard level; current conditions are based on 15-minute model data. These are weather-model estimates, not an on-site monitoring station.
- Attribution/licensing & limits: https://open-meteo.com/en/pricing
- The free/open-access API is restricted to non-commercial use, with documented 10,000 calls/day and no uptime guarantee. Commercial use needs a paid API plan/customer endpoint and API key. Use free endpoint only for evaluation/prototyping, show attribution, and document commercial licensing requirements before operational deployment.
