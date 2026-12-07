const STORAGE_KEY = 'airplume.asaluyeh.sources.v1';
const CITY = { lat: 27.47466, lng: 52.61222 };
const POLLUTANTS = {
  PM25: { label: 'ذرات معلق PM₂.₅', short: 'PM₂.₅', color: '#bd674f' },
  SO2: { label: 'دی‌اکسید گوگرد SO₂', short: 'SO₂', color: '#d59b42' },
  NOX: { label: 'اکسیدهای نیتروژن NOₓ', short: 'NOₓ', color: '#7c7abc' },
  VOC: { label: 'ترکیبات آلی فرّار VOC', short: 'VOC', color: '#3c8c80' },
  CO: { label: 'مونوکسید کربن CO', short: 'CO', color: '#668494' }
};
const KINDS = {
  flare: 'فلر', stack: 'دودکش', pond: 'حوضچهٔ پساب', tank: 'مخزن', process: 'واحد فرایندی', other: 'سایر'
};
const state = {
  sources: readSources(), weather: null, map: null, mapReady: false, placing: false,
  markers: new Map(), plumeOverlay: null, mapType: 'roadmap', mapProvider: null, toastTimer: null
};
const $ = (selector) => document.querySelector(selector);

function readSources() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(normalizeSource).filter(Boolean) : [];
  } catch { return []; }
}
function normalizeSource(input) {
  if (!input || typeof input !== 'object') return null;
  const lat = Number(input.lat), lng = Number(input.lng), heightM = Number(input.heightM ?? 0);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const emissions = Array.isArray(input.emissions) ? input.emissions.map((e) => ({
    pollutant: POLLUTANTS[e?.pollutant] ? e.pollutant : 'PM25', rateGs: Number(e?.rateGs)
  })).filter((e) => Number.isFinite(e.rateGs) && e.rateGs >= 0) : [];
  return {
    id: String(input.id || makeId()), name: String(input.name || 'منبع بدون نام').slice(0, 80),
    kind: KINDS[input.kind] ? input.kind : 'other', lat, lng,
    heightM: Number.isFinite(heightM) && heightM >= 0 ? heightM : 0,
    emissions, notes: String(input.notes || '').slice(0, 500)
  };
}
function makeId() { return globalThis.crypto?.randomUUID?.() || `src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }
function saveSources() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.sources));
  renderSources(); drawModel();
}
function fmt(value, digits = 1) {
  if (!Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(Number(value));
}
function toast(message) {
  const el = $('#toast'); el.textContent = message; el.classList.add('visible');
  clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove('visible'), 2800);
}
function pollutantFilter() { return $('#pollutantFilter').value; }

function boot() {
  renderSources(); bindControls();
  Promise.allSettled([loadMap(), refreshWeather()]);
  window.setInterval(() => { if (document.visibilityState === 'visible') refreshWeather(); }, 15 * 60 * 1000);
}
function bindControls() {
  $('#refreshWeather').addEventListener('click', refreshWeather);
  $('#placeSourceButton').addEventListener('click', () => {
    if (!state.mapReady) return;
    state.placing = true;
    $('#mapStatus').textContent = 'برای ثبت، محل را روی نقشه انتخاب کنید';
    $('#placeSourceButton').classList.add('placing');
    toast('روی نقشه محل منبع را انتخاب کنید');
  });
  $('#addSourceManual').addEventListener('click', () => openSourceDialog(null, CITY));
  $('#addWithCoordinates').addEventListener('click', () => openSourceDialog(null, CITY));
  $('#closeDialog').addEventListener('click', closeSourceDialog);
  $('#cancelDialog').addEventListener('click', closeSourceDialog);
  $('#deleteSourceButton').addEventListener('click', deleteSourceFromForm);
  $('#sourceForm').addEventListener('submit', saveSourceFromForm);
  $('#addEmissionRow').addEventListener('click', () => addEmissionRow());
  $('#pollutantFilter').addEventListener('change', drawModel);
  $('#zoomToSources').addEventListener('click', zoomToSources);
  $('#mapTypeButton').addEventListener('click', toggleMapType);
  $('#exportData').addEventListener('click', exportSources);
  $('#importDataButton').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', importSources);
}

async function loadMap() {
  try {
    const response = await fetch('/api/config', { headers: { Accept: 'application/json' } });
    if (!response.ok) { initOpenStreetMap(); return; }
    const config = await response.json();
    if (!config.googleMapsApiKey) { initOpenStreetMap(); return; }
    window.initAirplumeMap = initMap;
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.googleMapsApiKey)}&callback=initAirplumeMap&v=weekly`;
    script.async = true; script.defer = true;
    script.onerror = initOpenStreetMap;
    document.head.appendChild(script);
  } catch {
    initOpenStreetMap();
  }
}
function showMapNotice(reason) {
  $('#mapKeyNotice').hidden = false;
  $('#placeSourceButton').disabled = true;
  $('#mapStatus').textContent = 'نقشه در دسترس نیست';
  $('#mapKeyNotice strong').textContent = reason === 'library' ? 'کتابخانهٔ نقشه بارگیری نشد' : 'بارگیری نقشه ناموفق بود';
}
function handleMapClick(position) {
  if (!state.placing) return;
  state.placing = false; $('#placeSourceButton').classList.remove('placing');
  $('#mapStatus').textContent = state.mapProvider === 'google' ? 'موقعیت عسلویه · Google Maps' : 'عسلویه · OpenStreetMap';
  openSourceDialog(null, position);
}
function finishMapInitialization(label) {
  state.mapReady = true;
  $('#mapKeyNotice').hidden = true;
  $('#placeSourceButton').disabled = false;
  $('#mapStatus').textContent = label;
  renderSources(); drawModel();
}
function initOpenStreetMap() {
  if (state.mapReady) return;
  if (!window.L) { showMapNotice('library'); return; }
  state.mapProvider = 'leaflet';
  state.map = L.map('map', { center: [CITY.lat, CITY.lng], zoom: 11, scrollWheelZoom: true, attributionControl: true });
  state.map.attributionControl.setPosition('bottomleft');
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>'
  }).addTo(state.map);
  tiles.on('tileerror', () => { $('#mapStatus').textContent = 'دریافت زمینهٔ نقشه ناموفق بود'; });
  state.map.on('click', (event) => handleMapClick({ lat: event.latlng.lat, lng: event.latlng.lng }));
  finishMapInitialization('عسلویه · OpenStreetMap');
}
function initMap() {
  if (!window.google?.maps) { initOpenStreetMap(); return; }
  if (state.mapReady) return;
  state.mapProvider = 'google';
  state.map = new google.maps.Map($('#map'), {
    center: CITY, zoom: 11, mapTypeId: state.mapType, mapTypeControl: false,
    streetViewControl: false, fullscreenControl: false, clickableIcons: false,
    gestureHandling: 'greedy', styles: [
      { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
      { featureType: 'transit', stylers: [{ visibility: 'off' }] },
      { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#eef2ee' }] },
      { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#c9dddc' }] },
      { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
      { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#c8d3ce' }] }
    ]
  });
  state.map.addListener('click', (event) => handleMapClick({ lat: event.latLng.lat(), lng: event.latLng.lng() }));
  finishMapInitialization('موقعیت عسلویه · Google Maps');
}

async function refreshWeather() {
  const status = $('#weatherStatus'); status.classList.remove('error'); status.textContent = 'در حال دریافت دادهٔ هواشناسی…';
  try {
    const response = await fetch('/api/weather', { headers: { Accept: 'application/json' } });
    const data = await response.json();
    if (!response.ok || data.error) {
      if (data.code === 'commercial_license_required') {
        throw new Error('برای استفادهٔ عملیاتی تجاری، کلید طرح تجاری Open-Meteo باید در متغیر OPEN_METEO_API_KEY تنظیم شود.');
      }
      throw new Error(data.error || 'دریافت دادهٔ هواشناسی ناموفق بود.');
    }
    state.weather = data.current;
    const w = state.weather;
    $('#windSpeed').textContent = fmt(w.wind_speed_10m, 1);
    $('#temperature').textContent = fmt(w.temperature_2m, 1);
    $('#humidity').textContent = `رطوبت ${fmt(w.relative_humidity_2m, 0)}٪`;
    $('#windDirection').textContent = `باد از ${windName(w.wind_direction_10m)} · ${fmt(w.wind_direction_10m, 0)}°`;
    $('#windCompass i').style.transform = `rotate(${(Number(w.wind_direction_10m) + 180) % 360}deg)`;
    const grid = data.coordinates ? ` · سلول نزدیک ${fmt(data.coordinates.latitude, 3)}°، ${fmt(data.coordinates.longitude, 3)}°` : '';
    const evaluationNotice = data.licenseMode === 'evaluation' ? ' · ارزیابی غیرتجاری' : '';
    status.textContent = `به‌روزرسانی ${new Date(data.time || Date.now()).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })} · دادهٔ مدل${evaluationNotice}${grid}`;
    if (state.mapReady) drawWindArrow();
    drawModel();
  } catch (error) {
    state.weather = null; status.classList.add('error'); status.textContent = error.message || 'دادهٔ هواشناسی در دسترس نیست.';
    drawModel();
  }
}
function windName(degrees) {
  const labels = ['شمال', 'شمال‌شرق', 'شرق', 'جنوب‌شرق', 'جنوب', 'جنوب‌غرب', 'غرب', 'شمال‌غرب'];
  return labels[Math.round(Number(degrees) / 45) % 8] || '—';
}
function drawWindArrow() {
  if (!state.mapReady || !state.weather) return;
  if (state.windMarker) {
    if (state.mapProvider === 'google') state.windMarker.setMap(null);
    else state.windMarker.remove();
  }
  const downwind = (Number(state.weather.wind_direction_10m) + 180) % 360;
  if (state.mapProvider === 'google') {
    state.windMarker = new google.maps.Marker({
      map: state.map, position: { lat: CITY.lat + 0.012, lng: CITY.lng },
      title: `جهت وزش باد ${fmt(downwind, 0)} درجه`, zIndex: 100,
      icon: { path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 5, strokeColor: '#13766f', strokeWeight: 2, fillColor: '#d9ef78', fillOpacity: 1, rotation: downwind }
    });
  } else {
    const icon = L.divIcon({
      className: 'wind-arrow-icon', iconSize: [24, 24], iconAnchor: [12, 12],
      html: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 5 21l7-4 7 4z" fill="#d9ef78" stroke="#13766f" stroke-width="1.8" transform="rotate(${downwind} 12 12)"/></svg>`
    });
    state.windMarker = L.marker([CITY.lat + 0.012, CITY.lng], { icon, interactive: false, zIndexOffset: 100 }).addTo(state.map);
  }
}

function renderSources() {
  const list = $('#sourceList'); list.replaceChildren();
  $('#sourceCount').textContent = fmt(state.sources.length, 0);
  if (!state.sources.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    empty.innerHTML = '<div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 44 44"><path d="M22 5v34M5 22h34"/><circle cx="22" cy="22" r="14"/><circle cx="22" cy="22" r="3"/></svg></div><strong>هنوز منبعی ثبت نشده</strong><span>برای شروع، یک نقطهٔ انتشار را روی نقشه یا با مختصات اضافه کنید.</span>';
    list.appendChild(empty);
  } else {
    state.sources.forEach((source) => {
      const item = document.createElement('div'); item.className = 'source-item'; item.tabIndex = 0;
      const icon = document.createElement('span'); icon.className = 'source-marker'; icon.innerHTML = kindSvg(source.kind);
      const meta = document.createElement('span'); meta.className = 'source-meta';
      const title = document.createElement('strong'); title.textContent = source.name;
      const details = document.createElement('small');
      details.textContent = `${KINDS[source.kind]} · ${source.emissions.length} آلاینده · ${fmt(source.lat, 4)}, ${fmt(source.lng, 4)}`;
      meta.append(title, details);
      const edit = document.createElement('button'); edit.className = 'source-edit'; edit.type = 'button'; edit.setAttribute('aria-label', `ویرایش ${source.name}`); edit.innerHTML = '<svg viewBox="0 0 24 24"><path d="m14 5 5 5M4 20l4-.8L19.5 7.7a2.1 2.1 0 0 0-3-3L5 16.2 4 20Z"/></svg>';
      edit.addEventListener('click', (event) => { event.stopPropagation(); openSourceDialog(source); });
      item.addEventListener('click', () => focusSource(source)); item.addEventListener('keydown', (event) => { if (event.key === 'Enter') focusSource(source); });
      item.append(icon, meta, edit); list.appendChild(item);
    });
  }
  renderMarkers();
}
function kindSvg(kind) {
  const common = 'viewBox="0 0 24 24"';
  const paths = {
    flare: '<path d="M12 3c1 4-2 5-1 8 2-1 3-3 3-5 4 4 5 7 3 11a6 6 0 0 1-11-2c0-3 2-6 6-12Z"/><path d="M12 13c1 2-2 3-1 5a2 2 0 0 0 4 0c0-1-1-3-3-5Z"/>',
    stack: '<path d="M6 21h12M8 21V7h8v14M7 4h10v3H7zM10 11h1m2 0h1m-4 4h1m2 0h1"/>',
    pond: '<path d="M3 17c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 3-1M5 20c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 3 1"/><path d="M6 13c0-3 2-5 6-9 4 4 6 6 6 9a6 6 0 0 1-12 0Z"/>',
    tank: '<path d="M5 7c0-2 3-3 7-3s7 1 7 3-3 3-7 3-7-1-7-3ZM5 7v10c0 2 3 3 7 3s7-1 7-3V7M5 12c0 2 3 3 7 3s7-1 7-3"/>',
    process: '<path d="M4 20V9l5-3v14m0-9h5V6l6 3v11M2 20h20M12 20v-5h4v5"/>',
    other: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8m-4-4h8"/>'
  };
  return `<svg ${common} aria-hidden="true">${paths[kind] || paths.other}</svg>`;
}
function renderMarkers() {
  if (!state.mapReady) return;
  const liveIds = new Set(state.sources.map((source) => source.id));
  for (const [id, marker] of state.markers) if (!liveIds.has(id)) {
    if (state.mapProvider === 'google') marker.setMap(null); else marker.remove();
    state.markers.delete(id);
  }
  state.sources.forEach((source) => {
    const tint = (source.emissions.find((e) => e.pollutant === pollutantFilter()) || {}).pollutant;
    const color = POLLUTANTS[tint]?.color || '#13766f';
    let marker = state.markers.get(source.id);
    if (!marker) {
      if (state.mapProvider === 'google') {
        marker = new google.maps.Marker({ map: state.map, position: { lat: source.lat, lng: source.lng }, title: `${source.name} · ${KINDS[source.kind]}`, zIndex: 20 });
        marker.addListener('click', () => openSourceDialog(state.sources.find((s) => s.id === source.id)));
      } else {
        marker = L.circleMarker([source.lat, source.lng], { radius: 8, fillColor: color, fillOpacity: 1, color: '#fff', weight: 2.5, title: `${source.name} · ${KINDS[source.kind]}` }).addTo(state.map);
        marker.on('click', () => openSourceDialog(state.sources.find((s) => s.id === source.id)));
      }
      state.markers.set(source.id, marker);
    }
    if (state.mapProvider === 'google') {
      marker.setPosition({ lat: source.lat, lng: source.lng });
      marker.setIcon({ path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2.5 });
    } else {
      marker.setLatLng([source.lat, source.lng]);
      marker.setStyle({ fillColor: color });
    }
  });
}
function focusSource(source) {
  if (!state.mapReady) { toast('نقشه بارگیری نشده است؛ مختصات منبع همچنان قابل مشاهده است.'); return; }
  if (state.mapProvider === 'google') {
    state.map.panTo({ lat: source.lat, lng: source.lng }); state.map.setZoom(Math.max(state.map.getZoom(), 13));
    state.markers.get(source.id)?.setAnimation(google.maps.Animation.BOUNCE);
    setTimeout(() => state.markers.get(source.id)?.setAnimation(null), 800);
  } else {
    state.map.panTo([source.lat, source.lng]); state.map.setZoom(Math.max(state.map.getZoom(), 13));
    const marker = state.markers.get(source.id); marker?.setRadius(11);
    setTimeout(() => marker?.setRadius(8), 800);
  }
}
function zoomToSources() {
  if (!state.mapReady) return;
  if (!state.sources.length) {
    if (state.mapProvider === 'google') { state.map.setCenter(CITY); state.map.setZoom(11); }
    else state.map.setView([CITY.lat, CITY.lng], 11);
    return;
  }
  if (state.mapProvider === 'google') {
    const bounds = new google.maps.LatLngBounds(); state.sources.forEach((s) => bounds.extend({ lat: s.lat, lng: s.lng }));
    state.map.fitBounds(bounds, 70); if (state.sources.length === 1) state.map.setZoom(13);
  } else if (state.sources.length === 1) state.map.setView([state.sources[0].lat, state.sources[0].lng], 13);
  else state.map.fitBounds(state.sources.map((s) => [s.lat, s.lng]), { padding: [70, 70] });
}
function toggleMapType() {
  if (!state.mapReady) return;
  if (state.mapProvider !== 'google') { toast('نمای ماهواره‌ای فقط با کلید Google Maps در دسترس است.'); return; }
  state.mapType = state.mapType === 'roadmap' ? 'satellite' : 'roadmap'; state.map.setMapTypeId(state.mapType);
}

function addEmissionRow(data = {}) {
  const row = document.createElement('div'); row.className = 'emission-row';
  const select = document.createElement('select'); select.setAttribute('aria-label', 'نوع آلاینده');
  Object.entries(POLLUTANTS).forEach(([value, pollutant]) => { const option = new Option(pollutant.label, value); select.add(option); });
  select.value = POLLUTANTS[data.pollutant] ? data.pollutant : 'PM25';
  const rate = document.createElement('input'); rate.type = 'number'; rate.min = '0'; rate.step = '0.001'; rate.placeholder = 'نرخ انتشار (g/s)'; rate.setAttribute('aria-label', 'نرخ انتشار گرم بر ثانیه'); rate.value = Number.isFinite(Number(data.rateGs)) && data.rateGs > 0 ? data.rateGs : '';
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-emission'; remove.setAttribute('aria-label', 'حذف آلاینده'); remove.textContent = '×';
  remove.addEventListener('click', () => { if ($('#emissionRows').children.length > 1) row.remove(); else { select.value = 'PM25'; rate.value = ''; } });
  row.append(select, rate, remove); $('#emissionRows').appendChild(row);
}
function openSourceDialog(source, position = null) {
  const editing = Boolean(source); $('#formError').hidden = true;
  $('#dialogTitle').textContent = editing ? 'ویرایش منبع انتشار' : 'افزودن منبع انتشار';
  $('#deleteSourceButton').hidden = !editing;
  $('#sourceId').value = source?.id || '';
  $('#sourceName').value = source?.name === 'منبع بدون نام' ? '' : (source?.name || '');
  $('#sourceKind').value = source?.kind || 'other';
  $('#releaseHeight').value = source?.heightM ?? 0;
  $('#sourceLat').value = (source?.lat ?? position?.lat ?? CITY.lat).toFixed(6);
  $('#sourceLng').value = (source?.lng ?? position?.lng ?? CITY.lng).toFixed(6);
  $('#sourceNotes').value = source?.notes || '';
  $('#emissionRows').replaceChildren();
  (source?.emissions?.length ? source.emissions : [{}]).forEach(addEmissionRow);
  $('#sourceDialog').showModal();
  setTimeout(() => $('#sourceName').focus(), 30);
}
function closeSourceDialog() { if ($('#sourceDialog').open) $('#sourceDialog').close(); }
function saveSourceFromForm(event) {
  event.preventDefault();
  const lat = Number($('#sourceLat').value), lng = Number($('#sourceLng').value), heightM = Number($('#releaseHeight').value);
  const emissions = [...$('#emissionRows').children].map((row) => ({ pollutant: row.children[0].value, rateGs: row.children[1].value === '' ? null : Number(row.children[1].value) }));
  const error = $('#formError');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { error.textContent = 'مختصات واردشده معتبر نیست.'; error.hidden = false; return; }
  if (!Number.isFinite(heightM) || heightM < 0 || heightM > 1000) { error.textContent = 'ارتفاع رهاسازی باید بین صفر تا ۱۰۰۰ متر باشد.'; error.hidden = false; return; }
  if (emissions.some((e) => e.rateGs === null || !Number.isFinite(e.rateGs) || e.rateGs < 0)) { error.textContent = 'برای هر آلاینده یک نرخ معتبر بر حسب گرم بر ثانیه وارد کنید؛ برای مقدار نامعلوم، فعلاً منبع را ذخیره نکنید.'; error.hidden = false; return; }
  const duplicate = emissions.some((e, i) => emissions.findIndex((x) => x.pollutant === e.pollutant) !== i);
  if (duplicate) { error.textContent = 'هر آلاینده را فقط یک‌بار برای این منبع ثبت کنید.'; error.hidden = false; return; }
  const source = normalizeSource({ id: $('#sourceId').value || makeId(), name: $('#sourceName').value.trim(), kind: $('#sourceKind').value, lat, lng, heightM, emissions, notes: $('#sourceNotes').value.trim() });
  if (!source.name || source.name === 'منبع بدون نام') { error.textContent = 'برای منبع یک نام یا شناسه وارد کنید.'; error.hidden = false; return; }
  const index = state.sources.findIndex((s) => s.id === source.id);
  if (index >= 0) state.sources[index] = source; else state.sources.push(source);
  saveSources(); closeSourceDialog(); toast(index >= 0 ? 'اطلاعات منبع به‌روز شد.' : 'منبع به‌صورت محلی ذخیره شد.');
}
function deleteSourceFromForm() {
  const id = $('#sourceId').value;
  const source = state.sources.find((item) => item.id === id);
  if (!source || !confirm(`منبع «${source.name}» از داده‌های همین مرورگر حذف شود؟`)) return;
  state.sources = state.sources.filter((item) => item.id !== id);
  saveSources(); closeSourceDialog(); toast('منبع از این مرورگر حذف شد.');
}

// Neutral-stability Gaussian plume screening approximation; no chemistry, deposition or terrain correction.
function sigmaY(x) { return 0.08 * x / Math.sqrt(1 + 0.0001 * x); }
function sigmaZ(x) { return 0.06 * x / Math.sqrt(1 + 0.0015 * x); }
function centerlineGroundUgM3(rateGs, windMs, heightM, x) {
  if (x <= 0 || windMs < 0.5 || rateGs <= 0) return 0;
  const sy = sigmaY(x), sz = sigmaZ(x);
  const gPerM3 = rateGs / (Math.PI * windMs * sy * sz) * Math.exp(-(heightM * heightM) / (2 * sz * sz));
  return gPerM3 * 1e6;
}
function selectedRate(source) { return source.emissions.find((e) => e.pollutant === pollutantFilter())?.rateGs || 0; }
function totalAtDistance(distance) {
  if (!state.weather) return null;
  const wind = Number(state.weather.wind_speed_10m);
  if (!Number.isFinite(wind) || wind < 0.5) return null;
  return state.sources.reduce((sum, source) => sum + centerlineGroundUgM3(selectedRate(source), wind, source.heightM, distance), 0);
}
function updateReadout() {
  const values = [[500, '#conc500'], [1000, '#conc1000'], [2000, '#conc2000']];
  values.forEach(([distance, selector]) => { const value = totalAtDistance(distance); $(selector).textContent = value === null ? '—' : `${fmt(value, 3)} µg/m³`; });
}
function coordinateAt(source, downwindBearing, along, cross) {
  const theta = downwindBearing * Math.PI / 180;
  const east = along * Math.sin(theta) + cross * Math.cos(theta);
  const north = along * Math.cos(theta) - cross * Math.sin(theta);
  const lat = source.lat + north / 111320;
  const lng = source.lng + east / (111320 * Math.cos(source.lat * Math.PI / 180));
  return { lat, lng };
}
function plumeBounds(sources, bearing) {
  let south = Infinity, north = -Infinity, west = Infinity, east = -Infinity;
  sources.forEach((source) => {
    [-800, 8000].forEach((along) => [-5500, 5500].forEach((cross) => {
      const point = coordinateAt(source, bearing, along, cross);
      south = Math.min(south, point.lat); north = Math.max(north, point.lat);
      west = Math.min(west, point.lng); east = Math.max(east, point.lng);
    }));
  });
  const latPadding = 0.0018;
  const lngPadding = latPadding / Math.max(0.2, Math.cos(((south + north) / 2) * Math.PI / 180));
  return { south: south - latPadding, north: north + latPadding, west: west - lngPadding, east: east + lngPadding };
}
function plumeColor(value) {
  if (value < 0.1) return [0, 0, 0, 0];
  const stops = [
    [-1, [73, 158, 185]], [-0.4, [76, 184, 157]], [0, [238, 195, 83]],
    [0.48, [241, 139, 72]], [1, [215, 82, 73]]
  ];
  const logValue = Math.max(-1, Math.min(1, Math.log10(value)));
  let i = 0;
  while (i < stops.length - 2 && logValue > stops[i + 1][0]) i++;
  const [lowX, lowColor] = stops[i], [highX, highColor] = stops[i + 1];
  const t = Math.max(0, Math.min(1, (logValue - lowX) / (highX - lowX)));
  const alpha = Math.round(34 + 126 * Math.max(0, Math.min(1, (logValue + 1) / 2)));
  return [
    Math.round(lowColor[0] + (highColor[0] - lowColor[0]) * t),
    Math.round(lowColor[1] + (highColor[1] - lowColor[1]) * t),
    Math.round(lowColor[2] + (highColor[2] - lowColor[2]) * t), alpha
  ];
}
function drawIsolines(context, values, masks, width, height, threshold, color, lineWidth) {
  context.beginPath();
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0]];
  for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) {
    const i0 = y * width + x, i1 = i0 + 1, i3 = (y + 1) * width + x, i2 = i3 + 1;
    if (Math.max(masks[i0], masks[i1], masks[i2], masks[i3]) < 0.025) continue;
    const corners = [
      { x, y, value: values[i0] },
      { x: x + 1, y, value: values[i1] },
      { x: x + 1, y: y + 1, value: values[i2] },
      { x, y: y + 1, value: values[i3] }
    ];
    const hits = [];
    edges.forEach(([a, b]) => {
      const ca = corners[a], cb = corners[b];
      if ((ca.value >= threshold) === (cb.value >= threshold)) return;
      const fraction = (threshold - ca.value) / (cb.value - ca.value);
      hits.push({ x: ca.x + (cb.x - ca.x) * fraction, y: ca.y + (cb.y - ca.y) * fraction });
    });
    if (hits.length === 2) {
      context.moveTo(hits[0].x, hits[0].y); context.lineTo(hits[1].x, hits[1].y);
    } else if (hits.length === 4) {
      const centerInside = corners.reduce((sum, point) => sum + point.value, 0) / 4 >= threshold;
      const pairs = centerInside ? [[0, 3], [1, 2]] : [[0, 1], [2, 3]];
      pairs.forEach(([a, b]) => { context.moveTo(hits[a].x, hits[a].y); context.lineTo(hits[b].x, hits[b].y); });
    }
  }
  context.strokeStyle = color; context.lineWidth = lineWidth; context.lineCap = 'round'; context.lineJoin = 'round'; context.stroke();
}
function buildPlumeImage(activeSources, bearing, wind, bounds) {
  const midLat = (bounds.south + bounds.north) / 2;
  const widthMeters = (bounds.east - bounds.west) * 111320 * Math.cos(midLat * Math.PI / 180);
  const heightMeters = (bounds.north - bounds.south) * 111320;
  const ratio = Math.sqrt(Math.max(0.25, widthMeters / Math.max(1, heightMeters)));
  const width = Math.max(240, Math.min(520, Math.round(420 * ratio)));
  const height = Math.max(240, Math.min(520, Math.round(420 / ratio)));
  const values = new Float32Array(width * height);
  const masks = new Float32Array(width * height);
  const theta = bearing * Math.PI / 180;
  const sin = Math.sin(theta), cos = Math.cos(theta);
  for (let y = 0; y < height; y++) {
    const lat = bounds.north - (y / (height - 1)) * (bounds.north - bounds.south);
    for (let x = 0; x < width; x++) {
      const lng = bounds.west + (x / (width - 1)) * (bounds.east - bounds.west);
      let total = 0, visualMask = 0;
      activeSources.forEach(({ source, rate }) => {
        const east = (lng - source.lng) * 111320 * Math.cos(source.lat * Math.PI / 180);
        const north = (lat - source.lat) * 111320;
        const along = east * sin + north * cos;
        if (along <= 0) return;
        const cross = east * cos - north * sin;
        const sy = sigmaY(along);
        if (sy <= 0) return;
        const center = centerlineGroundUgM3(rate, wind, source.heightM, along);
        total += center * Math.exp(-(cross * cross) / (2 * sy * sy));
        const streamHalfWidth = 200 + Math.min(500, along * 0.065);
        visualMask = Math.max(visualMask, Math.exp(-Math.pow(Math.abs(cross) / streamHalfWidth, 2.5)));
      });
      const index = y * width + x;
      values[index] = Math.min(1e9, Number.isFinite(total) ? total : 1e9);
      masks[index] = visualMask;
    }
  }
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  for (let i = 0; i < values.length; i++) {
    const color = plumeColor(values[i]);
    image.data.set([color[0], color[1], color[2], Math.round(color[3] * masks[i])], i * 4);
  }
  context.putImageData(image, 0, 0);
  drawIsolines(context, values, masks, width, height, 0.1, 'rgba(255,255,255,.42)', 0.8);
  drawIsolines(context, values, masks, width, height, 1, 'rgba(255,255,255,.74)', 1.1);
  drawIsolines(context, values, masks, width, height, 10, 'rgba(101,45,35,.76)', 1.35);
  return canvas.toDataURL('image/png');
}
function clearPlumeOverlay() {
  if (!state.plumeOverlay) return;
  if (state.mapProvider === 'google') state.plumeOverlay.setMap(null);
  else state.plumeOverlay.remove();
  state.plumeOverlay = null;
}
function drawModel() {
  updateReadout(); renderMarkers();
  if (!state.mapReady) return;
  clearPlumeOverlay();
  const wind = Number(state.weather?.wind_speed_10m), from = Number(state.weather?.wind_direction_10m);
  const activeSources = state.sources.map((source) => ({ source, rate: selectedRate(source) })).filter((item) => item.rate > 0);
  if (!Number.isFinite(wind) || wind < 0.5 || !Number.isFinite(from) || !activeSources.length) { drawWindArrow(); return; }
  const bearing = (from + 180) % 360;
  const bounds = plumeBounds(activeSources.map((item) => item.source), bearing);
  const imageUrl = buildPlumeImage(activeSources, bearing, wind, bounds);
  if (state.mapProvider === 'google') {
    const mapBounds = new google.maps.LatLngBounds(
      { lat: bounds.south, lng: bounds.west }, { lat: bounds.north, lng: bounds.east }
    );
    state.plumeOverlay = new google.maps.GroundOverlay(imageUrl, mapBounds, { opacity: 0.88 });
    state.plumeOverlay.setMap(state.map);
  } else {
    state.plumeOverlay = L.imageOverlay(imageUrl, [[bounds.south, bounds.west], [bounds.north, bounds.east]], {
      opacity: 0.88, interactive: false, alt: 'نقشهٔ غلظت غربالگری، همسو با جهت باد'
    }).addTo(state.map);
  }
  drawWindArrow();
}

function exportSources() {
  const payload = { app: 'airplume-asaluyeh', version: 1, exportedAt: new Date().toISOString(), sources: state.sources };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `asaluyeh-air-sources-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(link.href);
}
async function importSources(event) {
  const file = event.target.files?.[0]; event.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const rows = Array.isArray(data) ? data : data.sources;
    if (!Array.isArray(rows)) throw new Error('ساختار فایل JSON معتبر نیست.');
    const imported = rows.map(normalizeSource).filter(Boolean);
    if (imported.length !== rows.length) throw new Error('بعضی رکوردها مختصات یا دادهٔ معتبر ندارند. فایل تغییری نکرد.');
    if (state.sources.length && !confirm(`با ورود ${fmt(imported.length, 0)} منبع، فهرست فعلی جایگزین شود؟`)) return;
    state.sources = imported; saveSources(); toast(`${fmt(imported.length, 0)} منبع وارد و در همین مرورگر ذخیره شد.`);
  } catch (error) { toast(error.message || 'ورود فایل ناموفق بود.'); }
}

boot();
