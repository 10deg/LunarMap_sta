/* The external equirectangular pyramid is shared by the two cylindrical views.
 * The optional local LROC TIFF has a fixed orthographic footprint.
 * Map layers use the active view's forward and inverse transformations.
 */

'use strict';

const TILE = 256;
const MIN_ZOOM = 0;
const MAX_ZOOM = 8;
const KM_PER_DEGREE = Math.PI / 180 * 1737.4;

const LAYER_COLORS = {
  basin: '#e6b566',
  mare: '#86b3a8',
  crater: '#a8c6e8',
  lacus: '#8fc6cc',
  sinus: '#8fa8dc',
  palus: '#a9b47a',
  rima: '#e09a9a',
  vallis: '#c8a0d4',
  mons: '#dcc98a',
  dome: '#c9b98a',
  dorsum: '#bfa886',
  rupes: '#d4a179',
  catena: '#9aa8cc',
  promontorium: '#9ed4b4',
  statio: '#e9a86b',
  pit: '#9fd0c0',
  pyroclastic: '#d9a0b4',
  imp: '#bcd0a0',
  impact: '#f0c0a0',
  albedo: '#c9c9dc',
  lunar100: '#d9b8f2',
  libration: '#c7d8e6',
  other: '#b9bec9',
};

const POINT_CLASSES = new Set(['statio', 'lunar100', 'libration', 'impact', 'albedo', 'imp', 'other']);
const LABEL_TIER0 = new Set(['basin', 'lunar100', 'libration']);
const LABEL_TIER1 = new Set(['mare']);
const TEXT_FOLLOW_CLASSES = new Set([
  'rima', 'vallis', 'mons', 'dorsum', 'rupes', 'catena',
]);

const LABEL_TIER2 = new Set(['lacus', 'sinus', 'palus', 'rima', 'vallis',
  'mons', 'dorsum', 'rupes', 'catena', 'promontorium', 'albedo']);
const LARGE_CRATER_KM = 100;

//: Region names sit across their formation, like the full-disk page, instead of
//: hanging off a marker.
const REGION_LABEL_CLASSES = new Set(['basin', 'mare', 'lacus', 'sinus', 'palus']);
//: Named tracts get priority whenever the density is above zero.
const MAJOR_REGION_CLASSES = new Set(['mare', 'lacus', 'sinus', 'palus']);

const $ = (id) => document.getElementById(id);
// The wide layout removes the sidebar readout on mount. Only update live controls.
const zoomButtons = document.getElementsByClassName('zoom-factor');

/** The IAU letter of a satellite crater, or an empty string. */
function satelliteLetter(feature) {
  if (feature?.class !== 'crater') return '';
  const match = /\s([A-Z]{1,2})$/.exec(String(feature.name_en || '').trim());
  return match ? match[1] : '';
}

/** Is this row a crater for the 坑 suffix rule? */
function craterish(feature) {
  if (!feature) return false;
  if (feature.class === 'crater') return true;
  return feature.class === 'libration'
    && /crater\s*$/i.test(String(feature.note || ''));
}

/** Keep the brackets on a satellite's parent, but only the final 坑. */
function chineseFeatureName(feature) {
  const zh = String(feature.name_zh || '').trim();
  if (!zh.startsWith('[') || !satelliteLetter(feature)) return zh;
  return zh.replace(/^\[([^\]]+)坑\]\s*([A-Z]{1,2})坑$/, '[$1] $2坑');
}

/** Normalize 坑A, A坑 and bare A/KA using the satellite's official suffix. */
function craterCaptionText(text, letter) {
  const name = text.trim().replace(/坑$/, '').trimEnd();
  if (!letter || !name.endsWith(letter)) return name;
  const base = name.slice(0, -letter.length).trimEnd().replace(/坑$/, '').trimEnd();
  return base ? base + ' ' + letter : name;
}

/** The name a label carries, in the current language and label modes.
 *
 * Search results deliberately do not use this: the A/a switch is about what a
 * caption says, not about what the reader can find.
 */
function featureName(feature) {
  if (!feature) return '';
  // The Lunar 100 is published in English; its number and name stay English in
  // both language modes.
  if (feature.class === 'lunar100') {
    return feature.name_en || feature.name || '';
  }
  const letter = satelliteLetter(feature);
  if (letter && !state.satelliteFull) return letter;
  const zh = chineseFeatureName(feature);
  const en = String(feature.name_en || feature.name || '').trim();
  if (state.language === 'en') return en || zh;
  let chinese = zh || en;
  if (craterish(feature)) {
    chinese = craterCaptionText(chinese, letter);
    if (state.craterSuffix) chinese = `${chinese}坑`;
  }
  if (state.language === 'both') {
    return en && en !== chinese ? `${chinese}·${en}` : chinese;
  }
  return chinese;
}

/** The full name a search result and the selection panel should show. */
function featureFullName(feature) {
  if (!feature) return '';
  if (feature.class === 'lunar100') {
    return feature.name_en || feature.name || '';
  }
  const zh = chineseFeatureName(feature);
  const en = String(feature.name_en || feature.name || '').trim();
  if (state.language === 'en') return en || zh;
  if (state.language === 'both' && zh && en && zh !== en) return `${zh}·${en}`;
  return zh || en;
}

/** A search result: Chinese name, with the original English in parentheses. */
function searchName(feature) {
  if (!feature) return '';
  if (feature.class === 'lunar100') {
    return feature.name_en || feature.name || '';
  }
  const zh = chineseFeatureName(feature);
  const en = String(feature.name_en || '').trim();
  if (state.language === 'en') return en || zh || feature.name || '';
  if (zh && en && zh !== en) {
    return state.language === 'both' ? `${zh}·${en}` : `${zh}（${en}）`;
  }
  return zh || en || feature.name || '';
}

function layerLabel(layer) {
  if (!layer) return '';
  return state.language === 'en' ? (layer.label_en || layer.label) : layer.label;
}

const canvas = $('map-canvas');
const stage = $('map-stage');
let ctx = canvas.getContext('2d');

const state = {
  health: null,
  layers: null,
  active: new Set(),
  //: Classes whose features are highlighted and painted above the rest.
  emphasis: new Set(),
  labels: true,
  outlines: true,
  craterOnlyOutlines: false,
  textFollow: true,
  roundOutlines: true,
  linearOutlines: true,
  mountainOutlines: true,
  satelliteFull: true,
  satellites: true,
  craterSuffix: false,
  craterEmphasis: 1.5,
  labelFont: 0,
  labelColour: true,
  textColor: '#eef2ff',
  textStroke: '#030509',
  textStrokeWidth: 1.2,
  markerStroke: '#030509',
  markerStrokeWidth: 0.6,
  textBold: false,
  outlineColor: '#b4d6ff',
  outlineWidth: 1,
  outlineStyle: 'solid',
  avoidOverlap: true,
  brightness: 1,
  projection:'equirect',
  flatProjection:'equirect',
  plate:null,
  disc:{x:0,y:0,k:1},
  zoom: 0,
  scale: 1,
  centerLon: 0,
  centerLat: 0,
  width: 1,
  height: 1,
  dpr: 1,
  tiles: new Map(),
  scaleBar: { x: null, y: null, w: 130, h: 28, visible: true },
  loading: 0,
  features: [],
  featureTotal: 0,
  featureSeq: 0,
  featureTimer: null,
  selected: null,
  featureMetaOpen: false,
  searchTarget: null,
  family: null,
  textDrag: null,
  labelShift: {},
  textTracks: {},
  language: 'zh',
  autoDensity: true,
  density: {},
  densityGate: null,
  densityGateSource: null,
  densityGateKey: '',
  lighting: null,
  marks: { terminator: false, poles: true, subsolar: true, libration: true,
           equator: true, graticule: true },
  graticuleSpacing: 0,
  labelHits: [],
  manualMarks: [],
  manualSeq: 0,
  manualDrag: null,
  selectedMark: null,
  manualLayout: [],
  drag: null,
  pointer: null,
  hashTimer: null,
  fitted: false,
  fullscreen: false,
  interacting: false,
};

/* ── view maths ─────────────────────────────────────────────────────────── */

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/** Longitude on [-180, 180): the map has no left or right edge. */
function wrapLon(lon) {
  const value = ((Number(lon) + 180) % 360 + 360) % 360 - 180;
  return value === -180 ? -180 : value;
}

// Both flat projections use a degree of longitude as the horizontal unit.
const RAD = Math.PI / 180;
const isDiscMode = mode => mode==='ortho' || mode==='orthoFar';
const onDisc = () => isDiscMode(state.projection);
const discCenter = (mode=state.projection) => mode==='orthoFar' ? 180 : 0;
const discMode = center => center===180 ? 'orthoFar' : 'ortho';
const onHemisphere = (lon,lat,center=discCenter()) =>
  Math.abs(wrapLon(lon-center)) <= 90 || Math.abs(lat)===90;
const nativeDiameter = plate => 3474800/plate.scale;
const minDiscZoom = plate => Math.min(.6,nativeDiameter(plate)/(fittedDiscDiameter()*state.dpr));
const maxDiscZoom = plate => Math.max(4,4*nativeDiameter(plate)/fittedDiscDiameter());
const mercator = () => state.projection === 'mercator';
const latLimit = () => mercator() ? 85 : 90;
const ordinate = lat => mercator()
  ? Math.asinh(Math.tan(clamp(lat, -85, 85) * RAD)) / RAD : lat;
const latitude = y => mercator() ? Math.atan(Math.sinh(y * RAD)) / RAD : y;
const ppd = () => 2 * TILE * 2 ** state.zoom * state.scale / 360;
const fittedDiscDiameter = () => Math.min(state.width, state.height) * .94;
const discRadius = () => fittedDiscDiameter() * state.disc.k / 2;
const imageY = lat => state.height / 2 + (ordinate(state.centerLat) - ordinate(lat)) * ppd();
const latitudeAt = sy => latitude(ordinate(state.centerLat) + (state.height/2 - sy) / ppd());

function worldSize() {
  const rows = 2 ** state.zoom;
  return { cols: rows * 2, rows, w: rows * 2 * TILE, h: rows * TILE };
}

function viewZoom() {
  return onDisc() ? clamp(Math.log2(2 * Math.PI * discRadius() / 512), 0, 8) : state.zoom;
}

// Fixed orthographic plate, north up. Pan the image; the centre of projection
// never follows the pointer. Coordinates are relative to the lunar radius.
function discPoint(lon, lat, center=discCenter()) {
  return { x: Math.cos(lat*RAD) * Math.sin((lon-center)*RAD), y: -Math.sin(lat * RAD) };
}
function discGeo(x, y, center=discCenter()) {
  const rho = x*x + y*y;
  if (rho > 1 + 1e-12) return null;
  return { lon: wrapLon(center+Math.atan2(x, Math.sqrt(Math.max(0,1-rho))) / RAD),
           lat: -Math.asin(clamp(y,-1,1)) / RAD };
}
function lonlatToScreen(lon, lat) {
  if (onDisc()) {
    const p = discPoint(lon,lat), r = discRadius();
    return {x: state.width/2 + (p.x - state.disc.x)*r,
            y: state.height/2 + (p.y - state.disc.y)*r,
            visible: onHemisphere(lon,lat)};
  }
  return lonlatToScreenRaw(state.centerLon + wrapLon(lon-state.centerLon),lat);
}

function lonlatToScreenRaw(lon, lat) {
  if (onDisc()) return lonlatToScreen(lon,lat);
  return {x: state.width/2 + (lon - state.centerLon)*ppd(), y:imageY(lat),
          visible:Math.abs(lat) <= latLimit()};
}

function screenToLonLat(sx, sy) {
  if (onDisc()) return discGeo(state.disc.x + (sx-state.width/2)/discRadius(),
                              state.disc.y + (sy-state.height/2)/discRadius());
  const lat = latitudeAt(sy);
  if (Math.abs(lat) > latLimit()+1e-8) return null;
  return {lon:wrapLon(state.centerLon+(sx-state.width/2)/ppd()),lat:clamp(lat,-latLimit(),latLimit())};
}

function clampCenter() {
  if (onDisc()) {
    const d=state.disc;
    const norm=Math.max(1,Math.hypot(d.x,d.y));
    d.x/=norm;
    d.y/=norm;
    const geo=discGeo(d.x,d.y);
    state.centerLon=geo.lon;
    state.centerLat=geo.lat;
    return;
  }
  state.centerLon=wrapLon(state.centerLon);
  const max=Math.max(0,ordinate(latLimit()) - state.height/(2*ppd()));
  state.centerLat=latitude(clamp(ordinate(state.centerLat),-max,max));
}

function fitView() {
  endInteraction();
  if (onDisc()) {
    state.disc={x:0,y:0,k:1};
  } else {
    const fit = .94 * Math.min(state.width/360,state.height/(2*ordinate(latLimit())));
    state.zoom=clamp(Math.round(Math.log2(fit*360/512)),0,2);
    state.scale=fit*360/(512*2**state.zoom);
    state.centerLon=state.centerLat=0;
  }
  clampCenter();
  flushRender();
  scheduleFeatures();
  scheduleViewSave();
}

// Match the source to the canvas backing store, including its pixel budget.
// On Mercator only the horizontal scale is uniform.
function zoomToNative() {
  if (!onDisc() && !atlasAvailable) return;
  endInteraction();
  if (onDisc()) {
    state.disc.k = nativeDiameter(state.plate) / (fittedDiscDiameter() * state.dpr);
  } else {
    state.zoom = atlasMaxLevel;
    state.scale = atlasWidth / (worldSize().w * state.dpr);
  }
  clampCenter();
  flushRender();
  scheduleFeatures();
  scheduleViewSave();
}

function recenterAfterZoom(geo, pivot) {
  if (!geo) return;
  const dx=pivot.x-state.width/2, dy=pivot.y-state.height/2;
  if (onDisc()) {
    const p=discPoint(geo.lon,geo.lat);
    state.disc.x=p.x-dx/discRadius();
    state.disc.y=p.y-dy/discRadius();
  } else {
    state.centerLon=wrapLon(geo.lon-dx/ppd());
    state.centerLat=latitude(ordinate(geo.lat)+dy/ppd());
  }
}

function zoomBy(factor, anchor, defer) {
  const pivot = anchor || { x: state.width / 2, y: state.height / 2 };
  const geo = screenToLonLat(pivot.x, pivot.y);
  if (onDisc()) {
    state.disc.k=clamp(state.disc.k*factor,minDiscZoom(state.plate),maxDiscZoom(state.plate));
    recenterAfterZoom(geo,pivot);
    clampCenter();
    if (defer) renderSoon(); else render();
    scheduleFeatures();
    scheduleViewSave();
    return;
  }
  let nextScale = state.scale * factor;
  let nextZoom = state.zoom;
  while (nextScale >= 2 && nextZoom < MAX_ZOOM) {
    nextScale /= 2;
    nextZoom += 1;
  }
  while (nextScale < 0.5 && nextZoom > MIN_ZOOM) {
    nextScale *= 2;
    nextZoom -= 1;
  }
  state.zoom = nextZoom;
  state.scale = clamp(nextScale, 0.18, 16);
  recenterAfterZoom(geo, pivot);
  clampCenter();
  if (defer) renderSoon();
  else render();
  scheduleFeatures();
  scheduleViewSave();
}

/* ── canvas ─────────────────────────────────────────────────────────────── */

// All geometry and pointer coordinates stay in CSS pixels. Bound the two
// backing stores together to about 32 MiB on a typical high-DPI display.
function displayRatio(width, height) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  return Math.min(ratio, Math.sqrt(4194304 / (width * height)));
}
// Keep text at the device scale. Only the raster preview of a zoom burst
// may use a lower level. Panning and settled views retain full detail.
function rasterRatio() {
  return state.interacting && !state.drag && !state.manualDrag
    ? Math.min(1, state.dpr) : state.dpr;
}
function snapPixel(x) {
  return Math.round(x * state.dpr) / state.dpr;
}
function resizeCanvas() {
  const rect = stage.getBoundingClientRect();
  state.width = Math.max(1, rect.width);
  state.height = Math.max(1, rect.height);
  state.dpr = displayRatio(state.width, state.height);
  labelView = null;
  canvas.width = Math.max(1, Math.round(state.width * state.dpr));
  canvas.height = Math.max(1, Math.round(state.height * state.dpr));
  canvas.style.width = state.width + 'px';
  canvas.style.height = state.height + 'px';
  if (!state.fitted) {
    state.fitted = true;
    fitView();
  } else {
    clampCenter();
    render();
    scheduleFeatures();
  }
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function nextFrame(callback) {
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(callback);
  }
  return setTimeout(callback, 0);
}

function cancelFrame(id) {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  else clearTimeout(id);
}

let renderFrame = null;

/** Coalesce pointer-move redraws: one frame's work per displayed frame. */
let rebuildLabels = false;
function renderSoon(reuseLabels = false) {
  if (!reuseLabels) rebuildLabels = true;
  if (renderFrame !== null) return;
  renderFrame = nextFrame(() => {
    renderFrame = null;
    const reuse = !rebuildLabels;
    rebuildLabels = false;
    render(reuse);
  });
}

/** Cancel a queued coarse frame and paint the settled view immediately. */
function flushRender() {
  if (renderFrame !== null) {
    cancelFrame(renderFrame);
    renderFrame = null;
  }
  render();
}

function render(reuseLabels = false) {
  // The stage's flex layout can settle a frame after the first paint.  If the
  // canvas still carries the pre-layout size, the browser stretches it to the
  // stage box and the globe's limb reads as a squashed ellipse until a tile
  // happens to trigger a resize.  Measure before drawing instead.
  const rect = stage.getBoundingClientRect();
  if (rect.width > 1 && rect.height > 1
      && (Math.abs(rect.width - state.width) > 0.5
          || Math.abs(rect.height - state.height) > 0.5
          || displayRatio(state.width,state.height) !== state.dpr)) {
    resizeCanvas();
    // A resized stage is a new layout, even when the redraw was asked for by a
    // selection; never reuse boxes measured against the old canvas.
    selectionOnlyLayout = false;
    return;
  }
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  ctx.clearRect(0, 0, state.width, state.height);
  drawBackground();
  wantedTiles.clear();
  previewTiles.clear();
  if (onDisc()) drawPlate(); else if (atlasAvailable) drawTiles();
  syncTileRequests();
  if (state.marks.graticule) drawGraticule();
  drawLightingOverlay();
  paintFeatureLayer(reuseLabels);
  updateFeatureCount();
  drawManualMarks();
  featureTags.paint();
  if (!state.fullscreen) drawMapMeasure();
  drawScaleBar();
  const level = onDisc() ? '' : `z${state.zoom} · `;
  const magnification = onDisc() ? state.disc.k : state.scale * 2 ** (state.zoom + 1);
  const factor = magnification.toFixed(1) + '×';
  for (const button of zoomButtons) {
    const prefix = button.previousElementSibling;
    if (prefix.textContent !== level) prefix.textContent = level;
    if (button.textContent !== factor) button.textContent = factor;
  }
}

function drawBackground() {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, state.width, state.height);
}

function tileKey(z, x, y) {
  return z + '/' + x + '/' + y;
}

const wantedTiles = new Set();
// Pin coarse coverage inside the same LRU budget. Keep these separate from
// visible detail so a preview can never satisfy a full-resolution export.
const previewTiles = new Set();
const activeTiles = new Set();
const MAX_TILE_REQUESTS = 4;

function cacheTile(cache, key, url, targets) {
  let entry = cache.get(key);
  if (!entry) {
    entry = {cache, key, url, controller: null, image: null, ready: false, failed: false, failures: 0};
    cache.set(key, entry);
  }
  targets.add(entry);
  return entry;
}

function tileEntry(z, x, y, targets = wantedTiles) {
  const key = tileKey(z, x, y);
  const entry = cacheTile(state.tiles, key, '/api/map/tile/' + key + '.avif', targets);
  // Refresh recency for active tiles.
  state.tiles.delete(key);
  state.tiles.set(key, entry);
  return entry;
}

function discardTile(entry) {
  activeTiles.delete(entry);
  // Release the transient tile canvas once it is evicted. The image on the
  // composited main canvas remains valid.
  if (entry.plate && entry.image) entry.image.width=0;
  entry.controller?.abort();
  entry.cache.delete(entry.key);
}

function syncTileRequests() {
  let bytes = 0;
  for (const entry of state.tiles.values()) {
    if (entry.ready) bytes += entry.bytes;
    else if (!wantedTiles.has(entry) && !previewTiles.has(entry)) discardTile(entry);
  }
  for (const entry of state.tiles.values()) {
    if (bytes <= 32 * 1024 * 1024) break;
    if (!wantedTiles.has(entry) && !previewTiles.has(entry) && entry.ready) {
      bytes -= entry.bytes;
      discardTile(entry);
    }
  }
  pumpTileRequests();
}

function pumpTileRequests(refill = false) {
  let pending = 0;
  // Reserve at most one slot for background coverage while detail is pending.
  // Strip TIFFs in particular can touch many source rows for one overview.
  let previewActive = false;
  for (const entry of activeTiles) if (previewTiles.has(entry)) previewActive = true;
  if (!previewActive && activeTiles.size < MAX_TILE_REQUESTS) {
    for (const entry of previewTiles) {
      if (!entry.ready && !entry.failed && !wantedTiles.has(entry)) {
        loadTile(entry);
        break;
      }
    }
  }
  for (const entry of wantedTiles) {
    if (entry.ready || entry.failed || entry.cache.get(entry.key) !== entry) continue;
    pending++;
    if (!entry.controller && activeTiles.size < MAX_TILE_REQUESTS) loadTile(entry);
  }
  for (const entry of previewTiles) {
    if (entry.ready || entry.failed || wantedTiles.has(entry)) continue;
    pending++;
    if (!entry.controller && activeTiles.size < MAX_TILE_REQUESTS) loadTile(entry);
  }
  if (refill) return;
  state.loading = pending;
  updateLoading();
}

async function loadTile(entry) {
  const controller = new AbortController();
  const {signal} = controller;
  entry.controller = controller;
  activeTiles.add(entry);
  let src;
  try {
    if (entry.plate) {
      const image=await readPlateTile(entry,signal);
      if (signal.aborted) return;
      entry.image=image;
      entry.bytes=image.width*image.height*4;
      entry.ready=true;
      return;
    }
    let blob;
    const [z,x,y]=entry.key.split('/').map(Number);
    if (localAtlas?.[z]) {
      const level=localAtlas[z], i=y*level.cols+x;
      blob=level.file.slice(level.offsets[i],level.offsets[i+1],'image/avif');
    } else {
      const response = await fetch(entry.url, {signal});
      if (!response.ok) throw new Error(response.statusText);
      blob = await response.blob();
    }
    if (signal.aborted) return;
    src = URL.createObjectURL(blob);
    const image = new Image();
    await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => {
        image.onload = image.onerror = null;
        image.removeAttribute?.('src');
        resolve();
      }, {once: true});
      image.onload = resolve;
      image.onerror = reject;
      image.src = src;
    });
    if (signal.aborted) return;
    entry.image = image;
    entry.bytes = image.naturalWidth * image.naturalHeight * 4;
    entry.ready = true;
  } catch {
    if (!signal.aborted) entry.failed = ++entry.failures >= 2;
  } finally {
    if (src) URL.revokeObjectURL(src);
    entry.controller = null;
    activeTiles.delete(entry);
    if (!signal.aborted) {
      // Refill available slots between frames. Present completed tiles together.
      if (entry.ready && (wantedTiles.has(entry) || previewTiles.has(entry))) pumpTileRequests(true);
      renderSoon(true);
    }
  }
}

// One row of atlas tiles shares one set of vertical transforms. Mercator
// resamples only the visible strips. Adjacent strips meet on pixel boundaries.
function atlasRow(y, rows) {
  const degrees = 180 / rows, north = 90-y*degrees;
  const top = Math.max(0,snapPixel(imageY(north)));
  const bottom = Math.min(snapPixel(state.height),snapPixel(imageY(north-degrees)));
  if (bottom <= top) return null;
  // At 1:1, clip to whole source rows as well as whole destination pixels.
  // Inverting the rounded screen boundary would otherwise blend adjacent rows.
  if (!mercator() && Math.abs(ppd()*360*state.dpr-atlasWidth)<1e-6) {
    const height = atlasWidth / (2 * rows);
    const start = Math.round((top - imageY(north))*state.dpr) / height;
    const length = Math.round((bottom - top)*state.dpr) / height;
    return {top,bottom,strips:[{a:top,b:bottom,start,length}]};
  }
  const strips=[];
  const step = mercator()
    ? Math.max(1, Math.floor(Math.sqrt(8*(state.interacting ? 1.4 : .18)*ppd()/RAD)))
    : bottom-top;
  const v = line => clamp((north-latitudeAt(line))/degrees,0,1);
  for (let a=top,b; a<bottom; a=b) {
    b=Math.min(snapPixel(a+Math.max(step,1/state.dpr)),bottom);
    const start=v(a), end=v(b);
    if (end>start) strips.push({a,b,start,length:end-start});
  }
  return {top,bottom,strips};
}

function drawTiles() {
  // The old logical zoom can be almost a factor of two below the scale
  // being displayed. Select by physical pixel demand, independent of zoom
  // direction. Limit extra Mercator sampling near the poles.
  const stretch=mercator() ? Math.min(2,1/Math.cos(state.centerLat*RAD)) : 1;
  const demand=ppd()*360*rasterRatio()*stretch;
  const index=atlasLevels.findIndex(level=>atlasWidths[level]>=demand-1e-6);
  const beyondNative=ppd()*360*state.dpr>atlasWidth+1e-6;
  const z=beyondNative || index<0 ? atlasMaxLevel : atlasLevels[index];
  // z0 and z1 cover the whole Moon (2.5 MiB decoded), even on a deep link
  // opened directly at z8. Both are part of every supported base pack.
  for (const level of [0,1]) {
    for (let y=0;y<2**level;y++) for (let x=0;x<2**(level+1);x++) {
      tileEntry(level,x,y,previewTiles);
    }
  }
  const rows=2**Math.min(z,7), cols=2*rows;
  const size=360*ppd()/cols;
  const origin=state.width/2-(state.centerLon+180)*ppd();
  const x0=Math.floor(-origin/size), x1=Math.ceil((state.width-origin)/size);
  const rowAt = sy => (90-clamp(latitudeAt(sy),-latLimit(),latLimit()))*rows/180;
  const visible=[];
  for (let y=Math.max(0,Math.floor(rowAt(0))); y<Math.min(rows,Math.ceil(rowAt(state.height))); y++) {
    const band=atlasRow(y,rows);
    if (!band) continue;
    for (let sx=x0; sx<x1; sx++) {
      const x=((sx%cols)+cols)%cols;
      const left=snapPixel(origin+sx*size);
      const right=snapPixel(origin+(sx+1)*size);
      visible.push({x,y,band,left,right,dist:Math.hypot(left+right-state.width,band.top+band.bottom-state.height)});
    }
  }
  visible.sort((a,b)=>a.dist-b.dist);
  ctx.save();
  for (const {x,y,band,left,right} of visible) {
    let entry=tileEntry(z,x,y), span=1;
    if (!entry.ready) {
      for (let i=atlasLevels.indexOf(z)-1;i>=0;i--) {
        const a=atlasLevels[i];
        span=2**(Math.min(z,7)-Math.min(a,7));
        const key=tileKey(a,Math.floor(x/span),Math.floor(y/span));
        const cached=state.tiles.get(key);
        if (cached?.ready) { entry=cached; break; }
      }
    }
    if (!entry.ready) continue;
    // A low-resolution placeholder can stay smooth. Never blend native
    // samples when the user magnifies the last available layer.
    ctx.imageSmoothingEnabled=!(beyondNative && wantedTiles.has(entry));
    const sw=entry.image.naturalWidth/span;
    for (const {a,b,start,length} of band.strips) {
      ctx.drawImage(entry.image,(x%span)*sw,((y%span)+start)*sw,sw,length*sw,left,a,right-left,b-a);
    }
  }
  ctx.restore();
  const top=snapPixel(imageY(latLimit()));
  toneArea(0,top,state.width,snapPixel(imageY(-latLimit()))-top);
}

function toneArea(x,y,w,h) {
  const brightness=clamp(state.brightness,.2,3);
  if (brightness===1) return;
  ctx.save();
  if (brightness<1) ctx.fillStyle='rgba(0,0,0,'+(1-brightness)+')';
  else {
    ctx.globalCompositeOperation='lighter';
    ctx.fillStyle='rgba(255,255,255,'+Math.min(.65,(brightness-1)*.55)+')';
  }
  ctx.fillRect(x,y,w,h);
  ctx.restore();
}

// Reader for the LROC 8-bit single-band, uncompressed TIFF products. The
// browser owns the File. No image bytes, filename or path go to the server.
async function filePart(file, offset, length) {
  if (!Number.isSafeInteger(offset) || offset<0 || length<1 || length>16*1024*1024 ||
      offset+length>file.size) throw new Error('底图数据范围无效或文件不完整');
  const buf=await file.slice(offset,offset+length).arrayBuffer();
  if (buf.byteLength!==length) throw new Error('无法读取本地文件');
  return buf;
}

async function tiffDirectory(file, pos, le, primary) {
  const count=new DataView(await filePart(file,pos,2)).getUint16(0,le);
  if (count<4 || count>256) throw new Error('TIFF 目录无效');
  const table=new DataView(await filePart(file,pos+2,count*12+4));
  const values=new Map();
  for (let i=0;i<count*12;i+=12) {
    const tag=table.getUint16(i,le);
    if (![256,257,258,259,262,273,274,277,278,279,284,322,323,324,325,339,33550,33922,34735,34736].includes(tag)) continue;
    const type=table.getUint16(i+2,le), n=table.getUint32(i+4,le);
    const size=({3:2,4:4,12:8})[type];
    if (values.has(tag) || !size || !n || n>65536) throw new Error('不支持的 TIFF 字段');
    const address=n*size<=4 ? pos+2+i+8 : table.getUint32(i+8,le);
    const data=n*size<=4 ? new DataView(table.buffer,i+8,4) :
      new DataView(await filePart(file,address,n*size));
    const array=type===12 ? new Float64Array(n) : new Uint32Array(n);
    for (let j=0;j<n;j++) array[j]=type===12 ? data.getFloat64(j*8,le) :
      type===3 ? data.getUint16(j*2,le) : data.getUint32(j*4,le);
    values.set(tag,array);
  }
  const tag=(key,fallback=0)=>values.get(key)?.[0] ?? fallback;
  const w=tag(256),h=tag(257);
  if (!w || w!==h || w>34748 || tag(258)!==8 || tag(259,1)!==1 ||
      tag(262)!==1 || tag(274,1)!==1 || tag(277,1)!==1 || tag(339,1)!==1 || tag(284,1)!==1)
    throw new Error('请选择北向上、未压缩的 8 位灰度 LROC TIFF 原图');
  const tiled=values.has(324), offsets=values.get(tiled?324:273);
  const counts=values.get(tiled?325:279);
  const tile=tiled ? tag(322) : 256;
  if (tiled && (tile!==tag(323) || tile<64 || tile>512)) throw new Error('不支持此 TIFF 的分块尺寸');
  const stride=tiled ? tile : Math.min(w,tag(278,w));
  const total=tiled ? Math.ceil(w/tile)**2 : Math.ceil(h/stride);
  if (offsets?.length!==total || counts?.length!==total) throw new Error('图像索引不完整');
  for (let i=0;i<total;i++) {
    const required=tiled ? tile*tile : w*Math.min(stride,h-i*stride);
    if (!offsets[i] || counts[i]<required || offsets[i]+counts[i]>file.size)
      throw new Error('图像数据不完整');
    if (!tiled && offsets[i]!==offsets[0]+i*stride*w) throw new Error('该 TIFF 的行不连续');
  }
  const layer={w,tile,tiled,offsets,next:table.getUint32(count*12,le)};
  if (!primary || w===24000) return layer;
  const product=state.health.wac.find(p=>p.size===w);
  if (!product) throw new Error('不支持此 LROC 正射图尺寸');
  const keys=values.get(34735), params=values.get(34736);
  if (!keys || !params || !values.has(33550) || !values.has(33922))
    throw new Error('缺少原版正射图定位信息');
  const end=keys ? 4+4*keys[3] : 0;
  if (keys && (keys.length<4 || keys[0]!==1 || keys.length<end || keys.subarray(end).some(v=>v!==0)))
    throw new Error('TIFF 定位信息不完整');
  const geo=new Map();
  if (keys) for (let i=4;i<end;i+=4) {
    const key=keys[i], v=keys[i+1]===34736 ? params?.[keys[i+3]] : keys[i+3];
    if (![2057,2058,3075,3088,3089,3080,3081,3082,3083].includes(key)) continue;
    if (geo.has(key) || keys[i+2]!==1 || ![0,34736].includes(keys[i+1]) || !Number.isFinite(v))
      throw new Error('正射定位标签无效');
    geo.set(key,v);
  }
  const center=geo.get(3088);
  if (geo.get(3075)!==21 || ![0,180].includes(center) || geo.get(3089)!==0 ||
      geo.get(2057)!==1737400 || geo.get(2058)!==1737400 ||
      [3080,3081,3082,3083].some(k=>geo.has(k) && geo.get(k)!==0))
    throw new Error('需要月球正面或背面的 LROC 正射图');
  const scaling=values.get(33550), tie=values.get(33922);
  const origin=Math.ceil(w/2)*product.scale;
  if (![0,1].every(i=>Math.abs(scaling[i]-product.scale)<1e-5) ||
      tie[0]!==0 || tie[1]!==0 || tie[2]!==0 ||
      !(Math.abs(tie[3]+origin)<.002 && Math.abs(tie[4]-origin)<.002))
    throw new Error('LROC 地理定位参数不符');
  layer.geo={center,code:product.code,scale:scaling[0],origin:-tie[3]/scaling[0]};
  return layer;
}

// For a strip TIFF build one 1:8 overview in RAM. Read native rows in
// bounded bands, including when a high-zoom tile spans multiple strips.
async function createOverview(file,level,progress) {
  const step=8, w=Math.ceil(level.w/step), gray=new Uint8Array(w*w);
  for (let y=0;y<level.w;y+=128) {
    const h=Math.min(128,level.w-y);
    const bytes=new Uint8Array(await filePart(file,level.offsets[0]+y*level.w,h*level.w));
    for (let j=0;j<h;j+=step) {
      const line=(y+j)/step*w;
      const row=Math.min(h-2,j+3)*level.w;
      for (let x=0;x<w;x++) {
        const i=row+Math.min(level.w-2,x*step+3);
        gray[line+x]=(bytes[i]+bytes[i+1]+bytes[i+level.w]+bytes[i+level.w+1]+2)>>2;
      }
    }
    progress(Math.floor((y+h)/level.w*100));
  }
  return {w,gray,tile:256};
}

// A full-disc view needs only a fraction of even the 1:8 overview.
function smallerOverview(level) {
  const w=Math.ceil(level.w/4), gray=new Uint8Array(w*w);
  for (let y=0;y<w;y++) {
    for (let x=0;x<w;x++) {
      let total=0;
      for (let j=0;j<4;j++) {
        const i=Math.min(level.w-1,y*4+j)*level.w+Math.min(level.w-4,x*4);
        total+=level.gray[i]+level.gray[i+1]+level.gray[i+2]+level.gray[i+3];
      }
      gray[y*w+x]=(total+8)>>4;
    }
  }
  return {w,gray,tile:256};
}

async function openPlate(file,progress) {
  const header=new DataView(await filePart(file,0,24));
  const le=header.getUint16(0)===0x4949;
  if ((!le && header.getUint16(0)!==0x4d4d) || header.getUint16(2,le)!==42)
    throw new Error('请选择官方 .PYR.TIF 或 .TIF 文件');
  let pos=header.getUint32(4,le);
  const levels=[];
  while (pos) {
    if (levels.length>=12) throw new Error('TIFF 层数异常');
    const layer=await tiffDirectory(file,pos,le,!levels.length);
    if (!levels.length && layer.w===24000) {
      if (layer.tiled || layer.next || file.size!==576024944)
        throw new Error('需要 34748 或 24000 像素的 LROC 正面原图');
      const digest=await crypto.subtle.digest('SHA-256',await filePart(file,0,24898));
      if (Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')!==
          '17b79d295b678fe15d5a097463402ddc598fc2b3c33fdd86714445cdcec3305a')
        throw new Error('旧版 LROC 定位信息不匹配');
      layer.geo={center:0,code:'2011',scale:3474800/layer.w,origin:layer.w/2};
    }
    if (levels.length && (!levels[0].tiled || layer.w!==Math.floor(levels.at(-1).w/2) || !layer.tiled)) throw new Error('金字塔层序错误');
    levels.push(layer);
    pos=layer.next;
  }
  if (!levels.length) throw new Error('未找到图像数据');
  const size=levels[0].w;
  if (!levels[0].tiled) {
    const preview=await createOverview(file,levels[0],progress);
    // Half-resolution tiles share 256 source rows with the native tiles.
    // A 2x2 box at the right or bottom of an odd raster would cross a row.
    if (size%2===0) levels.push({w:size/2,tile:128,offsets:levels[0].offsets,step:2});
    levels.push(preview,smallerOverview(preview));
  }
  else if (levels.at(-1).w>2048) throw new Error('缺少缩略层，请使用官方 PYR.TIF');
  return {file,size,levels,bands:new Map(),...levels[0].geo};
}

async function readPlateTile(entry,signal) {
  const {plate,layer,x,y}=entry;
  const {w,tile,gray,tiled,offsets}=layer;
  const left=x*tile,top=y*tile;
  const out=document.createElement('canvas');
  out.width=Math.min(tile,w-left);
  out.height=Math.min(tile,w-top);
  const g=out.getContext('2d');
  const step=layer.step || 1;
  let bytes=gray, offset=top*w+left, stride=w;
  if (plate.remote) {
    const res=await fetch('/api/map/plate/'+plate.id+'/'+w+'/'+x+'/'+y,{signal});
    if (!res.ok) throw new Error('底图读取失败');
    bytes=new Uint8Array(await res.arrayBuffer());
    if (bytes.length!==out.width*out.height) throw new Error('图块不完整');
    stride=out.width;
    offset=0;
  } else if (tiled) {
    bytes=new Uint8Array(await filePart(plate.file,offsets[y*Math.ceil(w/tile)+x],tile*tile));
    offset=0;
    stride=tile;
  } else if (!gray) {
    // Neighbouring tiles share the same read. Keep at most two band promises.
    let pending=plate.bands.get(y);
    if (!pending) {
      pending=filePart(plate.file,offsets[0]+top*step*plate.size,out.height*step*plate.size);
      plate.bands.set(y,pending);
      if (plate.bands.size>2) plate.bands.delete(plate.bands.keys().next().value);
    }
    bytes=new Uint8Array(await pending);
    offset=left*step;
    stride=plate.size*step;
  }
  if (signal.aborted) return null;
  const rgba=g.createImageData(out.width,out.height);
  for (let row=0,d=0;row<out.height;row++) {
    let src=offset+row*stride;
    for (let i=0;i<out.width;i++) {
      const v=step===1 ? bytes[src] :
        (bytes[src]+bytes[src+1]+bytes[src+plate.size]+bytes[src+plate.size+1]+2)>>2;
      src+=step;
      rgba.data[d++]=v;
      rgba.data[d++]=v;
      rgba.data[d++]=v;
      rgba.data[d++]=255;
    }
  }
  g.putImageData(rgba,0,0);
  return out;
}

function plateEntry(plate,layer,x,y,targets) {
  const key='lroc/'+plate.id+'/'+layer.w+'/'+x+'/'+y;
  const entry=cacheTile(state.tiles,key,null,targets);
  state.tiles.delete(key);
  state.tiles.set(key,entry);
  if (!entry.plate) Object.assign(entry,{plate,layer,x,y});
  return entry;
}

function drawPlate() {
  const plate=state.plate;
  const r=discRadius(), scale=2*r/nativeDiameter(plate);
  const size=plate.size*scale;
  const cx=state.width/2-state.disc.x*r, cy=state.height/2-state.disc.y*r;
  const left=cx-plate.origin*scale, top=cy-plate.origin*scale;
  let layer=plate.levels[0];
  for (const level of plate.levels) {
    if (level.w>=size*rasterRatio()-1e-7) layer=level;
  }
  const beyondNative=size*state.dpr>plate.size+1e-6;
  if (beyondNative) layer=plate.levels[0];
  // Use the TIFF pyramid or an existing downsampled strip overview. No
  // second TIFF copy or full-size backing canvas is needed.
  const overview=plate.levels.find(l=>l.w<=800) || plate.levels.at(-1);
  const count=Math.ceil(overview.w/overview.tile);
  for (let y=0;y<count;y++) for (let x=0;x<count;x++) {
    plateEntry(plate,overview,x,y,previewTiles);
  }
  const unit=layer.tile*size/layer.w;
  const cols=Math.ceil(layer.w/layer.tile);
  const xmin=Math.max(0,Math.floor(-left/unit)), xmax=Math.min(cols,Math.ceil((state.width-left)/unit));
  const ymin=Math.max(0,Math.floor(-top/unit)), ymax=Math.min(cols,Math.ceil((state.height-top)/unit));
  const visible=[];
  for (let y=ymin;y<ymax;y++) for (let x=xmin;x<xmax;x++) {
    const dx=left+(x+.5)*unit-state.width/2,dy=top+(y+.5)*unit-state.height/2;
    visible.push({x,y,dist:dx*dx+dy*dy});
  }
  // Strip TIFFs are read in row order. Sorting them by radius instead
  // would evict the shared bands and read the same source rows repeatedly.
  if (plate.remote || layer.tiled || layer.gray) visible.sort((a,b)=>a.dist-b.dist);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx,cy,r,0,Math.PI*2);
  ctx.clip();
  const paint=entry=>{
    const factor=size/entry.layer.w;
    const px=entry.x*entry.layer.tile,py=entry.y*entry.layer.tile;
    const x0=snapPixel(left+px*factor),y0=snapPixel(top+py*factor);
    const x1=snapPixel(left+(px+entry.image.width)*factor);
    const y1=snapPixel(top+(py+entry.image.height)*factor);
    if (x1<=0 || y1<=0 || x0>=state.width || y0>=state.height) return;
    ctx.imageSmoothingEnabled=!(beyondNative && entry.layer===plate.levels[0]);
    ctx.drawImage(entry.image,x0,y0,x1-x0,y1-y0);
  };
  const ready=[];
  for (const {x,y} of visible) {
    const entry=plateEntry(plate,layer,x,y,wantedTiles);
    if (entry.ready) ready.push(entry);
  }
  // Coarse disc first, then previously decoded neighbours, then exact detail.
  if (ready.length<visible.length) {
    if (overview!==layer) {
      for (const entry of previewTiles) if (entry.ready) paint(entry);
    }
    for (const entry of state.tiles.values()) {
      if (entry.plate===plate && entry.ready && entry.layer!==layer && entry.layer!==overview &&
          entry.layer.w>=layer.w/2.01 && entry.layer.w<=layer.w*2.01) paint(entry);
    }
  }
  for (const entry of ready) paint(entry);
  toneArea(left,top,size,size);
  ctx.restore();
}

function clearPlateCache() {
  for (const entry of state.tiles.values()) if (entry.plate) discardTile(entry);
  state.plate?.bands?.clear();
}

function changeMap(mode) {
  if (isDiscMode(mode) && !state.plate) return;
  endInteraction();
  if (!onDisc()) {
    if (isDiscMode(mode) && state.hashTimer) {
      clearTimeout(state.hashTimer);
      saveViewState();
    }
    state.flatPosition={lon:state.centerLon,lat:state.centerLat};
  } else if (!isDiscMode(mode)) {
    rememberDisc();
    clearPlateCache();
    state.centerLon=state.flatPosition.lon;
    state.centerLat=state.flatPosition.lat;
  }
  state.projection=mode;
  if (!onDisc()) state.flatProjection=mode;
  describeBase();
  labelView=null;
  labelPlacements=null;
  state.pointer=null;
  clampCenter();
  updatePositionReadout(state.centerLon,state.centerLat);
  flushRender();
  scheduleFeatures();
  scheduleViewSave();
}

const availablePlates=new Map();
let localAtlas=null;
let atlasAvailable=false;
let atlasMaxLevel=0, atlasWidth=0, atlasLevels=[], atlasWidths={};
let installedWidths={};

function configureAtlas(info) {
  if (info) {
    installedWidths={};
    for (const z of info.levels || []) {
      installedWidths[z]=info.widths?.[z] ?? (z===info.levels.at(-1) ? info.size[0] : 512*2**z);
    }
  }
  // Imported packs replace the current map. A loose extension augments it.
  atlasWidths=localAtlas?.[0] ? {} : {...installedWidths};
  localAtlas?.forEach((level,z)=>{atlasWidths[z]=level.width});
  atlasLevels=Object.keys(atlasWidths).map(Number).sort((a,b)=>a-b);
  atlasAvailable=atlasLevels.includes(0);
  atlasMaxLevel=atlasLevels.at(-1) ?? 0;
  atlasWidth=atlasWidths[atlasMaxLevel] || 0;
}
let scanIssues=[];

// Only the current page remembers adjustments. Both flat projections share one map.
const brightnessByBase = new Map();
function brightnessKey() {
  if (!onDisc()) return 'sldem';
  const {center, id, name} = state.plate;
  return [center, id, name].join('/');
}

function defaultBrightness() {
  return state.projection === 'ortho' ? 1.2 : 1;
}

function showBrightness(value) {
  const slider = $('base-brightness');
  const text = Math.round(value * 100) + '%';
  state.brightness = value;
  slider.value = String(value);
  paintRange(slider);
  slider.setAttribute('aria-valuetext', text);
  $('base-brightness-value').textContent = text;
}

function describeBase() {
  const fallback = defaultBrightness();
  showBrightness(brightnessByBase.get(brightnessKey()) ?? fallback);
  const percent = Math.round(fallback * 100) + '%';
  $('base-brightness').title = '双击复位到 ' + percent;
  $('base-brightness-reset').title = '复位到 ' + percent;
  const status=$('lroc-status');
  const disc=onDisc(), plate=state.plate;
  const empty=!disc && !atlasAvailable;
  const messages=[...scanIssues];
  if (disc) messages.unshift(plate.name);
  else if (empty) messages.unshift('kernels · 未找到可用底图');
  else if (localAtlas) messages.unshift('临时全月图');
  status.hidden=!messages.length;
  status.dataset.error=String(empty || !!scanIssues.length);
  status.textContent=messages.join(' · ');
  status.title=status.textContent;
  $('basemap').value=disc ? plate.id : 'sldem';
  $('basemap').disabled=empty;
  const projection=$('projection');
  projection.value=state.projection;
  projection.disabled=empty;
  for (const select of [$('basemap'), projection]) {
    select.parentElement.dataset.choice = select.selectedOptions[0]?.label || '';
  }
  for (const option of projection.options) {
    option.disabled=isDiscMode(option.value) ? !preferredPlateId(discCenter(option.value)) : !atlasAvailable;
  }
  for (const button of zoomButtons) {
    button.disabled=empty;
    button.title=empty ? '未找到可用底图' : mercator()
      ? '双击按底图原始像素显示（100%，墨卡托按水平方向计算）'
      : '双击按底图原始像素显示（100%）';
  }
  $('export-map').disabled=empty;
  $('image-size').textContent=empty?'—':disc ? plate.size+' × '+plate.size : atlasWidth+' × '+atlasWidth/2;
  $('image-size').title=disc ? 'LROC WAC · NASA/GSFC/Arizona State University' : 'SLDEM2015 + LOLA，固定西向 12° 地形晕渲';
  $('sample-title').textContent=disc ? '盘心采样' : '赤道采样';
  $('image-sampling').textContent=empty?'—':disc ? plate.scale.toFixed(1)+' m/px' : (2*Math.PI*1737400/atlasWidth).toFixed(1)+' m/px';
  $('source-label').textContent=empty?'—':disc ? 'LROC WAC · NASA/GSFC/ASU · DE440s' : 'SLDEM2015 + LOLA · DE440s';
}

// The two discs have independent view centres and preferred resolutions.
const discViews=new Map();
const plateKey=center=>'lunarmap-static-last-plate'+(center===180?'-far':'');

function rememberDisc() {
  if (!onDisc() || !state.plate) return;
  const center=discCenter();
  const view={...state.disc};
  discViews.set(center,view);
  if (state.plate.remote) {
    try { localStorage.setItem(plateKey(center)+'-view',JSON.stringify(view)); } catch {}
  }
}

function restoredDisc(center) {
  if (discViews.has(center)) return {...discViews.get(center)};
  try {
    const d=JSON.parse(localStorage.getItem(plateKey(center)+'-view'));
    if (d && [d.x,d.y,d.k].every(Number.isFinite) && Math.hypot(d.x,d.y)<=1.000001)
      return {x:d.x,y:d.y,k:d.k};
  } catch {}
  return {x:0,y:0,k:1};
}

function preferredPlateId(center) {
  if (availablePlates.get(state.plate?.id)?.center===center) return state.plate.id;
  try {
    const last=localStorage.getItem(plateKey(center));
    if (availablePlates.get(last)?.center===center) return last;
  } catch {}
  return [...availablePlates.values()].find(p=>p.center===center)?.id;
}

function chooseBase(id,reset=false) {
  if (id==='sldem') {
    if (atlasAvailable) changeMap(state.flatProjection);
    return;
  }
  const plate=availablePlates.get(id);
  if (!plate) return;
  rememberDisc();
  const selected = state.selected && labelPosition(state.selected);
  if (selected && !onHemisphere(selected.lon,selected.lat,plate.center))
    selectFeature(null);
  if (plate!==state.plate) clearPlateCache();
  state.plate=plate;
  if (plate.remote) {
    try { localStorage.setItem(plateKey(plate.center),plate.id); } catch {}
  }
  state.disc=reset ? {x:0,y:0,k:1} : restoredDisc(plate.center);
  if (state.pendingDisc && state.pendingCenter===plate.center) state.disc=state.pendingDisc;
  state.pendingDisc=null;
  state.disc.k=clamp(state.disc.k,minDiscZoom(plate),maxDiscZoom(plate));
  changeMap(discMode(plate.center));
}

function listChoices() {
  const select=$('basemap');
  const flat=new Option('SLDEM + LOLA','sldem');
  flat.disabled=!atlasAvailable;
  select.replaceChildren(flat);
  for (const plate of availablePlates.values()) {
    const label=(plate.center===180?'背面':'正面')+' · '+plate.code;
    const option=new Option(label+(plate.tiled?' PYR':' TIF')+(plate.remote?'':' · 临时'),plate.id);
    option.title=plate.name;
    select.add(option);
  }
}

function installSources(info,rescan=false) {
  const current=onDisc()?state.plate.id:'sldem';
  const temporary=availablePlates.get('lroc');
  availablePlates.clear();
  for (const item of info.plates || []) {
    availablePlates.set(item.id,{...item,remote:true,bands:new Map()});
  }
  if (temporary) availablePlates.set('lroc',temporary);
  scanIssues=info.issues || [];
  configureAtlas(info);
  if (rescan) for (const entry of state.tiles.values()) discardTile(entry);
  listChoices();
  const center=state.pendingDisc ? state.pendingCenter : discCenter();
  let wanted=rescan ? current : 'sldem';
  if (state.pendingDisc || wanted!=='sldem') {
    const requested=state.pendingDisc ? state.pendingPlateId : wanted;
    wanted=availablePlates.get(requested)?.center===center ? requested : preferredPlateId(center);
    if (!wanted && atlasAvailable) {
      if (state.pendingDisc) {
        const {lon,lat}=discGeo(state.pendingDisc.x,state.pendingDisc.y,center);
        state.centerLon=lon;
        state.centerLat=lat;
      }
      wanted='sldem';
    }
  }
  if (!wanted || (wanted==='sldem' && !atlasAvailable))
    wanted=preferredPlateId(0) || preferredPlateId(180);
  if (wanted==='sldem' || !wanted) state.pendingDisc=null;
  if (!onDisc()) state.flatProjection=state.projection;
  if (wanted && wanted!=='sldem') chooseBase(wanted);
  else if (onDisc()) changeMap(state.flatProjection);
  else {
    describeBase();
    render();
  }
}

// Optional, session-only file chooser. The normal startup path scans kernels.
// Blob slices reference the original file. Read only the directory and level headers.
async function packedAtlas(file) {
  const read=async (offset,n)=>new DataView(await filePart(file,offset,n));
  const bad=()=>{throw new Error('全月图需要完整的 .lmap 或原版无压缩 ZIP')};
  const end=await read(file.size-22,22);
  const count=end.getUint16(10,true);
  const directory=end.getUint32(16,true), length=end.getUint32(12,true);
  if (end.getUint32(0,true)!==0x06054b50 || end.getUint32(4,true) ||
      end.getUint16(8,true)!==count || count<6 || count>9 || end.getUint16(20,true) ||
      length>65536 || directory+length!==file.size-22) bad();
  const table=await read(directory,length), parts=[];
  let pos=0, entry=0;
  for (let i=0;i<count;i++) {
    if (entry+46>length || table.getUint32(entry,true)!==0x02014b50 ||
        table.getUint32(entry+42,true)!==pos) bad();
    const h=await read(pos,30);
    if (h.getUint32(0,true)!==0x04034b50 || h.getUint32(6,true)) bad();
    for(let j=0;j<14;j++) if(h.getUint8(14+j)!==table.getUint8(entry+16+j)) bad();
    const size=h.getUint32(22,true), name=h.getUint16(26,true);
    const start=pos+30+name+h.getUint16(28,true);
    pos=start+size;
    if (size<16 || size!==h.getUint32(18,true) || pos>directory) bad();
    const part=file.slice(start,pos);
    part.name=file.name;
    parts.push(part);
    entry+=46+name+table.getUint16(entry+30,true)+table.getUint16(entry+32,true);
  }
  if (entry!==length || pos!==directory) bad();
  return parts;
}

async function openAtlas(files,packed=false) {
  const levels=[];
  if (files.length>9) throw new Error('全月图最多九层');
  for (const file of files) {
    const h=new DataView(await filePart(file,0,16));
    const cols=h.getUint32(4,true),rows=h.getUint32(8,true),px=h.getUint32(12,true);
    const z=px===720&&rows===128 ? 8 : Math.log2(rows);
    if (h.getUint32(0,true)!==0x314e4d4c || !Number.isInteger(z) || z<0 || z>8 || (packed && z>=files.length) ||
        cols!==2*rows || rows!==2**Math.min(z,7) || (px!==(z===8?720:256) && !(packed && files.length===8 && z===7 && px===304)))
      throw new Error(file.name+' 图包头无效');
    if (levels[z]) throw new Error('全月图重复层 z'+z);
    const n=rows*cols+1, length=16+8*n;
    const data=new DataView(await filePart(file,0,length));
    const offsets=new Float64Array(n);
    for(let i=0;i<n;i++) {
      const v=Number(data.getBigUint64(16+i*8,true));
      if (!Number.isSafeInteger(v) || (i===0 ? v!==length : v<=offsets[i-1] || v-offsets[i-1]>4194304))
        throw new Error(file.name+' 索引无效');
      offsets[i]=v;
    }
    if(offsets[n-1]!==file.size) throw new Error(file.name+' 文件不完整');
    for (const i of [0,n-2]) {
      if (offsets[i+1]-offsets[i]<12 || new TextDecoder().decode(await filePart(file,offsets[i]+4,8))!=='ftypavif')
        throw new Error(file.name+' 图块格式无效');
    }
    levels[z]={file,cols,offsets,width:cols*px};
  }
  return levels;
}

async function importLevels(files) {
  let combined=[];
  for (const file of files) {
    const magic=new DataView(await filePart(file,0,4)).getUint32(0,true);
    const items=magic===0x04034b50 ? await openAtlas(await packedAtlas(file),true) : await openAtlas([file]);
    items.forEach((level,z)=>{
      if (combined[z]) throw new Error('全月图重复层 z'+z);
      combined[z]=level;
    });
  }
  const base=[0,1,2,3,4,5];
  if (base.some(z=>combined[z])) {
    if (!base.every(z=>combined[z])) throw new Error('基础层不完整，请选择完整基础包');
  } else {
    if (!atlasAvailable) throw new Error('请先安装完整基础包');
    if (localAtlas) combined=Object.assign(localAtlas.slice(),combined);
  }
  return combined;
}

function wireSourcePicker() {
  const dialog=$('source-picker'), rows=$('source-rows');
  function fill(center) {
    const far=center===180;
    $('source-near').setAttribute('aria-pressed',String(!far));
    $('source-far').setAttribute('aria-pressed',String(far));
    rows.replaceChildren();
    const stem=far?'WAC_ROI_FARSIDE_DUSK':'WAC_ROI_NEARSIDE_DAWN';
    const site='https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/WAC_ROI/';
    const link=(cell,url,text,title)=>{
      const a=document.createElement('a');
      a.href=url; a.target='_blank'; a.rel='noopener noreferrer';
      a.textContent=text; a.title=title; a.setAttribute('aria-label',title+' · '+text);
      cell.append(a);
    };
    const bytes=n=>n>=2**30 ? (n/2**30).toFixed(2)+' GiB' :
      n>=2**20 ? (n/2**20).toFixed(1)+' MiB' : Math.round(n/1024)+' KiB';
    for (const spec of state.health.wac) {
      const id=stem+(far?'_O000N1800_':'_O000N0000_')+spec.code;
      const tr=rows.insertRow();
      link(tr.insertCell(),'https://data.lroc.im-ldi.com/lroc/view_rdr_product/'+id,spec.code+' ↗','LROC 官方产品页');
      tr.insertCell().textContent=spec.size;
      tr.insertCell().textContent=spec.scale.toFixed(1);
      for (const pyr of [true,false]) {
        const file=id+(pyr?'.PYR.TIF':'.TIF');
        const cell=tr.insertCell();
        link(cell,site+stem+'/'+file,bytes(pyr?spec.pyramid:spec.plain),'下载 '+file);
        if ([...availablePlates.values()].some(p=>p.center===center && p.code===spec.code && p.tiled===pyr)) {
          cell.className='installed';
          cell.querySelector('a').title+='（已载入）';
        }
      }
    }
    $('source-legacy').hidden=far;
    dialog.querySelector('.source-sides span').hidden=!availablePlates.size;
    $('source-legacy').querySelector('td:last-child').classList.toggle('installed',
      [...availablePlates.values()].some(p=>p.code==='2011'));
  }
  $('source-near').onclick=()=>fill(0);
  $('source-far').onclick=()=>fill(180);
  $('source-open').onclick=()=>{
    if (!state.health?.wac) return;
    fill(discCenter());
    dialog.showModal();
  };
  $('source-close').onclick=()=>dialog.close();
  dialog.addEventListener('click',event=>{
    const r=dialog.getBoundingClientRect();
    if (event.target===dialog && (event.clientX<r.left || event.clientX>r.right ||
        event.clientY<r.top || event.clientY>r.bottom)) dialog.close();
  });
}

function wireBases() {
  $('projection').addEventListener('change', e=>{
    const mode=e.target.value;
    if (isDiscMode(mode)) chooseBase(preferredPlateId(discCenter(mode)));
    else if (atlasAvailable) changeMap(mode);
  });
  $('basemap').addEventListener('change',e=>chooseBase(e.target.value));
  wireSourcePicker();
  const button=$('lroc-import'), input=$('lroc-file'), status=$('lroc-status');
  const scan=$('base-rescan');
  async function run(task) {
    if (button.disabled) return;
    button.disabled=scan.disabled=true;
    status.hidden=false;
    status.dataset.error='false';
    status.textContent='读取底图…';
    try {await task()}
    catch (error) {
      status.dataset.error='true';
      status.textContent=error.message || '文件读取失败';
    } finally {button.disabled=scan.disabled=false}
  }
  scan.addEventListener('click',()=>run(async()=>{
    const response=await fetch('/api/map/basemaps?rescan=1');
    if (!response.ok) throw new Error('当前服务不支持重新扫描');
    const info=await response.json();
    localAtlas=null;
    installSources(info,true);
  }));
  button.addEventListener('click',()=>input.click());
  input.addEventListener('change',()=>{
    const files=[...input.files];
    input.value='';
    if (!files.length) return;
    run(async()=>{
      const magic=new DataView(await filePart(files[0],0,4)).getUint32(0,true);
      if (magic===0x04034b50 || magic===0x314e4d4c || files.length>1) {
        const atlas=await importLevels(files);
        for (const entry of state.tiles.values()) if (!entry.plate) discardTile(entry);
        localAtlas=atlas;
        configureAtlas();
        listChoices();
        chooseBase('sldem');
        return;
      }
      if(files.length!==1) throw new Error('请选择一张 LROC 原图');
      const file=files[0];
      const plate=await openPlate(file,percent=>status.textContent='生成预览 '+percent+'%');
      Object.assign(plate,{id:'lroc',name:file.name,tiled:plate.levels[0].tiled});
      // A new temporary file starts at full disc.
      availablePlates.set('lroc',plate);
      listChoices();
      chooseBase('lroc',true);
    });
  });
}

function lightZoneOffset() {
  const value = Number($('light-tz') && $('light-tz').value);
  return Number.isFinite(value) ? value : 0;
}

/** A UTC offset as the page writes it: the sign is always there, +8 or -5. */
function formatZoneOffset(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '+0';
  const rounded = Math.round(number * 10) / 10;
  const sign = rounded >= 0 ? '+' : '';
  return sign + (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1));
}

/** Set the date/time controls to "now" in the chosen observer time zone. */
function setLightNow() {
  const now = new Date(Date.now() + lightZoneOffset() * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  $('light-when').value = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-`
    + `${pad(now.getUTCDate())}T${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
}

/** The selected local date/time + zone, as an ISO UTC instant. */
function lightingWhen() {
  const value = $('light-when') && $('light-when').value;
  if (!value) return '';
  const local = Date.parse(`${value.length === 16 ? `${value}:00` : value}Z`);
  if (!Number.isFinite(local)) return '';
  return new Date(local - lightZoneOffset() * 3600 * 1000)
    .toISOString().slice(0, 19) + 'Z';
}

function unitVector(lon, lat) {
  const lo = lon * Math.PI / 180;
  const la = lat * Math.PI / 180;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0]];
}

/** Points on the terminator, sampled as a circle in three dimensions.
 *
 * The terminator is the great circle whose plane is perpendicular to the Sun's
 * direction.  Sampling it in longitude -- the old way, one point per degree --
 * crowds the samples at the poles and, on the globe, turns the near-limb part
 * of the curve into long straight chords between sparse projections.  A circle
 * in three dimensions is evenly sampled in *screen* distance in every
 * projection, so the dashed line stays a smooth arc.
 */
function terminatorPoints(subsolar, count = 480) {
  const sun = unitVector(subsolar.lon, subsolar.lat);
  const helper = Math.abs(sun[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const raw = cross3(sun, helper);
  const norm = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  const e1 = raw.map((value) => value / norm);
  const e2 = cross3(sun, e1);
  const points = [];
  for (let index = 0; index < count; index += 1) {
    const angle = 2 * Math.PI * index / count;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const v = [
      c * e1[0] + s * e2[0],
      c * e1[1] + s * e2[1],
      c * e1[2] + s * e2[2],
    ];
    points.push({
      lon: Math.atan2(v[1], v[0]) * 180 / Math.PI,
      lat: Math.asin(clamp(v[2], -1, 1)) * 180 / Math.PI,
    });
  }
  return points;
}

/** One parallel of latitude, broken where it goes behind the globe. */
function drawParallel(latDeg, colour, dash = [4, 4], width = 1) {
  ctx.save();
  ctx.beginPath();
  let started = false;
  for (let lon = -180; lon <= 180; lon += 2) {
    const point = lonlatToScreen(lon, latDeg);
    if (point.visible === false) { started = false; continue; }
    if (!started) { ctx.moveTo(point.x, point.y); started = true; }
    else ctx.lineTo(point.x, point.y);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.restore();
}

function terminatorLat(lon, subsolar) {
  const sun = unitVector(subsolar.lon, subsolar.lat);
  const lo = lon * Math.PI / 180;
  const a = sun[0] * Math.cos(lo) + sun[1] * Math.sin(lo);
  const b = sun[2];
  if (Math.abs(a) < 1e-12 && Math.abs(b) < 1e-12) return null;
  let lat = Math.atan2(-a, b) * 180 / Math.PI;
  if (lat > 90) lat -= 180;
  if (lat < -90) lat += 180;
  return lat;
}

function drawLightPoint(lon, lat, colour, label) {
  const p = lonlatToScreen(lon, lat);
  if (p.visible === false) return;
  if (p.x < -40 || p.y < -40 || p.x > state.width + 40 || p.y > state.height + 40) return;
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.x - 7, p.y); ctx.lineTo(p.x + 7, p.y);
  ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x, p.y + 7);
  ctx.stroke();
  ctx.font = '10px "PingFang SC", system-ui, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText(label, p.x + 8, p.y - 6);
  ctx.restore();
}

function drawLightingOverlay() {
  const light = state.lighting;
  const marks = state.marks;
  // Geometric marks first: they are geometry, not lighting, so they stay when
  // the shaded tiles are switched off.
  // When selected, the equator is drawn above the graticule's 0° parallel.
  if (marks.equator) {
    drawParallel(0, 'rgba(150, 200, 255, .55)');
  }
  if (marks.poles) {
    drawLightPoint(0, 90, '#9ecbff', 'N');
    drawLightPoint(0, -90, '#9ecbff', 'S');
  }
  if (!light) return;
  const subsolar = light.subsolar;

  if (marks.terminator) {
    const curve = terminatorPoints(subsolar);
    ctx.save();
    ctx.beginPath();
    let started = false;
    let lastX;
    for (const point of curve) {
      const p = lonlatToScreen(point.lon, point.lat);
      if (!onDisc() && Math.abs(p.x-lastX)>180*ppd()) started=false;
      lastX=p.x;
      if (p.visible === false) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = 'rgba(240, 196, 120, .9)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.restore();
  }

  if (marks.subsolar) {
    drawLightPoint(subsolar.lon, subsolar.lat, '#ffd166', '日下点');
  }
  if (marks.libration && light.sub_earth) {
    drawLightPoint(light.sub_earth.lon, light.sub_earth.lat, '#7ae0d0', '天平动点');
  }
}

let observationRequest = 0;
async function loadLighting() {
  const request = ++observationRequest;
  const validity = $('light-when').validity;
  if (validity.rangeOverflow || validity.rangeUnderflow) {
    state.lighting = null;
    document.querySelectorAll('[id^="mi-map-"]').forEach(node => node.textContent = '—');
    render();
    throw new Error('观测时间支持 2000–2050 年');
  }
  const params = new URLSearchParams();
  const when = lightingWhen();
  if (when) params.set('when', when);
  params.set('lat', $('light-lat').value || '0');
  params.set('lon', $('light-lon').value || '0');
  params.set('height_m', $('light-height').value || '0');
  const response = await fetch('/api/map/observer?' + params.toString());
  if (request !== observationRequest) return;
  if (!response.ok) {
    state.lighting = null;
    document.querySelectorAll('[id^="mi-map-"]').forEach(node => node.textContent = '—');
    render();
    throw new Error((await response.json()).error);
  }
  const obs = await response.json();
  if (request !== observationRequest) return;
  state.lighting = obs;
  const subsolar = state.lighting.subsolar;
  const phase = state.lighting.phase || {};
  const phaseName = state.language === 'en'
    ? (phase.name_en || phase.name_zh || '')
    : (phase.name_zh || phase.name_en || '');
  const set = (id, text) => {
    const node = $(id);
    if (node) node.textContent = text;
  };
  const moon = state.lighting.moon || {};
  const subEarth = state.lighting.sub_earth || {};
  set('mi-map-phase', phaseName || '—');
  set('mi-map-illum', `${Number(phase.illumination_percent || 0).toFixed(1)}%`);
  set('mi-map-phase-angle', `${Number(phase.phase_angle_deg || 0).toFixed(2)}°`);
  set('mi-map-age', `${Number(phase.age_days || 0).toFixed(2)} d`);
  set('mi-map-libration', `${Number(subEarth.lon || 0).toFixed(2)}° / ${Number(subEarth.lat || 0).toFixed(2)}°`);
  set('mi-map-subsolar', `${Number(subsolar.lon).toFixed(2)}° / ${Number(subsolar.lat).toFixed(2)}°`);
  set('mi-map-colong', `${Number(state.lighting.colongitude || 0).toFixed(2)}°`);
  set('mi-map-dist', `${Number(moon.distance_km || 0).toFixed(0)} / ${Number(moon.topo_distance_km || 0).toFixed(0)} km`);
  set('mi-map-diam', `${Number(moon.angular_diameter_arcsec || 0).toFixed(1)}″`);
  set('mi-map-alt', `${Number(moon.elevation_deg || 0).toFixed(2)}°`);
  set('mi-map-az', `${Number(moon.azimuth_deg || 0).toFixed(2)}°`);
  set('mi-map-ra', `${Number(moon.ra_hours || 0).toFixed(3)} h`);
  set('mi-map-dec', `${Number(moon.dec_deg || 0).toFixed(2)}°`);
  set('mi-map-elong', `${Number(moon.elongation_deg || 0).toFixed(2)}°`);
  set('mi-map-sunalt', `${Number(moon.sun_elevation_deg || 0).toFixed(2)}°`);
  set('mi-map-vel', `${Number(moon.velocity_kms || 0).toFixed(3)} km/s`);
  set('mi-map-light', `${Number(moon.light_time_s || 0).toFixed(2)} s`);
  render();
}

const GRATICULE_SPACINGS = [0, 60, 45, 30, 15, 10, 5, 1];

function graticuleStep() {
  if (state.graticuleSpacing) return state.graticuleSpacing;
  if (onDisc()) return state.disc.k>=5 ? 10 : state.disc.k>=2 ? 15 : 30;
  return state.zoom >= 5 ? 10 : state.zoom >= 3 ? 30 : 60;
}

/** The parallels worth drawing at a given step, symmetric about the equator. */
function graticuleParallels(step) {
  const count = Math.ceil(90 / step) - 1;
  return Array.from({ length: count * 2 + 1 }, (_, index) => (index - count) * step);
}

/** Graticule labels: edge ticks on the flat maps, beside the lines on the globe. */
function drawGraticule() {
  if (!state.marks.graticule) return;
  const step = graticuleStep();
  const globe = onDisc();
  const font = '9px "PingFang SC", system-ui, sans-serif';
  // Neutral grey, not a class colour: the orange grid competed with the
  // landform captions and repeated the warm tones of basins and maria.
  const line = 'rgba(150, 156, 166, .26)';
  const ink = 'rgba(224, 229, 237, .70)';
  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const strokeLine = () => {
    // One pass: the old dark underlay plus light core read as two grids.
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  const label = (text, x, y) => {
    ctx.lineWidth = 2.0;
    ctx.strokeStyle = 'rgba(8, 11, 16, .86)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = ink;
    ctx.fillText(text, x, y);
  };
  for (let lon = -180; lon <= 180; lon += step) {
    if (globe && lon===180) continue;
    let started = false;
    ctx.beginPath();
    for (let lat = -90; lat <= 90; lat += 5) {
      const p = lonlatToScreen(lon, lat);
      if (p.visible === false) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    strokeLine();
    if (globe) {
      const p = lonlatToScreen(lon, 0);
      if (p.visible !== false && p.x > -20 && p.x < state.width + 20) {
        label(`${Math.abs(lon)}°${lon < 0 ? 'W' : lon > 0 ? 'E' : ''}`,
          p.x + 3, Math.max(4, p.y + 2));
      }
    } else {
      // Flat maps keep the longitude numbers on the lower frame edge.
      const p = lonlatToScreen(lon, -85);
      if (p.visible !== false && p.x > 12 && p.x < state.width - 12) {
        label(`${Math.abs(lon)}°${lon < 0 ? 'W' : lon > 0 ? 'E' : ''}`,
          p.x + 3, state.height - 14);
      }
    }
  }
  for (const lat of graticuleParallels(step)) {
    let started = false;
    ctx.beginPath();
    for (let lon = -180; lon <= 180; lon += 5) {
      const p = lonlatToScreen(lon, lat);
      if (p.visible === false) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    strokeLine();
    if (globe) {
      // On the sphere the parallel is a curve; put its number beside the
      // middle of the visible arc, not on the window frame.
      let at = null;
      let best = Infinity;
      for (let lon = -180; lon <= 180; lon += 4) {
        const p = lonlatToScreen(lon, lat);
        if (p.visible === false) continue;
        if (p.y < -20 || p.y > state.height + 20) continue;
        if (p.x < 24 || p.x > state.width - 24) continue;
        const distance = Math.abs(p.x - state.width / 2);
        if (distance < best) { best = distance; at = p; }
      }
      if (at) {
        label(`${Math.abs(lat)}°${lat < 0 ? 'S' : lat > 0 ? 'N' : ''}`,
          at.x + 3, at.y + 2);
      }
    } else {
      const p = lonlatToScreen(-178, lat);
      if (p.visible !== false && p.y > -20 && p.y < state.height + 20) {
        label(`${Math.abs(lat)}°${lat < 0 ? 'S' : lat > 0 ? 'N' : ''}`,
          5, p.y + 2);
      }
    }
  }
  ctx.restore();
}

/* ── features ───────────────────────────────────────────────────────────── */

function activeFeatureClasses() {
  const known = new Set((state.layers && state.layers.feature_classes) || []);
  return [...state.active].filter((key) => known.has(key));
}

/** Avoidance is switched off automatically once any class is over 300%. */
function labelAvoidanceEnabled() {
  if (!state.avoidOverlap) return false;
  return !Object.values(state.density || {}).some((value) => Number(value) > 3);
}

/** Is the density slider at its MAX notch: every catalogue feature, no size floor?
 *
 * 300% is already "every class on"; the MAX notch goes one step further and
 * also drops the server's per-zoom diameter floor and the caption's own
 * "big enough to be worth naming" gate.  It is a deliberate, expensive mode:
 * the whole visible catalogue is asked for and labelled.
 */
function densityIsMax() {
  return Object.values(state.density || {}).some((value) => Number(value) >= 3.5);
}

/** The set of features this density keeps, ranked rather than hashed.
 *
 *  A random gate at 80 % could hide a main crater while keeping its lettered
 *  satellite, which is exactly what the reader saw.  Each class is sorted by
 *  priority tier and then by diameter, and the first `density` share is kept:
 *  parents before satellites, large before small.  Tier 0 is an always-on
 *  overlay and never enters the gate.
 */
function densityGateSet(features = state.features) {
  const key = JSON.stringify(state.density || {});
  if (state.densityGate
      && state.densityGateKey === key
      && state.densityGateSource.length === features.length
      && features.every((feature, index) => state.densityGateSource[index] === feature)) {
    return state.densityGate;
  }
  const keep = new Set();
  const byClass = new Map();
  for (const feature of features) {
    let group = byClass.get(feature.class);
    if (!group) {
      group = [];
      byClass.set(feature.class, group);
    }
    group.push(feature);
  }
  for (const [className, rows] of byClass) {
    const density = Number(state.density[className] ?? 1);
    if (density >= 1) {
      for (const feature of rows) keep.add(feature);
      continue;
    }
    if (!(density > 0)) continue;
    const ranked = rows.slice().sort((left, right) => (
      labelTier(left) - labelTier(right)
      || (Number(right.diameter_km) || 0) - (Number(left.diameter_km) || 0)
      || String(left.name_en || '').localeCompare(String(right.name_en || ''))
    ));
    const count = Math.max(1, Math.round(density * ranked.length));
    for (let index = 0; index < count; index += 1) keep.add(ranked[index]);
  }
  state.densityGate = keep;
  state.densityGateSource = features;
  state.densityGateKey = key;
  return keep;
}

function densityPasses(feature, keep = null, prominent = false) {
  if (Number(state.density[feature.class] ?? 1) <= 0) return false;
  if (state.emphasis.has(feature.class)) return true;
  if (labelTier(feature) === 0) return true;
  if (feature.priority) return true;
  if (MAJOR_REGION_CLASSES.has(feature.class)) return true;
  return prominent || (keep || densityGateSet()).has(feature);
}

// Respect a manually selected density across zoom changes. The default
// budgets labels by visible area, so an overview stays legible on small screens.
function autoLabelDensity() {
  const slider = $('label-density');
  if (!slider || !state.autoDensity) return;
  const world = worldSize();
  const area = onDisc() ? Math.min(state.width*state.height,Math.PI*discRadius()**2)
    : Math.min(world.w*state.scale,state.width)*Math.min(2*ordinate(latLimit())*ppd(),state.height);
  // Calibrate 15% to 40 labels on a 560 CSS px disc. A catalogue
  // response must not change density just because it contains more rows.
  const percent = state.features.some(feature => feature.name_en)
    ? clamp(Math.round(15 * Math.min(state.width, state.height) / 560 * 9 / labelFontPx()), 6, 24)
    : clamp(Math.round(area / 65 / Math.max(1, state.features.length)), 1, 100);
  for (const layer of state.layers?.layers || []) {
    if (layer.type === 'features') state.density[layer.id] = percent / 100;
  }
  slider.value = String(percent / 100);
  $('density-value').textContent = percent + '%';
  paintRange(slider);
}

function scheduleFeatures() {
  if (state.featureTimer) clearTimeout(state.featureTimer);
  state.featureSeq++;
  state.featureTimer = setTimeout(refreshFeatures, 180);
}

async function refreshFeatures() {
  clearTimeout(state.featureTimer);
  state.featureTimer = null;
  const classes = activeFeatureClasses();
  if (!classes.length) {
    state.features = [];
    state.featureTotal = 0;
    updateFeatureCount();
    render();
    return true;
  }
  let west, east, north, south;
  if (onDisc()) {
    // On a fixed disc latitude follows y alone. At the limb all
    // longitudes up to 90 degrees may enter the viewport.
    const d=state.disc, r=discRadius();
    north=-Math.asin(clamp(d.y-state.height/(2*r),-1,1))/RAD;
    south=-Math.asin(clamp(d.y+state.height/(2*r),-1,1))/RAD;
    const cosMin=Math.max(1e-10,Math.cos(Math.max(Math.abs(north),Math.abs(south))*RAD));
    const x0=d.x-state.width/(2*r), x1=d.x+state.width/(2*r);
    west=wrapLon(discCenter()+Math.asin(clamp(x0<0 ? x0/cosMin : x0,-1,1))/RAD);
    east=wrapLon(discCenter()+Math.asin(clamp(x1>0 ? x1/cosMin : x1,-1,1))/RAD);
  } else {
    const half=state.width/(2*ppd());
    west=half>=179.999 ? -180 : wrapLon(state.centerLon-half);
    east=half>=179.999 ? 180 : wrapLon(state.centerLon+half);
    north=Math.min(latLimit(),latitudeAt(0));
    south=Math.max(-latLimit(),latitudeAt(state.height));
  }
  // An emphasized class asks for the whole family, so the request has to use
  // the wide limit and drop the per-zoom size floor even at low density.
  const max = densityIsMax() || state.emphasis.size > 0;
  const query = new URLSearchParams({
    west: String(west), east: String(east),
    south: String(south), north: String(north),
    classes: classes.join(','),
    // Text-follow needs the paths even when the outline itself is hidden,
    // so the query carries them whenever either switch is on.
    outlines: (state.outlines || state.textFollow) ? '1' : '0',
    // The tile zoom stays the flat map's; the catalogue's size floor follows
    // the *magnification* the reader is actually looking at.
    zoom: String(max ? 8 : Math.max(1, Math.floor(viewZoom()))),
    limit: String(max || onDisc() ? 12000 : 5000),
  });
  const seq = ++state.featureSeq;
  try {
    const response = await fetch('/api/map/features?' + query.toString());
    if (!response.ok) throw new Error(await response.text());
    const payload = await response.json();
    if (seq !== state.featureSeq) return;
    state.features = (payload.features || []).filter(feature => {
      const {lon, lat} = labelPosition(feature);
      return onDisc() ? onHemisphere(lon, lat) : Math.abs(lat) <= latLimit();
    });
    autoLabelDensity();
    state.featureTotal = Number(payload.total) || state.features.length;
    updateFeatureCount();
    render();
    return true;
  } catch (error) {
    if (seq !== state.featureSeq) return;
    setStatus('标注载入失败：' + String(error.message || error));
  }
}

// Keep the catalogue coordinates for details and copying.
function labelPosition(feature) {
  return feature.class === 'crater' && feature.label_center ? feature.label_center : feature;
}

function featurePixels(feature) {
  const {lon, lat} = labelPosition(feature);
  const screen = lonlatToScreen(lon, lat);
  const world = worldSize();
  const kmPerPixel = onDisc() ? 1737.4/discRadius() : (KM_PER_DEGREE * Math.cos(lat * Math.PI / 180))
    / ((world.w / 360) * state.scale);
  const diameter = Math.max(0, Number(feature.diameter_km) || 0);
  const diameterPx = kmPerPixel > 0 ? diameter / kmPerPixel : 0;
  const radius = Math.max(2.2, Math.min(48, diameterPx / 2));
  return {
    screen,
    radius,
    apparent: radius,
    kmPerPixel,
    diameter,
    diameterPx,
    marker: Math.max(1.7, Math.min(4, radius * 0.5)),
  };
}

function insideScreen(point, margin) {
  const pad = margin ?? 12;
  return point.x >= -pad && point.x <= state.width + pad
    && point.y >= -pad && point.y <= state.height + pad;
}

/** Does any part of a feature's outline cross the view?
 *
 * The marker is the catalogue centre, and at high magnification a long rille's
 * centre is often outside the frame while the rille itself runs right through
 * it.  Filtering on the centre alone is why some rilles vanished exactly when
 * the reader zoomed in to look at them.
 */
function outlineOnScreen(feature, margin) {
  return !!visibleOutlineAnchor(feature, margin);
}

/** The visible piece of a feature's outline nearest the middle of the view.
 *
 *  A long rille or mountain chain can run through the frame with its catalogue
 *  centre outside it.  Its caption then belongs on the visible piece, not at a
 *  centre that is off-picture.
 */
function visibleOutlineAnchor(feature, margin, screen) {
  const outline = feature && feature.outline;
  const segments = outline?.kind === 'circle' && feature.label_center
    ? featureRimSegments(feature, outline.radius_km * 2)?.segments
    : outline && projectOutlineSegments(outline, true);
  if (!segments) return null;
  const old = screen && labelParent?.get(feature.id);
  const target = old && edgeLabelCentre(screen, old);
  const middleX = target?.x ?? state.width / 2;
  const middleY = target?.y ?? state.height / 2;
  let sx = 0, sy = 0, count = 0;
  let best = null;
  let bestDistance = Infinity;
  for (const path of segments) {
    for (let index = 1; index < path.length; index += 1) {
      const point = nearestVisibleOutlinePoint(path[index - 1], path[index], margin, middleX, middleY);
      if (!point) continue;
      sx += point.x;
      sy += point.y;
      count++;
      const distance = (point.x - middleX) ** 2 + (point.y - middleY) ** 2;
      if (distance < bestDistance) {
        best = point;
        bestDistance = distance;
      }
    }
  }
  if (best && count) best.areaCentre = {x: sx / count, y: sy / count};
  return best;
}

// Clip to the viewport before taking the closest point. At high zoom, a
// visible segment can cross the viewport with both catalogue vertices outside.
function nearestVisibleOutlinePoint(a, b, pad = 12, x = state.width / 2, y = state.height / 2) {
  const dx = b.x - a.x, dy = b.y - a.y;
  let lo = 0, hi = 1;
  for (const [start, delta, limit] of [[a.x, dx, state.width], [a.y, dy, state.height]]) {
    if (delta === 0) {
      if (start < -pad || start > limit + pad) return null;
      continue;
    }
    const near = (-pad - start) / delta;
    const far = (limit + pad - start) / delta;
    lo = Math.max(lo, Math.min(near, far));
    hi = Math.min(hi, Math.max(near, far));
    if (lo > hi) return null;
  }
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq ? clamp(((x - a.x) * dx + (y - a.y) * dy) / lengthSq, lo, hi) : 0;
  return {x: a.x + t * dx, y: a.y + t * dy};
}

// macOS reports logical pixels even on a high-resolution Retina display.
// ?ui=auto lets a Mac preview the other platforms' sizing for this tab only.
const uiMode = new URLSearchParams(location.search).get('ui');
const isMac = /^Mac/i.test(navigator.userAgentData?.platform || navigator.platform) &&
  !(navigator.maxTouchPoints > 1);
const compactScreen = matchMedia('(max-width: 1920px), (max-height: 1080px)');
function useLargeControls() {
  return compactScreen.matches && (uiMode === 'auto' || (!isMac && uiMode !== 'standard'));
}
function updateControlSize() {
  document.documentElement.classList.toggle('large-ui', useLargeControls());
}
updateControlSize();
compactScreen.addEventListener('change', updateControlSize);

function labelFontPx() {
  const typed = Number(state.labelFont);
  return Number.isFinite(typed) && typed >= 6 ? Math.min(64, typed) : (useLargeControls() ? 13 : 11);
}

// The temporary group is independent of viewport fetches and saved layer settings.
function isRelated(feature) {
  return !!state.family?.members && feature.family_id === state.family.id;
}

function displayFeatures() {
  if (!state.family?.members) return state.features;
  if (!state.labels) return state.family.members;
  return state.family.members.concat(state.features.filter(f => !isRelated(f)));
}

function isSearchTarget(feature) {
  return feature === state.searchTarget ||
    (feature.id != null && feature.id === state.searchTarget?.id);
}

function emphasisRank(feature) {
  if (isSearchTarget(feature)) return 3;
  if (isRelated(feature)) return 2;
  return state.emphasis.has(feature.class) ? 1 : 0;
}

function featureHighlighted(feature) {
  return !!feature && (state.selected?.id === feature.id || emphasisRank(feature) > 0);
}

/** A class colour, or one text colour for every name. */
function labelColourFor(feature) {
  if (isRelated(feature)) return '#ffda85';
  if (!state.labelColour) return state.textColor || '#eef2ff';
  return LAYER_COLORS[feature.class] || '#c9d4e6';
}

/** The colour of the *name*: a main crater is white, its satellites are not.
 *
 *  The marker and the rim keep the class colour -- this is a typographic
 *  distinction, not a second category colour.
 */
function labelTextColourFor(feature) {
  const tagged = featureTags.textColour(feature);
  if (tagged) return tagged;
  if (state.labelColour && feature && feature.class === 'crater'
      && !satelliteLetter(feature)) {
    // Brighter and cooler than the satellite's class blue, without losing the
    // blue family altogether.
    return '#e6f4ff';
  }
  return labelColourFor(feature);
}

/** The line dash for 线条. */
function outlineDash() {
  if (state.outlineStyle === 'dash') return [6, 4];
  if (state.outlineStyle === 'dot') return [1.5, 3];
  return [];
}

/** Priority tier for one map caption; see the class constants above. */
function labelTier(feature) {
  // 隐藏高权重清单: a row in priority_features.csv lifts its feature to the
  // top ordinary tier without adding a visible category switch.
  if (feature && feature.priority) return 1;
  const key = feature.class;
  if (LABEL_TIER0.has(key)) return 0;
  if (LABEL_TIER1.has(key)) return 1;
  // 月海/月湖/月沼/月湾 are the map's largest named tracts and the first thing
  // a reader looks for; give them the top ordinary tier together, with maria
  // sorted ahead by their larger diameter.
  if (MAJOR_REGION_CLASSES.has(key)) return 1;
  if (LABEL_TIER2.has(key)) return 2;
  // 着陆点 are small and easy to lose under a crowd of crater names, but they
  // are also what a reader is most often looking for.  Give them the maria's
  // tier so they are placed early enough to take part in avoidance instead of
  // being dropped by it; their labels still collide-check like every other.
  if (key === 'statio') return 1;
  const diameter = Number(feature.diameter_km) || 0;
  if (key === 'crater') {
    // A satellite crater never outranks its parent: the parent is the place,
    // the letter is a detail on it.  Within the satellite tier the ordinary
    // diameter sort puts the larger ones first.
    if (satelliteLetter(feature)) return 4;
    return diameter >= LARGE_CRATER_KM ? 2 : 3;
  }
  return 5;
}

/** Caption size by priority tier: a nudge, except 月海 which is much larger. */
function labelFontFor(feature) {
  if (feature && feature.class === 'crater') {
    // The reader's 字号强调 is the parent-minus-satellite difference in points;
    // the pair stays centred on the base size.
    const emphasis = Math.max(0, Number(state.craterEmphasis) || 0);
    return Math.max(6, labelFontPx()
      + (satelliteLetter(feature) ? -0.5 * emphasis : 0.5 * emphasis));
  }
  const tier = labelTier(feature);
  const delta = tier === 0 ? 1.0
    : tier === 1 ? 3.5
      : tier === 2 ? 0.5
        : tier === 3 ? 0
          : -0.5;
  return Math.max(6, labelFontPx() + delta);
}

/** Put the label layer and the class switches back to their first-paint state.
 *
 * The page starts with 轮廓, 文字跟随轮廓 and 月海使用圆形轮廓 on, every
 * ordinary class on except the atlas lists, and automatic density.  Resetting to
 * anything else would be a different page from the one just opened.
 */
function resetLabelSettings() {
  clearFamily();
  const setValue = (id, value) => {
    const node = $(id);
    if (!node) return;
    if (node.type === 'checkbox') node.checked = !!value;
    else node.value = String(value);
  };
  state.labelFont = 0;
  state.labelColour = true;
  state.textColor = '#eef2ff';
  state.textStroke = '#030509';
  state.textStrokeWidth = 1.2;
  state.markerStroke = '#030509';
  state.markerStrokeWidth = 0.6;
  state.textBold = false;
  state.outlineColor = '#b4d6ff';
  state.outlineWidth = 1;
  state.outlineStyle = 'solid';
  state.avoidOverlap = true;
  state.outlines = true;
  state.craterOnlyOutlines = false;
  $('crater-only-outlines').checked = false;
  state.textFollow = true;
  state.roundOutlines = true;
  state.linearOutlines = true;
  state.mountainOutlines = true;
  state.satelliteFull = true;
  state.satellites = true;
  state.craterSuffix = false;
  state.craterEmphasis = 1.5;
  setValue('label-font', '');
  setValue('label-colour', true);
  setValue('text-color', '#eef2ff');
  setValue('text-stroke', '#030509');
  setValue('text-stroke-width', '1.2');
  setValue('marker-stroke', '#030509');
  setValue('marker-stroke-width', '0.6');
  setValue('text-bold', false);
  setValue('outline-color', '#b4d6ff');
  setValue('outline-width', '1');
  setValue('outline-style', 'solid');
  setValue('label-overlap', false);
  setValue('outline-toggle', true);
  setValue('text-follow-toggle', true);
  setValue('round-outline-toggle', true);
  setValue('linear-outline-toggle', true);
  setValue('mountain-outline-toggle', true);
  setValue('label-satellites', true);
  setValue('label-crater-suffix', true);
  setValue('label-crater-emphasis', '1.5');
  if ($('label-satellite')) {
    $('label-satellite').setAttribute('aria-pressed', 'true');
    $('label-satellite').textContent = 'A';
  }
  const density = $('label-density');
  if (density) {
    state.autoDensity = true;
    density.value = '0.15';
    paintRange(density);
  }
  if ($('density-value')) $('density-value').textContent = '15%';
  for (const layer of (state.layers && state.layers.layers) || []) {
    if (layer.type !== 'features') continue;
    state.density[layer.id] = 0.15;
  }
  state.emphasis.clear();
  for (const input of document.querySelectorAll('#label-classes input')) {
    const key = input.dataset.layer;
    const layer = ((state.layers && state.layers.layers) || [])
      .find((row) => row.id === key);
    if (!layer) continue;
    input.checked = Boolean(layer.default);
    if (layer.default) state.active.add(key);
    else state.active.delete(key);
    const chip = input.closest('.cls-chip');
    if (chip) paintClassChip(chip, key);
  }
  updateLayerHint();
  refreshFeatures();
  render();
}

//: The caption boxes of the last full layout pass.  Selecting a feature is a
//: style change, not a new map: reusing these boxes keeps every name where the
//: reader last saw it instead of letting a bold glyph re-run the avoidance.
let labelPlacements = null;
let selectionOnlyLayout = false;

// A single viewport-sized bitmap avoids repeated label placement on tile
// arrivals and short pans. A settled frame always rebuilds hit targets.
const labelBitmap = document.createElement('canvas');
let labelView = null;
function blitLabels(dx,dy) {
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(labelBitmap,Math.round(dx*state.dpr),Math.round(dy*state.dpr));
  ctx.restore();
}
function paintFeatureLayer(reuse) {
  const prev = labelView;
  if (reuse && prev && prev.mode===state.projection && prev.k===state.disc.k && prev.zoom === state.zoom && prev.scale === state.scale
      && state.features === prev.features && labelBitmap.width === canvas.width
      && labelBitmap.height === canvas.height && !selectionOnlyLayout) {
    const dx = onDisc() ? (prev.x-state.disc.x)*discRadius() : wrapLon(prev.lon-state.centerLon)*ppd();
    const dy = onDisc() ? (prev.y-state.disc.y)*discRadius() : (ordinate(state.centerLat)-ordinate(prev.lat))*ppd();
    if ((Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) || (state.drag &&
        Math.abs(dx) < state.width / 4 && Math.abs(dy) < state.height / 4)) {
      blitLabels(dx,dy);
      return;
    }
  }
  if (labelBitmap.width !== canvas.width) labelBitmap.width = canvas.width;
  if (labelBitmap.height !== canvas.height) labelBitmap.height = canvas.height;
  const main = ctx;
  try {
    ctx = labelBitmap.getContext('2d');
    ctx.resetTransform();
    ctx.clearRect(0, 0, labelBitmap.width, labelBitmap.height);
    ctx.setTransform(state.dpr,0,0,state.dpr,0,0);
    drawFeatures();
    labelView = {mode:state.projection,...state.disc,zoom:state.zoom, scale:state.scale, lon:state.centerLon,
                 lat:state.centerLat, features:state.features};
  } finally {
    ctx = main;
  }
  blitLabels(0,0);
}

function visibleFeatureItem(feature, related = isRelated(feature)) {
  // Even a tier-zero search result reserves its box before other captions.
  const tier = isSearchTarget(feature) ? 1 : labelTier(feature);
  const pixels = featurePixels(feature);
  if (!pixels.screen.visible) return null;
  const centreVisible = pixels.screen.visible !== false && insideScreen(pixels.screen, 0);
  const anchor = centreVisible ? null : visibleOutlineAnchor(feature, 30, pixels.screen);
  if (!centreVisible && !anchor) return null;
  return {
    feature, ...pixels, tier, anchor,
    partial: !centreVisible && !!anchor,
    rank: emphasisRank(feature), related,
  };
}

// Use the same landmark bands on both hemispheres. Rank once, then take a
// prefix. No slider-dependent threshold can reorder the names already drawn.
const LANDMARK_BANDS = [
  new Set('风暴洋 雨海 澄海 静海 危海 丰富海 云海 湿海 冷海 酒海 哥白尼 第谷 克拉维斯 柏拉图 莫斯科海 智海 赫茨普龙 科罗廖夫 阿波罗 齐奥尔科夫斯基 薛定谔 冯·卡门 门捷列夫 伽罗瓦 加加林 庞加莱 普朗克 范德格喇夫'.split(' ')),
  new Set('汽海 岛海 虹湾 开普勒 阿利斯塔克 阿基米德 伽桑狄 托勒密 西奥菲勒斯 格里马尔迪 朗伦努斯 波西多尼乌斯 佩塔维厄斯 厄拉多塞 亚平宁山脉 阿尔卑斯月谷 南海 东海 莱布尼兹 费密 伯克霍夫 洛伦兹 朗道 史瓦西 巴斯德 奥本海默 达朗贝尔 塞曼 亥维赛 孤湖 普朗克月谷 薛定谔月谷'.split(' ')),
  new Set('知海 高加索山脉 阿尔卑斯山脉 阿尔泰峭壁 死湖 梦湖 中央湾 亚里士多德 席卡尔德 普罗克洛斯 赖纳伽马 让森 喜帕恰斯 毕达哥拉斯 巴伊 席勒 弗拉卡斯托罗 毛罗利科斯 洪堡 斯内利厄斯月谷 虹湾 康普顿 切比雪夫 罗兰 马赫 基勒 坎贝尔 米耳恩 哈尔克赫比 曼德尔施塔姆 约里奥 法布里 安东尼亚迪 罗什 科迪勒拉山脉 鲁克山脉'.split(' '))
];
const RELIEF_LANDMARKS = new Set('亚平宁山脉 虹湾 阿尔卑斯月谷 高加索山脉 阿尔卑斯山脉 阿尔泰峭壁 侏罗山脉 斯内利厄斯月谷 喀尔巴阡山脉 雷伊塔月谷 普朗克月谷 薛定谔月谷 科迪勒拉山脉 鲁克山脉 孤湖'.split(' '));
const LANDMARK_BONUS = {"开普勒": 11, "阿利斯塔克": 8, "亚平宁山脉": 8, "柏拉图": 8, "西奥菲勒斯": 5, "虹湾": 4, "托勒密": 5, "格里马尔迪": 4, "阿基米德": 6, "齐奥尔科夫斯基": 9, "冯·卡门": 6};

function landmarkScore(item, radius) {
  const f = item.feature;
  const name = f.name_zh || '';
  const size = Number(f.diameter_km) || 0;
  if (!/[一-鿿]/.test(name) || satelliteLetter(f)) return null;
  const band = LANDMARK_BANDS.findIndex(names => names.has(name));
  if (size < (band >= 0 ? 26 : f.class === 'crater' ? 75 : 120)) return null;
  if (band < 0 && ['rima', 'dorsum', 'catena', 'promontorium'].includes(f.class)) return null;
  const r = Math.hypot(item.screen.x - state.width / 2, item.screen.y - state.height / 2) / radius;
  const cosine = Math.sqrt(Math.max(0, 1 - r * r));
  return (band < 0 ? 0 : 3 - band) * 40 + 2 * Math.log2(1 + size)
    + (f.priority ? 6 : 0) + (LANDMARK_BONUS[name] || 0)
    + (RELIEF_LANDMARKS.has(name) ? 60 : 0) + 12 * cosine - (cosine < .17 ? 50 : 0);
}

function labelViewScale() {
  if (onDisc()) {
    return {zoom: state.disc.k, radius: discRadius(), discs: 1,
      position: [state.disc.x, state.disc.y, state.disc.k]};
  }
  const fit = .94 * Math.min(state.width / 360, state.height / (2 * ordinate(latLimit())));
  return {zoom: ppd() / fit, radius: Infinity, discs: 2,
    position: [state.centerLon, state.centerLat, ppd()]};
}

function rankedLandmarks(visible, view) {
  const pinned = [], main = [], detail = [];
  for (const item of visible) {
    if (item.tier === 0 || item.rank > 0) {
      pinned.push(item);
      continue;
    }
    const score = landmarkScore(item, view.radius);
    if (score === null) {
      detail.push(item);
    } else {
      item.landmark = true;
      item.landmarkScore = score;
      main.push(item);
    }
  }
  const order = (a, b) => a.tier - b.tier || b.diameterPx - a.diameterPx
    || String(a.feature.id).localeCompare(String(b.feature.id));
  main.sort((a, b) => b.landmarkScore - a.landmarkScore || order(a, b));
  pinned.sort((a, b) => b.rank - a.rank || order(a, b));
  const density = Number($('label-density').value);
  const count = Math.max(1, Math.round(40 * density / .15 * view.discs));
  const n = density >= 1 ? visible.length : count;
  if (main.length >= n) return pinned.concat(main.slice(0, n));
  // At fit, an ordinary density never fills spare slots with tiny craters.
  // Extra detail follows magnification, an explicit high density or a
  // specifically requested class with no overview landmarks.
  const local = [], translated = [], other = [];
  for (const item of detail) {
    if (!main.length || view.zoom >= 3 ||
        (view.zoom > 1.05 && item.feature.name_zh && item.diameterPx >= 9)) local.push(item);
    else if (item.feature.name_zh) translated.push(item);
    else other.push(item);
  }
  const extra = local.sort(order);
  if (density > .25) extra.push(...translated.sort(order));
  if (density >= 1) extra.push(...other.sort(order));
  return pinned.concat(main, extra.slice(0, n - main.length));
}

// A view remembers the layout it inherited, independent of density and of
// subsequent tile repaints. Only small numeric snapshots survive a redraw.
const labelViews = new Map();
let lastLabelView = null;
let labelParent = null;
let labelRatio = 1;
let drawnFeatures = null;

function beginLabelView(view) {
  const style = JSON.stringify([state.projection, state.width, state.height,
    state.language, state.labelFont, state.craterEmphasis, state.textBold,
    state.textFollow, state.outlines, state.outlineStyle, state.roundOutlines,
    state.satellites, state.labelShift, activeFeatureClasses()]);
  const key = JSON.stringify([style, ...view.position.map(v => Number(v).toFixed(6))]);
  let incoming = labelViews.get(key);
  if (!incoming) {
    const prior = lastLabelView?.style === style ? lastLabelView : null;
    const ratio = prior ? view.zoom / prior.zoom : 1;
    const inherit = prior && Math.abs(view.zoom - 1) > 1e-5 && Math.abs(ratio - 1) > 1e-6
      && ratio >= .45 && ratio <= 2.2;
    incoming = {parent: inherit ? prior.layout : null, ratio: inherit ? ratio : 1};
    labelViews.set(key, incoming);
    if (labelViews.size > 32) labelViews.delete(labelViews.keys().next().value);
  }
  labelParent = incoming.parent;
  labelRatio = incoming.ratio;
  return {key, style, density: $('label-density').value, zoom: view.zoom, layout: new Map()};
}

function rememberPlacement(view, item, placement) {
  const pos = item.anchor || item.screen;
  const box = placement?.box;
  view.layout.set(item.feature.id, box ? {
    box, kind: placement.kind, partial: item.partial,
    sx: item.screen.x, sy: item.screen.y,
    dx: (box.left + box.right) / 2 - pos.x, dy: (box.top + box.bottom) / 2 - pos.y,
  } : null);
}

// Carry the last screen offset even when the catalogue centre is outside.
// Clamp each axis separately so meeting a side need not move the name
// along that side. A clipped arc can change its anchor at every zoom.
function edgeLabelCentre(point, prior, rx, ry) {
  const {left, right, top, bottom} = prior.box;
  const hw = (rx ?? (right - left) / 2) + 2, hh = (ry ?? (bottom - top) / 2) + 2;
  return {
    x: clamp((left + right) / 2 + point.x - prior.sx, hw, state.width - hw),
    y: clamp((top + bottom) / 2 + point.y - prior.sy, hh, state.height - hh),
  };
}

// Inside the viewport the reference is the actual last caption centre
// relative to its feature. A viewport-centred projection fails on a zoom
// around the pointer and magnifies the offset of a long, oblique label.
function inheritedLabelCentre(item, prior) {
  const point = item.screen;
  if (!prior || item.partial || prior.partial || !insideScreen(point, -6)) return null;
  const {left, top, right, bottom} = prior.box;
  if (Math.min(left, top, state.width - right, state.height - bottom) <= 6) return null;
  const x = point.x + prior.dx, y = point.y + prior.dy;
  return insideScreen({x, y}, -6) ? {x, y} : null;
}

function labelBoxHits(occupied, box, inset = 0) {
  return occupied.some(area => (area.cells || [area]).some(other =>
    box.right >= other.left + inset && box.left <= other.right - inset &&
    box.bottom >= other.top + inset && box.top <= other.bottom - inset));
}

function glyphBoxes(spots, radius) {
  return spots.map(p => ({
    left: p.x - radius, right: p.x + radius, top: p.y - radius, bottom: p.y + radius,
  }));
}

// Follow the previous offset relative to a feature. A partial outline no
// longer has a reliable centre, so follow its previous screen position.
function stableMapLayout(item, occupied, force) {
  const {feature} = item;
  const prev = labelParent?.get(feature.id);
  if (labelRatio < 1 && labelParent.has(feature.id) && !prev && !force) return null;
  const widthPx = state.width, heightPx = state.height;
  const region = REGION_LABEL_CLASSES.has(feature.class);
  const inherited = inheritedLabelCentre(item, prev);
  const edge = prev && !inherited && edgeLabelCentre(item.screen, prev);
  if (item.partial && region && item.anchor.areaCentre) {
    const p = item.screen, area = item.anchor.areaCentre;
    const x = clamp(p.x, 0, widthPx), y = clamp(p.y, 0, heightPx);
    const t = clamp(Math.hypot(p.x - x, p.y - y) / Math.max(50, item.diameterPx * .46), 0, 1);
    item.anchor = {x: x + (area.x - x) * t, y: y + (area.y - y) * t};
    if (edge) {
      // Large maria have disconnected stretches of coastline. Track the
      // visible area, without changing shores when one segment leaves.
      const old = prev.box;
      const radius = Math.min(item.diameterPx * .16, Math.min(widthPx, heightPx) * .24);
      // Start to follow the remaining area before it reaches the end
      // of that range, so a broken outline cannot snap between arcs.
      const follow = (target, origin, coast) => {
        const gap = coast - target;
        if (Math.abs(gap) < 12) return target;
        const weight = Math.min(.8, Math.abs(gap) / Math.max(40, radius));
        const step = clamp(coast - origin, -16, 16);
        return clamp(target + (origin + step - target) * weight, coast - radius, coast + radius);
      };
      edge.x = follow(edge.x, (old.left + old.right) / 2, item.anchor.x);
      edge.y = follow(edge.y, (old.top + old.bottom) / 2, item.anchor.y);
    }
  }
  const anchor = item.anchor || item.screen;
  const standard = layoutFeatureLabel(item, occupied, force);
  // The fitted view keeps its original placement whenever one was found.
  if (!labelParent && standard) return standard;
  // Details still obey the ordinary visibility threshold and edge policy.
  if (!item.landmark && (!standard || !prev)) return standard;
  const text = featureName(feature);
  const key = textTrackKey(feature);
  if (!text || force || state.labelShift[key]) return standard;
  const fontPx = labelFontFor(feature);
  const projected = inherited || edge;

  // A sloping name occupies the glyphs along its path, not the empty
  // corners of its bounding box. Reject jumps to a distant arc.
  if (standard?.kind === 'along') {
    const box = standard.box;
    // A fitted run may already touch the two-pixel padding of a box.
    // Test the actual glyphs before changing that run to horizontal.
    const follow = prev?.kind === 'along';
    const radius = fontPx * (follow ? .5 : .58);
    const cells = glyphBoxes(standard.spots, radius);
    const distance = projected ? Math.hypot((box.left + box.right) / 2 - projected.x,
      (box.top + box.bottom) / 2 - projected.y) : 0;
    const limit = inherited ? 7 : (follow ? 14 : 7);
    if (distance < limit && !cells.some(cell => labelBoxHits(occupied, cell, follow ? 1.5 : 0))) {
      const pad = fontPx * .42;
      return {...standard, box: {...box, left: box.left - pad, right: box.right + pad, cells}};
    }
  }
  ctx.save();
  ctx.font = (state.textBold ? '600 ' : '') + fontPx + 'px "PingFang SC", system-ui, sans-serif';
  const width = ctx.measureText(text).width, height = fontPx * 1.35;
  ctx.restore();
  const hw = width / 2 + 2, hh = height / 2;
  if (hw * 2 + 4 > widthPx || hh * 2 + 4 > heightPx) return standard;
  const discardTrack = standard?.kind === 'along';
  const ring = state.outlines && (feature.outline || feature.class === 'basin') && state.outlineStyle !== 'none';
  // A horizontal fallback on a traced ridge can sit on the ridge just
  // like the letters it replaces. No need to jump across its midpoint.
  const onTrace = prev && (prev.kind === 'along' || textFollowFeature(feature));
  const central = region || (feature.class === 'crater' && ring) || onTrace;
  const step = Math.max(3, item.marker || 4);
  let dest = {x: anchor.x + (central ? 0 : hw + step + 4), y: anchor.y};
  if (prev) {
    dest = projected;
    if (edge && prev.kind === 'along' && !region) {
      // Recompute the clamp with the horizontal extents of this run.
      // The former sloping box can be much taller and narrower.
      dest = edgeLabelCentre(item.screen, prev, hw, hh);
    }
  } else if (standard) {
    const b = standard.box;
    dest = {x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2};
  }

  let best = null;
  function attempt(u, v, reach = item.partial ? 45 : 32) {
    const x = clamp(u, hw + 2, widthPx - hw - 2), y = clamp(v, hh + 2, heightPx - hh - 2);
    const box = {left: x - hw, right: x + hw, top: y - hh, bottom: y + hh};
    const nx = clamp(anchor.x, box.left, box.right), ny = clamp(anchor.y, box.top, box.bottom);
    const d = Math.hypot(nx - anchor.x, ny - anchor.y);
    if (!central && !item.partial && d < Math.max(2, step - 1)) return;
    if (d > reach && !(item.partial && region && edge && Math.hypot(x - dest.x, y - dest.y) <= 18)
        && !(onTrace && d <= 58 && Math.hypot(x - dest.x, y - dest.y) < 7)) return;
    const score = Math.hypot(x - dest.x, y - dest.y) + Math.max(0, d - 10) * (prev ? .12 : .7)
      + (projected ? Math.hypot(x - projected.x, y - projected.y) * .35 : 0);
    // Reverse wheel events can differ by a few ulps. For symmetric
    // choices retain the first side instead of flipping above/below.
    if ((best && best.score <= score + 1e-6) || labelBoxHits(occupied, box)) return;
    const leader = !(region && item.partial && edge) && d > (ring ? Math.min(item.radius + 2, 15) : 13)
      ? {startX: anchor.x, startY: anchor.y, nearX: nx, nearY: ny} : null;
    best = {score, kind: 'box', feature, text, fontPx, width, height, box, x, y, align: 'center', leader};
  }

  // Slide along the edge before changing sides of a marker.
  attempt(dest.x, dest.y);
  if (best && (prev || best.score < 2)) {
    if (discardTrack) delete state.textTracks[key];
    return best;
  }
  const tx = clamp(dest.x, hw + 2, widthPx - hw - 2);
  const ty = clamp(dest.y, hh + 2, heightPx - hh - 2);
  // For point markers near a side, a short step above or below the
  // marker is often enough. Avoid swapping the entire name left/right.
  if (prev && !central && !item.partial) {
    for (const sign of [-1, 1]) {
      attempt(tx, anchor.y + sign * (hh + step));
      attempt(anchor.x + sign * (hw + step), ty);
    }
  }
  for (const dist of [1.6, 3.2, 5, 7, 10, 14, 19, 24, 32]) {
    for (let j = 0; j < 12; j++) {
      const angle = j * Math.PI / 6;
      attempt(tx + dist * Math.cos(angle), ty + dist * Math.sin(angle));
    }
    if (best && best.score < dist) break;
  }
  for (const off of [0, -1, 1, -2, 2]) {
    attempt(anchor.x + hw + step + 4, anchor.y + off * height);
    attempt(anchor.x - hw - step - 4, anchor.y + off * height);
    attempt(anchor.x + off * height, anchor.y + hh + step + 3);
    attempt(anchor.x + off * height, anchor.y - hh - step - 3);
  }
  if (!best && item.landmark) {
    for (let i = -hw - 48; i <= hw + 48; i += 1.5) {
      for (let j = -48; j <= 48; j += 1.5) attempt(anchor.x + i, anchor.y + j, 48);
    }
  }
  if (discardTrack && (best || item.landmark)) delete state.textTracks[key];
  return best || (!item.landmark ? standard : null);
}

// Interpolate the remaining edge correction only. Layout, density changes
// and return trips always use the settled boxes, never a frame in transit.
function slideEdgeCaptions(view, placements) {
  const previous = lastLabelView;
  if (!previous || previous.style !== view.style || previous.density !== view.density
      || typeof requestAnimationFrame !== 'function') return;
  const now = performance.now();
  if (previous.key === view.key) {
    view.slide = previous.slide;
  } else if (Math.abs(view.zoom - previous.zoom) > 1e-5
      && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    view.slide = {from: previous.layout, start: now};
  }
  if (!view.slide) return;
  const t = (now - view.slide.start) / 160;
  if (t >= 1) {
    view.slide = null;
    return;
  }
  const weight = 1 - t * t * (3 - 2 * t);
  const near = b => Math.min(b.left, b.top, state.width - b.right, state.height - b.bottom) <= 6;
  let moving = false;
  for (const [i, placement] of placements.entries()) {
    const {feature, box, leader} = placement;
    const old = view.slide.from.get(feature.id), end = view.layout.get(feature.id);
    if (placement.kind !== 'box' || !old || !end || !(near(old.box) || near(box))
        || featureHighlighted(feature) || state.labelShift[textTrackKey(feature)]) continue;
    const hw = (box.right - box.left) / 2, hh = (box.bottom - box.top) / 2;
    const origin = edgeLabelCentre({x: end.sx, y: end.sy}, old, hw, hh);
    const x = box.left + hw, y = box.top + hh;
    if (Math.hypot(origin.x - x, origin.y - y) < 7) continue;
    // Already on the boundary? Ease along it from the visible position.
    if (near(old.box) && near(box)) {
      origin.x = clamp((old.box.left + old.box.right) / 2, hw + 2, state.width - hw - 2);
      origin.y = clamp((old.box.top + old.box.bottom) / 2, hh + 2, state.height - hh - 2);
    }
    const dx = (origin.x - x) * weight, dy = (origin.y - y) * weight;
    const rect = {left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy};
    if (state.labelHits.some((other, j) => j !== i && rect.left < other.right && rect.right > other.left
        && rect.top < other.bottom && rect.bottom > other.top)) continue;
    const line = leader && {...leader, nearX: clamp(leader.startX, rect.left, rect.right),
      nearY: clamp(leader.startY, rect.top, rect.bottom)};
    placements[i] = {...placement, x: placement.x + dx, y: placement.y + dy, box: rect, leader: line};
    Object.assign(state.labelHits[i], rect);
    moving = true;
  }
  if (moving) renderSoon();
}

function drawFeatures() {
  featureTags.drawWithTags();
}

function drawCatalogueFeatures() {
  state.labelHits = [];
  const reuse = selectionOnlyLayout && Array.isArray(labelPlacements);
  selectionOnlyLayout = false;
  const classes = new Set(activeFeatureClasses());
  drawnFeatures = null;
  const ordinaryVisible = state.labels && classes.size;
  if (!ordinaryVisible && !state.family?.members && !state.searchTarget) return;
  const overview = ordinaryVisible && !state.family?.members && !state.searchTarget
    && !state.emphasis.size && !densityIsMax() && labelAvoidanceEnabled()
    && state.features.some(f => f.name_en && f.name_zh) && $('label-density');
  const view = overview ? labelViewScale() : null;
  const snapshot = view ? beginLabelView(view) : null;
  if (!snapshot) labelParent = lastLabelView = null;
  const visible = [];
  const candidates = ordinaryVisible || state.family?.members ? displayFeatures() : [];
  for (const feature of candidates) {
    const related = isRelated(feature);
    if (!related && (!classes.has(feature.class)
        || (!state.satellites && satelliteLetter(feature))
        || Number(state.density[feature.class] ?? 1) <= 0)) continue;
    const item = visibleFeatureItem(feature, related);
    if (item) visible.push(item);
  }
  const keep = view ? null : densityGateSet(visible.map(item => item.feature));
  // Broad formations can share the view, such as two rings of the same basin.
  // Keep their names when each takes up a substantial part of the viewport.
  const majorDiameter = Math.min(state.width, state.height) / 3;
  const items = view ? rankedLandmarks(visible, view) : visible.filter(item => item.related || densityPasses(item.feature, keep,
    Boolean(item.feature.outline) && item.diameterPx >= majorDiameter));
  // A search result can be absent from the viewport response at low zoom.
  // Prefer its geometry when available, without changing the ordinary density quota.
  if (state.searchTarget && !items.some(item => isSearchTarget(item.feature))) {
    const target = visibleFeatureItem(state.features.find(isSearchTarget) || state.searchTarget);
    if (target) items.push(target);
  }
  // Emphasized classes are painted last so their markers sit above every
  // ordinary class; within each group the old tier/size order is unchanged.
  if (view) drawnFeatures = new Set(items.map(item => item.feature));
  const markerItems = [...items].sort((left, right) =>
    left.rank - right.rank
    || left.tier - right.tier
    || right.feature.diameter_km - left.feature.diameter_km);
  for (const item of markerItems) drawFeatureMarker(item);
  // A selection change repaints the same layout: the boxes that were reserved
  // last frame are still what the reader sees, so no name jumps.  Every other
  // reason to redraw falls through and lays the captions out afresh.
  if (reuse) {
    for (const placement of labelPlacements) {
      paintFeatureLabel(placement);
      const box = placement.box;
      if (!box) continue;
      state.labelHits.push({
        feature: placement.feature,
        left: box.left, top: box.top, right: box.right, bottom: box.bottom,
      });
    }
    return;
  }
  state.textTracks = {};
  const painted = [];
  const occupied = [];
  // Higher tiers reserve their captions first.  Within a tier, larger features
  // go first and avoid only the captions already placed in that or a higher
  // tier, so one weight class does not erase the rest of its own class.
  // Labels of emphasized classes are placed first: they reserve their space
  // before the ordinary captions, and the ordinary ones then avoid them.
  const labelItems = view ? items : [...items].sort((left, right) =>
    right.rank - left.rank
    || left.tier - right.tier
    || right.feature.diameter_km - left.feature.diameter_km);
  for (const item of labelItems) {
    if (item.tier === 0) continue;
    // The selected feature's name is part of the selection, so it is placed
    // even when the avoidance pass would have skipped it.
    const chosen = item.feature.id === state.selected?.id;
    const placement = item.landmark || labelParent?.get(item.feature.id)
      ? stableMapLayout(item, occupied, chosen)
      : layoutFeatureLabel(item, occupied, chosen);
    if (snapshot && (item.landmark || placement)) rememberPlacement(snapshot, item, placement);
    if (!placement) continue;
    painted.push(placement);
    const box = placement.box;
    state.labelHits.push({
      feature: item.feature,
      left: box.left, top: box.top, right: box.right, bottom: box.bottom,
    });
    // Tier 0 does not reserve space; normal labels do.
    if (labelAvoidanceEnabled()) occupied.push(box);
  }
  // Tier 0 overlays after everything else, with no collision test at all.
  for (const item of labelItems) {
    if (item.tier !== 0) continue;
    const placement = layoutFeatureLabel(item, [], true);
    if (!placement) continue;
    painted.push(placement);
    const box = placement.box;
    state.labelHits.push({
      feature: item.feature,
      left: box.left, top: box.top, right: box.right, bottom: box.bottom,
    });
  }
  // Paint the ordinary captions first and the emphasized class last, so an
  // emphasized name is literally on top as well as first in the layout.
  if (snapshot) slideEdgeCaptions(snapshot, painted);
  painted.sort((left, right) => emphasisRank(left.feature) - emphasisRank(right.feature));
  if (snapshot) lastLabelView = snapshot;
  labelPlacements = painted;
  for (const placement of painted) paintFeatureLabel(placement);
}

/** The true-diameter circle on the sphere, projected for this map view. */
function featureRimSegments(feature, diameterKm = feature.diameter_km) {
  const diameter = Number(diameterKm) || 0;
  if (!(diameter > 0)) return null;
  const angular = (0.5 * diameter) / 1737.4;
  const position = labelPosition(feature);
  const centre = unitVector(position.lon, position.lat);
  const helper = Math.abs(centre[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1raw = [
    centre[1] * helper[2] - centre[2] * helper[1],
    centre[2] * helper[0] - centre[0] * helper[2],
    centre[0] * helper[1] - centre[1] * helper[0],
  ];
  const e1norm = Math.hypot(e1raw[0], e1raw[1], e1raw[2]) || 1;
  const e1 = e1raw.map((value) => value / e1norm);
  const e2 = [
    centre[1] * e1[2] - centre[2] * e1[1],
    centre[2] * e1[0] - centre[0] * e1[2],
    centre[0] * e1[1] - centre[1] * e1[0],
  ];
  const cosR = Math.cos(angular);
  const sinR = Math.sin(angular);
  const globe = onDisc();
  // Pick the longitude copy nearest the middle of the view.  For a flat map
  // the rim is then built in unwrapped longitude, so it stays one continuous
  // ring; the half outside the canvas is simply clipped, never mirrored to the
  // other edge as a second half-ring.
  let lon0 = position.lon;
  if (!globe) {
    // Match the copy the marker and caption use: lonlatToScreen wraps +180
    // to −180, while the raw projection does not.  Pick the raw longitude
    // whose centre lands on that same side of the picture.
    const centreScreen = lonlatToScreen(position.lon, position.lat);
    let best = Infinity;
    for (const candidate of [position.lon - 360, position.lon, position.lon + 360]) {
      const point = lonlatToScreenRaw(candidate, position.lat);
      const distance = Math.abs(point.x - centreScreen.x);
      if (distance < best) {
        best = distance;
        lon0 = candidate;
      }
    }
  }
  const segments = [];
  let current = [];
  const finish = () => { if (current.length >= 2) segments.push(current); current = []; };
  let clipped=false;
  for (let index = 0; index <= 72; index += 1) {
    const theta = 2 * Math.PI * (index % 72) / 72;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const v = [
      cosR * centre[0] + sinR * (c * e1[0] + s * e2[0]),
      cosR * centre[1] + sinR * (c * e1[1] + s * e2[1]),
      cosR * centre[2] + sinR * (c * e1[2] + s * e2[2]),
    ];
    let lon = Math.atan2(v[1], v[0]) * 180 / Math.PI;
    const lat = Math.asin(Math.max(-1, Math.min(1, v[2]))) * 180 / Math.PI;
    if (!globe) {
      while (lon - lon0 > 180) lon -= 360;
      while (lon - lon0 < -180) lon += 360;
    }
    const p = globe ? lonlatToScreen(lon, lat) : lonlatToScreenRaw(lon, lat);
    if (p.visible === false) { finish(); clipped=true; continue; }
    current.push(p);
  }
  finish();
  return segments.length ? { segments, closed: !clipped && segments.length === 1 } : null;
}

/** Project a catalogue outline or caption path into screen-space segments.
 *
 *  For drawing, use the source line parts or the closed IAU ring. Caption
 *  placement can use a continuous path such as a mountain's interior centreline.
 */
function projectOutlineSegments(outline, forDrawing = false) {
  if (forDrawing && outline.paths && outline.paths.length) {
    const segments = outline.paths.flatMap((path) => projectPathSegments(path, false));
    return segments.length ? segments : null;
  }
  const hasRing = !!(outline.ring && outline.ring.length >= 2);
  const hasPath = !!(outline.path && outline.path.length >= 2);
  const points = forDrawing && hasRing ? outline.ring : (outline.path || outline.ring);
  const closed = hasRing && (forDrawing || !hasPath);
  const segments = projectPathSegments(points, closed);
  return segments.length ? segments : null;
}

function projectPathSegments(points, closed) {
  if (!points || points.length < 2) return [];
  const globe = onDisc();
  const segments = [];
  let current = [];
  let clipped=false;
  let reference = globe ? points[0][0] : state.centerLon;
  const flush = () => {
    if (current.length >= 2) segments.push(current);
    current = [];
  };
  for (const [lon, lat] of points) {
    let unwrapped = lon;
    while (unwrapped - reference > 180) unwrapped -= 360;
    while (unwrapped - reference < -180) unwrapped += 360;
    reference = unwrapped;
    const point = globe
      ? lonlatToScreen(unwrapped, lat)
      : lonlatToScreenRaw(unwrapped, lat);
    if (point.visible === false) {
      clipped=true;
      flush();
      continue;
    }
    current.push(point);
  }
  flush();
  if (!clipped && closed && segments.length === 1 && segments[0].length > 2) {
    const first = segments[0][0];
    const last = segments[0][segments[0].length - 1];
    // GeoJSON rings already repeat their first point; only close an open one.
    if (Math.hypot(first.x - last.x, first.y - last.y) > 0.01) {
      segments[0].push(first);
    }
  }
  return segments;
}

/** Paint the feature's outline; true when something was actually stroked. */
function drawFeatureOutline(item, tagColour) {
  const { feature } = item;
  if (state.craterOnlyOutlines && feature.class !== 'crater') return false;
  const outline = feature.outline;
  // 月海使用圆形轮廓: only a mare goes back to the old diameter circle.  It
  // needs no catalogue entry, so the mode still works without the download.
  if (state.roundOutlines && feature.class === 'mare') {
    if (item.radius <= 3) return false;
    const ring = featureRimSegments(feature);
    if (!ring) return false;
    strokeRim(ring.segments, feature, tagColour);
    return true;
  }
  if (!outline) {
    // 大型撞击盆地: the IAU download has no basin polygons, so the circle
    // comes from the gazetteer diameter as it always did.  Without this the
    // class lost its ring when the catalogue outline became the first choice.
    if (feature.class !== 'basin') return false;
    const ring = featureRimSegments(feature);
    if (!ring) return false;
    strokeRim(ring.segments, feature, tagColour);
    return true;
  }
  // 显示线状地貌轮廓: the open paths (rilles, ridges, valleys) have their own
  // switch; closed rings are area outlines.  A mountain that carries an IAU
  // ring is painted from that ring, so it is an area outline too.
  const ringShaped = !!(outline.ring && outline.ring.length >= 2);
  if (!state.linearOutlines && !ringShaped
      && (outline.paths || outline.kind === 'line' || outline.kind === 'centerline')) {
    return false;
  }
  // 显示山脉/山脊轮廓 is a veto on top of the linear switch: turning it off
  // hides both mountains and ridges while the rilles stay drawn.
  if (!state.mountainOutlines
      && (feature.class === 'mons' || feature.class === 'dorsum')) return false;
  let segments = null;
  if (outline.kind === 'circle') {
    const radiusKm = Number(outline.radius_km) || 0;
    if (!(radiusKm > 0)) return false;
    const apparent = item.kmPerPixel > 0 ? (radiusKm * 2) / item.kmPerPixel : 0;
    if (apparent < 2.4) return false;   // a two-pixel circle is just noise
    // Uncalibrated circles keep their own outline centre, which can differ
    // from the catalogue name anchor. V5.1 changes only the centre.
    const center = outline.center;
    const useCenter = !feature.label_center && Array.isArray(center)
      && center.length === 2 && center.every(Number.isFinite);
    const rim = featureRimSegments(useCenter ? {lon: center[0], lat: center[1]} : feature, radiusKm * 2);
    if (!rim) return false;
    segments = rim.segments;
  } else {
    // Draw source line parts or the closed ring, when available.
    segments = projectOutlineSegments(outline, true);
    if (!segments) return false;
  }
  strokeRim(segments, feature, tagColour);
  return true;
}

/** Stroke projected segments in the outline style. */
function strokeRim(segments, feature, tagColour) {
  // 彩色: the stroke follows the feature's class colour, the same one the name
  // uses; with 彩色 off the dedicated outline colour is the reader's choice.
  const colour = tagColour || ((isRelated(feature) || state.labelColour)
    ? labelColourFor(feature)
    : (state.outlineColor || labelColourFor(feature)));
  const highlight = featureHighlighted(feature);
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.globalAlpha = highlight ? 0.95 : 0.62;
  ctx.lineWidth = Math.max(0.6, Number(state.outlineWidth) || 1)
    + (highlight ? 1.0 : 0);
  ctx.setLineDash(outlineDash());
  ctx.beginPath();
  for (const segment of segments) {
    ctx.moveTo(segment[0].x, segment[0].y);
    for (let index = 1; index < segment.length; index += 1) {
      ctx.lineTo(segment[index].x, segment[index].y);
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Two Chaikin passes over a projected outline: no zig-zags under the glyphs. */
function smoothPathPoints(points, passes = 2) {
  let current = points;
  for (let pass = 0; pass < passes; pass += 1) {
    if (!current || current.length < 3) break;
    const next = [current[0]];
    for (let index = 0; index < current.length - 1; index += 1) {
      const a = current[index];
      const b = current[index + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

/** A ring pulled towards its own centre, for typesetting inside the outline.
 *
 * A closed mountain ring has no single "middle line" in the catalogue; the
 * midpoint between its outer and inner edges is approximated by shrinking the
 * ring about its centroid.  Longitudes are unwrapped around the first point so
 * a ring crossing the antimeridian does not collapse to a seam.
 */
function insetRing(points, factor = 0.82) {
  if (!points || points.length < 3) return points;
  const reference = Number(points[0][0]);
  let sumLon = 0;
  let sumLat = 0;
  const unwrapped = points.map(([lon, lat]) => {
    let value = Number(lon);
    while (value - reference > 180) value -= 360;
    while (value - reference < -180) value += 360;
    sumLon += value;
    sumLat += Number(lat);
    return [value, Number(lat)];
  });
  const centreLon = sumLon / unwrapped.length;
  const centreLat = sumLat / unwrapped.length;
  return unwrapped.map(([lon, lat]) => [
    centreLon + (lon - centreLon) * factor,
    centreLat + (lat - centreLat) * factor,
  ]);
}

/** Stable key for a feature's per-session text-placement offset. */
function textTrackKey(feature) {
  return feature.id === undefined || feature.id === null
    ? String(feature.name_en || '') : feature.id;
}

/** Lay a caption along the feature's traced path, without painting it.
 *
 *  Layout and paint are separate so a selection can reuse the boxes the last
 *  frame reserved: the selected name used to be set bold, which widened its
 *  measured box and made the avoidance pass shuffle every neighbouring name.
 *  Here the text is measured in the layout weight; the highlight is a paint-
 *  time decision.
 */
function layoutTextAlongPath(item, text, fontPx, occupied) {
  const target = inheritedLabelCentre(item, labelParent?.get(item.feature.id));
  // 山脉名称走轮廓内部的中线，而不是贴着外圈：IAU 给山脉的是一圈闭合
  // 轮廓，把字压在那条线上会显得它属于边界而不是整条山脉。月溪/山脊本来
  // 就只有轨迹，仍沿轨迹排。没有中线的闭合轮廓才退回环线。
  const outline = item.feature.outline || {};
  const hasPath = !!(outline.path && outline.path.length >= 2);
  const hasRing = !!(outline.ring && outline.ring.length >= 2);
  const useMiddle = hasPath && (item.feature.class === 'mons'
    || outline.kind === 'line' || outline.kind === 'centerline');
  let ground = useMiddle ? outline.path : (hasRing ? outline.ring : outline.path);
  if (!ground || ground.length < 2) return null;
  // A ring's typesetting path may itself be closed (Montes Rook / Cordillera).
  // That is a different case from a plain trace: the caption runs round the
  // whole ring, and the path must not be given a west-to-east direction.
  const groundLast = ground[ground.length - 1];
  const pathClosed = !!outline.path_closed
    || (useMiddle && Math.abs(Number(ground[0][0]) - Number(groundLast[0])) < 1e-4
        && Math.abs(Number(ground[0][1]) - Number(groundLast[1])) < 1e-4);
  const closedGround = !useMiddle || pathClosed;
  // A closed ring without its own midline belongs between its two edges, not
  // on the outer stroke: pull the typesetting path towards the middle.  A
  // catalogue midline is already in the middle and is left alone.
  if (!useMiddle) ground = insetRing(ground);
  const segments = projectOutlineSegments(
    closedGround ? { ring: ground } : { path: ground }, closedGround);
  if (!segments) return null;
  let route = null;
  for (const segment of segments) {
    let length = 0;
    for (let index = 1; index < segment.length; index += 1) {
      length += Math.hypot(segment[index].x - segment[index - 1].x,
                           segment[index].y - segment[index - 1].y);
    }
    if (!route || length > route.length) route = { segment, length };
  }
  if (!route) return null;
  let points = smoothPathPoints(route.segment, 2);
  const chars = Array.from(String(text));
  const spacing = Math.max(0.8, fontPx * 0.12);
  ctx.font = `${state.textBold ? '600 ' : ''}${fontPx}px "PingFang SC", system-ui, sans-serif`;
  const widths = chars.map((char) => ctx.measureText(char).width);
  const total = widths.reduce((sum, width) => sum + width, 0)
    + spacing * Math.max(0, chars.length - 1);

  const measurePath = (path) => {
    const cumulative = [0];
    let length = 0;
    for (let index = 1; index < path.length; index += 1) {
      length += Math.hypot(path[index].x - path[index - 1].x,
                           path[index].y - path[index - 1].y);
      cumulative.push(length);
    }
    const place = (distance) => {
      let index = 1;
      while (index < cumulative.length - 1 && cumulative[index] < distance) {
        index += 1;
      }
      const span = cumulative[index] - cumulative[index - 1] || 1;
      const t = Math.max(0, Math.min(1,
        (distance - cumulative[index - 1]) / span));
      const a = path[index - 1], b = path[index];
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    };
    return { path, cumulative, length, place };
  };

  /** The straightest, most upright visible window on this path for the caption.
   *
   * A looped rille has an endpoint direction that says nothing about the arc
   * the text lands on; scoring the whole path on both orientations keeps the
   * run from starting on the return leg and reading backwards.
   */
  const bestWindow = (measured) => {
    const { length, place } = measured;
    if (length < total) return null;
    const step = Math.max(1, total / 16);
    let best = null;
    for (let start = 0; start <= length - total; start += step) {
      const angles = [];
      for (let sample = 0; sample <= 6; sample += 1) {
        const point = place(start + total * sample / 6);
        if (!insideScreen(point, -fontPx)) break;
        angles.push(point.angle);
      }
      if (angles.length !== 7) continue;
      for (let index = 1; index < angles.length; index += 1) {
        while (angles[index] - angles[index - 1] > Math.PI) {
          angles[index] -= Math.PI * 2;
        }
        while (angles[index] - angles[index - 1] < -Math.PI) {
          angles[index] += Math.PI * 2;
        }
      }
      const spread = Math.max(...angles) - Math.min(...angles);
      const middle = angles[3];
      const horizontal = Math.abs(Math.cos(middle))
        >= Math.abs(Math.sin(middle));
      const upright = horizontal ? Math.cos(middle) : Math.sin(middle);
      const centre = 1 - Math.abs((start + total / 2) - length / 2)
        / Math.max(length / 2, 1e-6);
      const score = (1 - Math.min(1, spread / Math.PI)) * 2
        + Math.max(0, upright) * 1.6 + centre * 0.35;
      const prior = labelParent?.get(item.feature.id);
      const pt = place(start + total / 2);
      const projected = target || (prior && edgeLabelCentre(item.screen, prior));
      const distance = target || prior?.kind === 'along' ? Math.hypot(pt.x - projected.x, pt.y - projected.y) : 0;
      const adjusted = score - distance * .35;
      if (!best || adjusted > best.score) best = {start, score: adjusted};
    }
    return best;
  };

  const forward = measurePath(points);
  const backward = measurePath(points.slice().reverse());
  // 线状地貌的阅读方向由轮廓两端的地面坐标决定：从西端点到东端点。若投影
  // 把画面东西翻转（望远镜视或某些视角），再翻回来让字保持从左到右 ——
  // 两种情形都是整段文字一个朝向，不会因为拖动经过弯道而逐字倒转。
  let eastward = true;
  if (!closedGround && ground.length >= 2) {
    let delta = Number(ground[ground.length - 1][0]) - Number(ground[0][0]);
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    eastward = delta >= 0;
  }
  let chosen;
  let choice;
  if (closedGround) {
    const forwardChoice = bestWindow(forward);
    const backwardChoice = bestWindow(backward);
    chosen = backwardChoice && (!forwardChoice
      || backwardChoice.score > forwardChoice.score + 1e-6)
      ? backward : forward;
    choice = chosen === forward ? forwardChoice : backwardChoice;
  } else {
    chosen = eastward ? forward : backward;
    const first = chosen.path[0];
    const last = chosen.path[chosen.path.length - 1];
    if (first.x > last.x) chosen = chosen === forward ? backward : forward;
    choice = bestWindow(chosen);
  }
  if (!choice) return null;
  points = chosen.path;
  const length = chosen.length;
  const place = chosen.place;
  if (length < total * 0.75) return null;
  // A selected linear feature can be nudged along its own trace.  The shift is
  // a fraction of the available start range, so it survives zooming; it is
  // kept in state (not in the URL or settings) and is lost on refresh.
  const key = textTrackKey(item.feature);
  const shift = Number(state.labelShift[key]) || 0;
  const range = Math.max(1, length - total);
  let start = choice.start + shift * range;
  const first = points[0], last = points[points.length - 1];
  // A closed ring loops at its seam; an open centreline or trace does not.
  const loop = closedGround
    || Math.hypot(last.x - first.x, last.y - first.y) < length * 0.18;
  if (loop) {
    start = ((start % range) + range) % range;
  } else {
    start = clamp(start, 0, range);
  }
  const need = (left, right) => (left + right) / 2
    + Math.max(1.2, spacing * 0.9);
  const layout = (start) => {
    const spots = [];
    let position = start;
    let previous = null;
    for (let index = 0; index < chars.length; index += 1) {
      let spot = place(position + widths[index] / 2);
      let guard = 0;
      while (previous && guard < 4000
             && Math.hypot(spot.x - previous.x, spot.y - previous.y)
                < need(widths[index - 1], widths[index])) {
        position += 0.5;
        spot = place(position + widths[index] / 2);
        guard += 1;
      }
      if (position + widths[index] / 2 > length) return null;
      spots.push({ ...spot, char: chars[index] });
      previous = spot;
      position += widths[index] + (index + 1 < chars.length ? spacing : 0);
    }
    return { spots, end: position };
  };
  let placed = layout(start);
  // Try sliding by a few pixels along the same ridge before falling back
  // to a horizontal caption. Leave deliberate manual positions alone.
  if (occupied && !shift && target) {
    // Compare the whole run, not the middle glyph alone. On a curve
    // these centres differ enough to switch sides even on a small zoom.
    let best = Infinity;
    const origin = start;
    for (const delta of [0, 1, -1, 2, -2, 4, -4, 6, -6, 9, -9, 13, -13]) {
      const next = origin + delta;
      if (next < 0 || next > range) continue;
      const run = delta ? layout(next) : placed;
      if (!run || run.spots.some(p => !insideScreen(p, -fontPx / 2))) continue;
      const cells = glyphBoxes(run.spots, fontPx / 2);
      if (cells.some(cell => labelBoxHits(occupied, cell, 1.5))) continue;
      const xs = run.spots.map(p => p.x), ys = run.spots.map(p => p.y);
      const distance = Math.hypot((Math.min(...xs) + Math.max(...xs)) / 2 - target.x,
        (Math.min(...ys) + Math.max(...ys)) / 2 - target.y);
      if (distance + 1e-6 >= best) continue;
      best = distance;
      start = next;
      placed = run;
      if (distance < .6) break;
    }
  } else if (occupied && !shift && labelParent?.get(item.feature.id)?.kind === 'along') {
    const clear = run => run && !glyphBoxes(run.spots, fontPx / 2)
      .some(cell => labelBoxHits(occupied, cell, 1.5));
    if (!clear(placed)) {
      for (const delta of [1, -1, 2, -2, 4, -4, 6, -6]) {
        const next = start + delta;
        if (next < 0 || next > range) continue;
        const run = layout(next);
        if (!clear(run)) continue;
        start = next;
        placed = run;
        break;
      }
    }
  }
  if (!placed) return null;
  const spots = placed.spots;
  if (spots.some(spot => !insideScreen(spot, -fontPx / 2))) return null;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const spot of spots) {
    left = Math.min(left, spot.x);
    right = Math.max(right, spot.x);
    top = Math.min(top, spot.y - fontPx * 0.7);
    bottom = Math.max(bottom, spot.y + fontPx * 0.7);
  }
  if (!(right > left)) return null;
  state.textTracks[key] = {
    length,
    range,
    base: shift ? choice.start : start,
    start,
    loop,
    tangent: place(start + total / 2).angle,
  };
  return {
    kind: 'along',
    feature: item.feature,
    text,
    fontPx,
    spots,
    box: { left, right, top, bottom },
  };
}

/** Paint a caption laid out by :func:`layoutTextAlongPath`. */
function paintTextAlongPath(placement) {
  const { feature, fontPx, spots } = placement;
  const highlight = featureHighlighted(feature);
  const colour = labelTextColourFor(feature);
  const bold = (state.textBold || highlight) ? '600 ' : '';
  ctx.save();
  ctx.font = `${bold}${fontPx}px "PingFang SC", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const strokeWidth = Number(state.textStrokeWidth) || 0;
  spots.forEach((spot) => {
    // One orientation for the whole run: no per-character ±180° flip, which
    // is what made a dragged caption turn upside down glyph by glyph when it
    // crossed the steep part of its own path.
    const angle = spot.angle;
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(angle);
    if (strokeWidth > 0) {
      ctx.lineWidth = Math.min(6, strokeWidth);
      ctx.strokeStyle = state.textStroke || 'rgba(3, 5, 9, .92)';
      ctx.strokeText(spot.char, 0, 0);
    }
    ctx.fillStyle = highlight ? '#ffffff' : colour;
    if (highlight) {
      ctx.shadowColor = colour;
      ctx.shadowBlur = 8;
    }
    ctx.fillText(spot.char, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

/** Draw a caption along the feature's path in one call (tests and ad-hoc use). */
function textAlongPath(item, text, fontPx, colour, highlight) {
  const placement = layoutTextAlongPath(item, text, fontPx);
  if (!placement) return null;
  paintTextAlongPath(placement);
  return placement.box;
}

function drawFeatureMarker(item) {
  featureTags.drawMarker(item);
}

function paintCatalogueMarker(item, tagColour) {
  const { feature, screen, radius } = item;
  const colour = tagColour || labelColourFor(feature);
  const fontPx = labelFontPx();
  let rimDrawn = false;
  const highlight = featureHighlighted(feature);
  ctx.save();
  // 轮廓: the catalogue's own shape — circle, traced path or ring.  A feature
  // with no outline keeps its marker so it is still locatable.
  if (item.related || (state.outlines && (state.roundOutlines || feature.outline
      || feature.class === 'basin') && state.outlineStyle !== 'none')) {
    rimDrawn = drawFeatureOutline(item, tagColour);
  }
  if (feature.class === 'statio') {
    // A landing site is a crosshair, like the full-disk page: the diamond was
    // the old "point class" marker and read as a measured shape it never had.
    const half = Math.max(4, fontPx * 0.3) * (highlight ? 1.35 : 1);
    ctx.strokeStyle = colour;
    ctx.globalAlpha = 1;
    ctx.lineWidth = Math.max(1, fontPx * 0.06) + (highlight ? 1 : 0);
    ctx.shadowColor = highlight ? colour : 'transparent';
    ctx.shadowBlur = highlight ? 7 : 0;
    ctx.beginPath();
    ctx.moveTo(screen.x - half, screen.y);
    ctx.lineTo(screen.x + half, screen.y);
    ctx.moveTo(screen.x, screen.y - half);
    ctx.lineTo(screen.x, screen.y + half);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (rimDrawn || REGION_LABEL_CLASSES.has(feature.class)) {
    ctx.restore();
    return;
  }
  ctx.beginPath();
  const size = (highlight ? 1.8 : 1) * item.marker;
  if (feature.class === 'mons' || feature.class === 'dorsum') {
    const half = Math.max(3, size);
    ctx.moveTo(screen.x, screen.y - half);
    ctx.lineTo(screen.x + half, screen.y + half * 0.7);
    ctx.lineTo(screen.x - half, screen.y + half * 0.7);
    ctx.closePath();
  } else {
    ctx.arc(screen.x, screen.y, size, 0, Math.PI * 2);
  }
  ctx.fillStyle = colour;
  ctx.globalAlpha = 1;
  ctx.shadowColor = highlight ? colour : 'transparent';
  ctx.shadowBlur = highlight ? 7 : 0;
  ctx.fill();
  const markerStroke = Number(state.markerStrokeWidth) || 0;
  if (markerStroke >= 0.6) {
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = Math.min(3, markerStroke) + (highlight ? 0.8 : 0);
    ctx.strokeStyle = state.markerStroke || '#030509';
    ctx.stroke();
  }
  ctx.restore();
}

/** Reserve a caption's place without painting it.
 *
 *  The box this returns is what the avoidance pass remembers for the frame.
 *  Measuring in the layout weight (not the highlighted weight) is deliberate:
 *  selecting a feature changes its colour and glow, not the space it claimed,
 *  so the neighbours keep their places.
 */
function layoutFeatureLabel(item, occupied, force = false) {
  const { feature, radius } = item;
  const screen = item.anchor || item.screen;
  const text = featureName(feature);
  if (!text) return null;
  const zoom = viewZoom();
  const pointVisible = POINT_CLASSES.has(feature.class) && zoom >= 2;
  const visible = item.landmark || force || item.related || item.partial || densityIsMax() || zoom >= 3
    || feature.diameter_km >= 45 || pointVisible;
  if (!visible) return null;
  const fontPx = labelFontFor(feature);
  ctx.save();
  ctx.font = `${state.textBold || item.related ? '600 ' : ''}${fontPx}px "PingFang SC", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width;
  const height = fontPx * 1.35;
  // 文字跟随轮廓: a rille or a ridge carries its name along the traced path.
  // When the path is too short for the name the ordinary horizontal caption
  // below still runs, so a cramped feature is never left unlabelled.
  if (textFollowFeature(feature)) {
    const along = layoutTextAlongPath(item, text, fontPx, force ? null : occupied);
    if (along) {
      ctx.restore();
      return along;
    }
  }
  // A name sits just outside the marker, or outside the true-diameter ring
  // when that ring is actually drawn.  Using the *apparent* radius when the
  // ring is off pushed names of large maria a whole feature away from their
  // point.
  const ringDrawn = item.related || (state.outlines
    && (!!feature.outline || feature.class === 'basin')
    && state.outlineStyle !== 'none');
  // Point features put their name immediately to the right of the locator, so
  // the first character is the one nearest the point.  The ring, when drawn, is
  // context rather than a no-go zone, so it no longer pushes the name a full
  // radius away.  A region's name still belongs across the formation, so that
  // branch keeps its centred first choice.
  const gap = item.related ? Math.max(4, radius) : Math.max(3, item.marker || 4);
  const beside = [
    { x: screen.x + gap + 6, y: screen.y, align: 'left' },
    { x: screen.x + gap + 6, y: screen.y - height * 0.9, align: 'left' },
    { x: screen.x + gap + 6, y: screen.y + height * 0.9, align: 'left' },
    { x: screen.x - gap - 6, y: screen.y, align: 'right' },
    { x: screen.x, y: screen.y - gap - height * 0.7, align: 'center' },
    { x: screen.x, y: screen.y + gap + height * 0.7, align: 'center' },
  ];
  // A crater whose rim is actually drawn is a shape, not a point: its name
  // belongs inside that shape, centred, not hung off its right edge.  Small
  // craters that cannot hold the text keep the ordinary beside-the-marker
  // placement -- otherwise the name would stick out of the rim it describes.
  // The circle is only painted when its apparent diameter clears the
  // two-pixel floor in drawFeatureOutline().  A smaller crater is just a
  // marker; its name belongs to the right of that marker, not centred on a
  // rim that was never drawn.
  const centredCrater = feature.class === 'crater' && ringDrawn
    && radius >= 1.2 && (!item.related || item.diameterPx >= Math.hypot(width, height) + 6);
  const attempts = REGION_LABEL_CLASSES.has(feature.class)
    ? [
      { x: screen.x, y: screen.y, align: 'center' },
      { x: screen.x, y: screen.y - height * 0.9, align: 'center' },
      { x: screen.x, y: screen.y + height * 0.9, align: 'center' },
      { x: screen.x + gap + 6, y: screen.y, align: 'left' },
    ]
    : centredCrater
      ? [
        { x: screen.x, y: screen.y, align: 'center' },
        { x: screen.x, y: screen.y - height * 0.75, align: 'center' },
        { x: screen.x, y: screen.y + height * 0.75, align: 'center' },
        { x: screen.x - width * 0.25, y: screen.y, align: 'center' },
        { x: screen.x + width * 0.25, y: screen.y, align: 'center' },
        ...beside,
      ]
      : beside;
  // Give crowded families extra leader positions before omitting a caption.
  if (item.related) {
    for (const step of [-1, 1, -2, 2, -3, 3, -4, 4]) {
      const y = screen.y + step * (height + 2);
      attempts.push({x: screen.x - gap - 6, y, align: 'right'},
                    {x: screen.x + gap + 6, y, align: 'left'});
    }
  }
  for (const attempt of attempts) {
    const left = attempt.align === 'left' ? attempt.x
      : attempt.align === 'right' ? attempt.x - width : attempt.x - width / 2;
    const box = { left: left - 2, top: attempt.y - height / 2,
                  right: left + width + 2, bottom: attempt.y + height / 2 };
    if (box.left < 2 || box.right > state.width - 2
        || box.top < 2 || box.bottom > state.height - 2) continue;
    if (!force && labelAvoidanceEnabled()) {
      const collision = occupied.some((other) => !(box.right < other.left
        || box.left > other.right || box.bottom < other.top || box.top > other.bottom));
      if (collision) continue;
    }
    // A caption that is not on its marker gets a short leader, with a dark
    // underlay so it survives against bright highland as well as shadow.
    // Centred captions (the inside-the-rim case) have nothing to connect.
    const nearX = Math.min(Math.max(screen.x, box.left), box.right);
    const nearY = Math.min(Math.max(screen.y, box.top), box.bottom);
    const dx = nearX - screen.x;
    const dy = nearY - screen.y;
    const reach = Math.hypot(dx, dy);
    let startX = screen.x;
    let startY = screen.y;
    if (ringDrawn && reach > radius) {
      startX += dx / reach * radius;
      startY += dy / reach * radius;
    }
    const leaderLength = Math.hypot(nearX - startX, nearY - startY);
    // A point marker's ordinary slot is just to its right; a line there is ink
    // with no job, and the old rule drew one for every unoutlined feature.
    // Only a caption the avoidance pass pushed clearly farther out earns a
    // leader.  Outlined features keep the rim rule: outside the rim, re-attach.
    const normalReach = gap + 6;
    const needsLeader = ringDrawn
      ? reach > radius + 2
      : reach > normalReach + fontPx * 0.75;
    const leader = leaderLength > 2.5 && needsLeader
      ? { startX, startY, nearX, nearY } : null;
    ctx.restore();
    return {
      kind: 'box',
      feature,
      text,
      fontPx,
      width,
      height,
      box,
      x: attempt.x,
      y: attempt.y,
      align: attempt.align,
      leader,
    };
  }
  // Last resort: every preferred spot was outside the frame -- a feature at
  // the edge with a name longer than the room beside it.  Clamp a centred
  // caption into the frame instead of silently dropping the name; avoidance
  // still applies when it is on, because this is a worse position, not a
  // licence to overlap.
  {
    const left = Math.min(Math.max(2, screen.x - width / 2),
      Math.max(2, state.width - width - 2));
    const top = Math.min(Math.max(2, screen.y - gap - height),
      Math.max(2, state.height - height - 2));
    const box = { left, top, right: left + width, bottom: top + height };
    const collision = labelAvoidanceEnabled() && occupied.some((other) =>
      !(box.right < other.left || box.left > other.right
        || box.bottom < other.top || box.top > other.bottom));
    if (!collision) {
      const nearX = Math.min(Math.max(screen.x, box.left), box.right);
      const nearY = Math.min(Math.max(screen.y, box.top), box.bottom);
      const dx = nearX - screen.x;
      const dy = nearY - screen.y;
      const leader = Math.hypot(dx, dy) > 2.5
        ? { startX: screen.x, startY: screen.y, nearX, nearY } : null;
      ctx.restore();
      return {
        kind: 'box',
        feature,
        text,
        fontPx,
        width,
        height,
        box,
        x: left + width / 2,
        y: top + height / 2,
        align: 'center',
        leader,
      };
    }
  }
  if (force) {
    // The overlay list may have nowhere collision-free; clamp a centered
    // caption into the frame anyway, because the whole point is all of them.
    const left = Math.min(Math.max(2, screen.x - width / 2), state.width - width - 2);
    const top = Math.min(Math.max(2, screen.y - height / 2), state.height - height - 2);
    ctx.restore();
    return {
      kind: 'force',
      feature,
      text,
      fontPx,
      width,
      height,
      box: { left, top, right: left + width, bottom: top + height },
      x: left,
      y: top + height / 2,
      align: 'left',
      leader: null,
    };
  }
  ctx.restore();
  return null;
}

/** Paint one laid-out caption, with the current selection's highlight. */
function paintFeatureLabel(placement) {
  if (placement.kind === 'along') {
    paintTextAlongPath(placement);
    return;
  }
  const { feature, text, fontPx } = placement;
  const highlight = featureHighlighted(feature) && placement.kind !== 'force';
  const colour = labelTextColourFor(feature);
  const bold = (state.textBold || highlight) ? '600 ' : '';
  ctx.save();
  ctx.font = `${bold}${fontPx}px "PingFang SC", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  if (placement.leader) {
    const { startX, startY, nearX, nearY } = placement.leader;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(nearX, nearY);
    ctx.strokeStyle = 'rgba(3, 5, 9, .78)';
    ctx.lineWidth = Math.max(2.4, fontPx * 0.20);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(nearX, nearY);
    ctx.strokeStyle = highlight ? '#ffffff' : colour;
    ctx.lineWidth = Math.max(1, fontPx * 0.075);
    ctx.stroke();
    ctx.restore();
  }
  ctx.textAlign = placement.align;
  const strokeWidth = Number(state.textStrokeWidth) || 0;
  if (strokeWidth > 0) {
    ctx.lineWidth = Math.min(6, strokeWidth);
    ctx.strokeStyle = state.textStroke || 'rgba(3, 5, 9, .92)';
    ctx.strokeText(text, placement.x, placement.y);
  }
  ctx.fillStyle = highlight ? '#ffffff' : colour;
  if (highlight) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = 8;
  }
  ctx.fillText(text, placement.x, placement.y);
  ctx.restore();
}

/** Lay out and paint one caption; returns the box the avoidance pass sees. */
function placeFeatureLabel(item, occupied, force = false) {
  const placement = layoutFeatureLabel(item, occupied, force);
  if (!placement) return null;
  paintFeatureLabel(placement);
  return placement.box;
}

function featureAt(sx, sy) {
  // A null hit in tags-only mode must not fall through to a hidden feature.
  const tagged = featureTags.hitTest(sx, sy);
  if (tagged !== undefined) return tagged;
  // The temporary caption remains clickable when its ordinary layer is off.
  if (state.searchTarget) {
    const hit = state.labelHits.find(h => isSearchTarget(h.feature));
    if (hit) {
      if (sx >= hit.left - 2 && sx <= hit.right + 2 &&
          sy >= hit.top - 2 && sy <= hit.bottom + 2) return hit.feature;
      const {screen} = featurePixels(hit.feature);
      if (screen.visible !== false && Math.hypot(screen.x - sx, screen.y - sy) <= 8) return hit.feature;
    }
  }
  if (!state.labels && !state.family?.members) return null;
  if (!screenToLonLat(sx,sy)) return null;
  const classes = new Set(activeFeatureClasses());
  if (!classes.size && !state.family?.members) return null;
  let best = null;
  let bestDistance = Infinity;
  const keep = drawnFeatures || densityGateSet();
  for (const feature of displayFeatures()) {
    if (!isRelated(feature) && (!classes.has(feature.class)
        || (!state.satellites && satelliteLetter(feature)) || !(drawnFeatures ? keep.has(feature) : densityPasses(feature, keep)))) continue;
    const pixels = featurePixels(feature);
    if (pixels.screen.visible === false) continue;
    const distance = Math.hypot(pixels.screen.x - sx, pixels.screen.y - sy);
    const grab = Math.max(8, Math.min(18, pixels.radius + 4));
    if (distance <= grab && distance < bestDistance) {
      best = feature;
      bestDistance = distance;
    }
  }
  if (best && (!state.family?.members || isRelated(best))) return best;
  for (let index = state.labelHits.length - 1; index >= 0; index -= 1) {
    const hit = state.labelHits[index];
    if (sx >= hit.left - 2 && sx <= hit.right + 2
        && sy >= hit.top - 2 && sy <= hit.bottom + 2) {
      if (isRelated(hit.feature) || !state.family?.members) return hit.feature;
      if (!best) best = hit.feature;
    }
  }
  return best;
}

/* ── selection and readouts ─────────────────────────────────────────────── */

function formatCoord(lon, lat) {
  const ew = lon < 0 ? 'W' : lon > 0 ? 'E' : '';
  const ns = lat < 0 ? 'S' : lat > 0 ? 'N' : '';
  // Latitude first: the readout in the map's corner is one pair, in that order.
  return `${Math.abs(lat).toFixed(2)}°${ns}  ${Math.abs(lon).toFixed(2)}°${ew}`;
}

function formatKm(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  if (Math.abs(number) < 1) return `${(number * 1000).toFixed(0)} m`;
  return `${number.toFixed(number < 10 ? 3 : 2)} km`;
}

/* ── 测量工具 ───────────────────────────────────────────────────────────────
 *
 * A line or a circle drawn on the map, with its ground length in kilometres
 * beside it.  The shapes are kept in lon/lat and re-projected on every frame, so
 * they survive a pan, a zoom and a change of projection; the distance is the
 * great-circle arc, which is the only length that means the same thing on the
 * globe and on the flat world.  There is no height profile here: the map has
 * the ground, not a camera to hang a chart under.
 */
const measure = {
  on: false,
  shape: null,        // {kind:'line', a, b} | {kind:'circle', lon, lat, radiusKm, angle}
  drag: null,
};

/** Radius distances are measured on. */
const MEASURE_RADIUS_KM = 1737.4;
/** Handles are screen-sized, like every control on this map. */
const MEASURE_HANDLE_PX = 4.5;
const MEASURE_GRAB_PX = 12;
/** Points drawn along a line or round a rim. */
const MEASURE_POINTS = 96;

function measureAngle(a, b) {
  const u = unitVector(a.lon, a.lat), v = unitVector(b.lon, b.lat);
  const cross = cross3(u, v);
  return Math.atan2(Math.hypot(cross[0], cross[1], cross[2]),
    clamp(dot3(u, v), -1, 1));
}

function measureDistanceKm(a, b) {
  return measureAngle(a, b) * MEASURE_RADIUS_KM;
}

/** The tangent frame a circle about one point is drawn in. */
function measureBasis(lonDeg, latDeg) {
  const pole = unitVector(lonDeg, latDeg);
  const helper = Math.abs(pole[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const raw = cross3(pole, helper);
  const norm = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  const east = raw.map((value) => value / norm);
  return { pole, east, north: cross3(pole, east) };
}

function measureCirclePoint(lonDeg, latDeg, radiusKm, theta) {
  const { pole, east, north } = measureBasis(lonDeg, latDeg);
  const turn = Math.max(0, radiusKm) / MEASURE_RADIUS_KM;
  const c = Math.cos(turn), s = Math.sin(turn);
  const ct = Math.cos(theta), st = Math.sin(theta);
  const v = [
    c * pole[0] + s * (ct * east[0] + st * north[0]),
    c * pole[1] + s * (ct * east[1] + st * north[1]),
    c * pole[2] + s * (ct * east[2] + st * north[2]),
  ];
  return {
    lon: Math.atan2(v[1], v[0]) * 180 / Math.PI,
    lat: Math.asin(clamp(v[2], -1, 1)) * 180 / Math.PI,
  };
}

function measureAzimuth(lonDeg, latDeg, point) {
  const { pole, east, north } = measureBasis(lonDeg, latDeg);
  const v = unitVector(point.lon, point.lat);
  const along = dot3(v, pole);
  const t = [v[0] - along * pole[0], v[1] - along * pole[1], v[2] - along * pole[2]];
  const norm = Math.hypot(t[0], t[1], t[2]) || 1;
  return Math.atan2(dot3(t, north) / norm, dot3(t, east) / norm);
}

/** A point *t* of the way along the ground line from a to b. */
function measureLinePoint(a, b, t) {
  const u = unitVector(a.lon, a.lat), v = unitVector(b.lon, b.lat);
  const angle = measureAngle(a, b);
  const wa = angle > 1e-9 ? Math.sin((1 - t) * angle) / Math.sin(angle) : 1 - t;
  const wb = angle > 1e-9 ? Math.sin(t * angle) / Math.sin(angle) : t;
  const x = [
    wa * u[0] + wb * v[0], wa * u[1] + wb * v[1], wa * u[2] + wb * v[2],
  ];
  return {
    lon: Math.atan2(x[1], x[0]) * 180 / Math.PI,
    lat: Math.asin(clamp(x[2], -1, 1)) * 180 / Math.PI,
  };
}

function measureText(shape) {
  if (!shape) return '';
  const km = shape.kind === 'line'
    ? measureDistanceKm(shape.a, shape.b) : shape.radiusKm;
  return measureTextKm(km);
}

function measureTextKm(km) {
  if (!(km > 0)) return '—';
  if (km >= 100) return `${Math.round(km)} km`;
  if (km >= 10) return `${km.toFixed(1)} km`;
  if (km >= 1) return `${km.toFixed(2)} km`;
  return `${Math.round(km * 1000)} m`;
}

/** Unwrapped longitude for a flat map: one continuous shape, no seam jump. */
function measureFlatLon(lon, previous) {
  if (onDisc() || previous === undefined || previous === null) {
    return lon;
  }
  let value = lon;
  while (value - previous > 180) value -= 360;
  while (value - previous < -180) value += 360;
  return value;
}

/** Project a ground path for this view, broken where the sphere hides it. */
function measurePath(points) {
  const globe = onDisc();
  const segments = [];
  let current = [];
  let previousLon = onDisc() ? null : state.centerLon;
  const finish = () => { if (current.length >= 2) segments.push(current); current = []; };
  for (const point of points) {
    const lon = measureFlatLon(point.lon, previousLon);
    const at = globe ? lonlatToScreen(lon, point.lat) : lonlatToScreenRaw(lon, point.lat);
    if (at.visible === false) { finish(); previousLon = state.centerLon; continue; }

    current.push(at);
    previousLon = lon;
  }
  finish();
  return segments;
}

/** The shape in screen pixels: its paths, handles and the caption anchor. */
function measureScreen(shape) {
  if (!shape) return null;
  if (shape.kind === 'line') {
    const points = [];
    for (let index = 0; index <= MEASURE_POINTS; index += 1) {
      points.push(measureLinePoint(shape.a, shape.b, index / MEASURE_POINTS));
    }
    const a = lonlatToScreen(shape.a.lon, shape.a.lat);
    const b = lonlatToScreen(shape.b.lon, shape.b.lat);
    const handles = [];
    if (a.visible !== false) handles.push({ kind: 'a', at: a });
    if (b.visible !== false) handles.push({ kind: 'b', at: b });
    if (!handles.length) return null;
    return {
      kind: 'line', segments: measurePath(points), handles,
      caption: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      away: (() => {
        const dx = b.x - a.x, dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        return length > 1e-6 ? { x: -dy / length, y: dx / length } : { x: 0, y: -1 };
      })(),
    };
  }
  const rim = [];
  for (let index = 0; index <= MEASURE_POINTS; index += 1) {
    rim.push(measureCirclePoint(shape.lon, shape.lat, shape.radiusKm,
      2 * Math.PI * index / MEASURE_POINTS));
  }
  const centre = lonlatToScreen(shape.lon, shape.lat);
  if (centre.visible === false) return null;
  const edge = measureCirclePoint(shape.lon, shape.lat, shape.radiusKm, shape.angle);
  const handleAt = lonlatToScreen(edge.lon, edge.lat);
  const handles = [{ kind: 'centre', at: centre }];
  if (handleAt.visible !== false) handles.push({ kind: 'radius', at: handleAt });
  const anchor = handleAt.visible !== false ? handleAt : centre;
  const dx = anchor.x - centre.x, dy = anchor.y - centre.y;
  const length = Math.hypot(dx, dy);
  return {
    kind: 'circle', segments: measurePath(rim), handles,
    caption: anchor,
    away: length > 1e-6 ? { x: dx / length, y: dy / length } : { x: 0, y: -1 },
  };
}

function drawMapMeasure() {
  if (!measure.on || !measure.shape) return;
  const screen = measureScreen(measure.shape);
  if (!screen) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const stroke = (width, colour) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke();
  };
  for (const segment of screen.segments) {
    ctx.beginPath();
    segment.forEach((point, index) => {
      if (index) ctx.lineTo(point.x, point.y);
      else ctx.moveTo(point.x, point.y);
    });
    stroke(4, 'rgba(8, 10, 14, .8)');
    stroke(1.8, '#ffffff');
  }
  if (screen.kind === 'circle') {
    const handles = screen.handles;
    const centre = handles[0].at;
    const edge = handles[1] && handles[1].at;
    if (edge) {
      ctx.beginPath();
      ctx.moveTo(centre.x, centre.y);
      ctx.lineTo(edge.x, edge.y);
      stroke(1.1, 'rgba(255, 255, 255, .65)');
    }
  }
  for (const handle of screen.handles) {
    ctx.beginPath();
    ctx.arc(handle.at.x, handle.at.y, MEASURE_HANDLE_PX, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(8, 10, 14, .9)';
    ctx.stroke();
  }
  const text = measureText(measure.shape);
  ctx.font = '12px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const half = ctx.measureText(text).width / 2 + 4;
  let x = screen.caption.x + screen.away.x * 14;
  let y = screen.caption.y + screen.away.y * 14;
  x = clamp(x, half, state.width - half);
  y = clamp(y, 12, state.height - 12);
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = 'rgba(8, 10, 14, .9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Distance from a point to one screen-space segment. */
function pointSegmentDistance(x, y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (!(length > 1e-12)) return Math.hypot(x - a.x, y - a.y);
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length));
  return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
}

function measureHitTest(x, y) {
  if (!measure.on) return null;
  const screen = measureScreen(measure.shape);
  if (!screen) return null;
  for (const handle of screen.handles) {
    if (Math.hypot(x - handle.at.x, y - handle.at.y) <= MEASURE_GRAB_PX) {
      return handle.kind;
    }
  }
  // A drawn line can be grabbed anywhere along it, not only at its endpoints.
  if (screen.kind === 'line') {
    for (const segment of screen.segments) {
      for (let index = 1; index < segment.length; index += 1) {
        if (pointSegmentDistance(x, y, segment[index - 1], segment[index])
            <= MEASURE_GRAB_PX) {
          return 'move';
        }
      }
    }
  }
  return null;
}

function setMapMeasure(on) {
  measure.on = !!on;
  if (!measure.on) {
    measure.shape = null;
    measure.drag = null;
  }
  stage.style.cursor = measure.on ? 'crosshair' : '';
  const button = $('map-measure');
  if (button) button.setAttribute('aria-pressed', String(measure.on));
  render();
}

/** Pointer down in measure mode: a handle moves, anything else starts a shape. */
function measureDown(event, point) {
  if (!measure.on) return false;
  const hit = measureHitTest(point.x, point.y);
  if (hit) {
    if (hit === 'move') {
      const ground = screenToLonLat(point.x, point.y);
      if (!ground || measure.shape.kind !== 'line') return false;
      measure.drag = {
        mode: 'move', ground,
        start: {
          a: { ...measure.shape.a },
          b: { ...measure.shape.b },
        },
      };
    } else {
      measure.drag = { mode: hit };
    }
    return true;
  }
  const ground = screenToLonLat(point.x, point.y);
  if (!ground) return false;
  if (event.shiftKey) {
    measure.shape = {
      kind: 'circle', lon: ground.lon, lat: ground.lat, radiusKm: 0, angle: 0,
    };
    measure.drag = { mode: 'new-circle' };
  } else {
    measure.shape = {
      kind: 'line', a: { lon: ground.lon, lat: ground.lat },
      b: { lon: ground.lon, lat: ground.lat },
    };
    measure.drag = { mode: 'new-line' };
  }
  return true;
}

function measureMove(point) {
  const drag = measure.drag;
  const shape = measure.shape;
  if (!drag || !shape) return false;
  const ground = screenToLonLat(point.x, point.y);
  if (!ground) return true;
  if (drag.mode === 'new-line') {
    shape.b = { lon: ground.lon, lat: ground.lat };
  } else if (drag.mode === 'a') {
    shape.a = { lon: ground.lon, lat: ground.lat };
  } else if (drag.mode === 'b') {
    shape.b = { lon: ground.lon, lat: ground.lat };
  } else if (drag.mode === 'centre') {
    shape.lon = ground.lon;
    shape.lat = ground.lat;
  } else if (drag.mode === 'radius' || drag.mode === 'new-circle') {
    shape.radiusKm = measureDistanceKm(
      { lon: shape.lon, lat: shape.lat }, ground);
    shape.angle = measureAzimuth(shape.lon, shape.lat, ground);
  } else if (drag.mode === 'move') {
    // Move the whole line by the ground offset under the pointer.  Applying
    // the offset to both endpoints keeps its length and bearing.
    const dLon = wrapLon(ground.lon - drag.ground.lon);
    const dLat = ground.lat - drag.ground.lat;
    shape.a = {
      lon: wrapLon(drag.start.a.lon + dLon),
      lat: clamp(drag.start.a.lat + dLat, -89.9, 89.9),
    };
    shape.b = {
      lon: wrapLon(drag.start.b.lon + dLon),
      lat: clamp(drag.start.b.lat + dLat, -89.9, 89.9),
    };
  }
  return true;
}

function measureUp() {
  if (!measure.drag) return false;
  const drag = measure.drag;
  measure.drag = null;
  const shape = measure.shape;
  if (shape) {
    // Only a click with no drag at all is discarded: a 0.1 km feature is a
    // perfectly good measurement, and the old 0.5 km floor was deleting it.
    const tiny = shape.kind === 'line'
      ? measureDistanceKm(shape.a, shape.b) < 0.001
      : !(shape.radiusKm > 0.001);
    const fresh = drag.mode === 'new-line' || drag.mode === 'new-circle';
    if (tiny && fresh) measure.shape = null;
  }
  if (measure.shape) {
    setStatus(`测量：${measureText(measure.shape)}`);
  }
  return true;
}

/** Is this a linear feature whose name is following its outline? */
function textFollowFeature(feature) {
  return !!(state.textFollow && feature && feature.outline
    && TEXT_FOLLOW_CLASSES.has(feature.class)
    && (feature.outline.kind === 'line' || feature.outline.kind === 'centerline'));
}

/** The selected linear label under the pointer, if any. */
function selectedTextHit(x, y) {
  const feature = state.selected;
  if (!feature || !textFollowFeature(feature)) return null;
  for (let index = state.labelHits.length - 1; index >= 0; index -= 1) {
    const hit = state.labelHits[index];
    if (hit.feature !== feature) continue;
    if (x >= hit.left - 3 && x <= hit.right + 3
        && y >= hit.top - 3 && y <= hit.bottom + 3) {
      return feature;
    }
  }
  return null;
}

function beginTextDrag(event, feature) {
  const key = textTrackKey(feature);
  const track = state.textTracks[key];
  if (!track) return false;
  state.textDrag = {
    key,
    lastX: event.clientX,
    lastY: event.clientY,
    start: track.start,
    base: track.base,
    range: track.range,
    loop: track.loop,
    tangent: track.tangent,
  };
  stage.setPointerCapture(event.pointerId);
  stage.style.cursor = 'grabbing';
  setStatus('拖动沿轮廓移动名称');
  return true;
}

/** Move the selected caption by the pointer's component along its own trace. */
function textDragMove(event) {
  const drag = state.textDrag;
  if (!drag) return;
  const dx = event.clientX - drag.lastX;
  const dy = event.clientY - drag.lastY;
  drag.lastX = event.clientX;
  drag.lastY = event.clientY;
  const track = state.textTracks[drag.key];
  const tangent = track && Number.isFinite(track.tangent)
    ? track.tangent : drag.tangent;
  const along = dx * Math.cos(tangent) + dy * Math.sin(tangent);
  const range = Math.max(1, drag.range);
  let start = drag.start + along;
  if (drag.loop) start = ((start % range) + range) % range;
  else start = clamp(start, 0, range);
  drag.start = start;
  state.labelShift[drag.key] = (start - drag.base) / range;
  renderSoon();
}

function syncFamilyButton() {
  const button = $('highlight-related');
  button.disabled = !state.selected?.family_id;
  button.setAttribute('aria-pressed', String(!!state.family));
  button.title = button.disabled ? '请选择有同组地貌的主坑或卫星坑'
    : state.family ? '取消同组高亮，恢复原有标注设置'
    : '临时突出显示视野内的主坑和同组卫星坑';
}

function clearFamily() {
  if (state.family) {
    state.family = null;
    labelPlacements = null;
  }
  syncFamilyButton();
}

async function toggleFamily() {
  if (state.family) {
    clearFamily();
    render();
    return;
  }
  const id = state.selected?.family_id;
  if (!id) return;
  const group = {id, members: null};
  state.family = group;
  syncFamilyButton();
  try {
    const response = await fetch('/api/map/crater-family?' + new URLSearchParams({id}));
    if (!response.ok) throw new Error();
    const {features} = await response.json();
    // A cancelled request must not restore an earlier selection.
    if (state.family !== group) return;
    if (!features?.length) throw new Error();
    group.members = features;
    labelPlacements = null;
    render();
  } catch {
    if (state.family !== group) return;
    clearFamily();
    setStatus('相关地貌加载失败');
  }
}

// Search is the only selection that changes which captions participate in layout.
function selectSearchResult(feature) {
  state.searchTarget = feature;
  labelPlacements = null;
  selectFeature(feature);
}

function clearSearchTarget() {
  if (!state.searchTarget) return;
  state.searchTarget = null;
  labelPlacements = null;
}

function selectFeature(feature, showDetails = true) {
  state.selectedMark = null;
  if (!feature || !isSearchTarget(feature)) clearSearchTarget();
  state.selected = feature;
  if (state.family && state.family.id !== feature?.family_id) clearFamily();
  else syncFamilyButton();
  const panel = $('selection-info');
  if (!feature) {
    panel.className = 'selection-info empty';
    panel.textContent = '未选中地貌';
  } else {
    panel.className = 'selection-info';
    panel.innerHTML = '';
    const title = document.createElement('h3');
    title.textContent = featureName(feature);
    const cls = document.createElement('div');
    cls.className = 'class';
    const layer = (state.layers && state.layers.layers || [])
      .find((item) => item.id === feature.class);
    cls.textContent = layer ? layerLabel(layer) : feature.class;
    const facts = document.createElement('dl');
    const nameFacts = feature.class === 'lunar100'
      ? [['英文', feature.name_en || '—']]
      : [['中文', chineseFeatureName(feature) || '—'], ['英文', feature.name_en || '—']];
    for (const [key, value] of [
      ...nameFacts,
      ['坐标', formatCoord(feature.lon, feature.lat)],
      ['直径', formatKm(feature.diameter_km)],
      ['类型', feature.kind || '—'],
      ['Lunar 100', feature.lunar100 ? String(feature.lunar100) : '—'],
    ]) {
      const dt = document.createElement('dt');
      dt.textContent = key;
      const dd = document.createElement('dd');
      dd.textContent = value;
      facts.appendChild(dt);
      facts.appendChild(dd);
    }
    panel.appendChild(title);
    featureTags.edit(feature, title);
    panel.appendChild(cls);
    panel.appendChild(facts);
    if (feature.note) {
      const note = document.createElement('p');
      note.textContent = feature.note;
      panel.appendChild(note);
    }
    const meta = feature.meta || {};
    const remote = !!feature.feature_id;
    const metaRows = [
      ['Approval Status', meta['Approval Status']],
      ['Approval Date', meta['Approval Date']],
      ['Continent', meta['Continent']],
      ['Ethnicity', meta['Ethnicity']],
      ['Origin', meta['Origin']],
      ['Reference', meta['Reference']],
      ['Updated', meta['Updated']],
      ['Satellite Feature(s)', meta['Satellite Features']],
    ].filter(([label, value]) => String(value || '').trim()
      || (remote && ['Reference', 'Updated', 'Satellite Feature(s)'].includes(label)));
    if (metaRows.length) {
      const heading = document.createElement('h2');
      heading.textContent = '命名与来源';
      heading.title = '展开或收起命名与来源';
      const caret = document.createElement('button');
      caret.className = 'ghost caret';
      caret.setAttribute('aria-label', '命名与来源');
      heading.appendChild(caret);
      const metaFacts = document.createElement('dl');
      metaFacts.className = 'facts';
      const syncMeta = () => {
        metaFacts.hidden = !state.featureMetaOpen;
        caret.setAttribute('aria-expanded', String(state.featureMetaOpen));
      };
      syncMeta();
      heading.addEventListener('click', () => {
        state.featureMetaOpen = !state.featureMetaOpen;
        syncMeta();
      });

      for (const [label, value] of metaRows) {
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.textContent = String(value || '—').trim();

        metaFacts.appendChild(dt);
        metaFacts.appendChild(dd);
      }
      panel.appendChild(heading);
      panel.appendChild(metaFacts);
      if (remote) {
        const source = document.createElement('a');
        source.textContent = 'IAU · ' + feature.feature_id;
        source.href = 'https://planetarynames.wr.usgs.gov/Feature/' + encodeURIComponent(feature.feature_id);
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        metaFacts.appendChild(source);
      }
    }
  }
  wideUI.selection(showDetails ? feature : null);
  // The clicked feature's name is highlighted in the same boxes the last pass
  // reserved: a selection must not re-run avoidance and move every neighbour.
  selectionOnlyLayout = true;
  render();
}

function focusFeature(feature) {
  const {lon, lat} = labelPosition(feature);
  if (onDisc() && !onHemisphere(lon,lat)) {
    const other=preferredPlateId(180-discCenter());
    if (other) chooseBase(other);
  }
  if (onDisc() && onHemisphere(lon,lat)) {
    state.disc={...discPoint(lon,lat),k:Math.max(4,state.disc.k)};
    updatePositionReadout(lon,lat);
    clampCenter();
    selectSearchResult(feature);
    scheduleFeatures();
    scheduleViewSave();
    return;
  }
  if (onDisc() && !atlasAvailable) {
    setStatus('请载入对应半球的 LROC 图或全月图');
    return;
  }
  if (onDisc() || (mercator() && Math.abs(lat)>85)) changeMap('equirect');
  state.zoom = Math.max(4, state.zoom);
  state.scale = 1.2;
  state.centerLon = lon;
  state.centerLat = lat;
  updatePositionReadout(lon,lat);
  clampCenter();
  selectSearchResult(feature);
  render();
  scheduleFeatures();
  scheduleViewSave();
}

function updateFeatureCount() {
  const el = $('feature-count');
  const tagged = featureTags.countText();
  if (el && tagged) {
    el.textContent = tagged;
    return;
  }
  if (el) {
    if (state.family?.members) {
      const count = state.labelHits.filter(hit => isRelated(hit.feature)).length;
      el.textContent = `${state.labelHits.length} 个名称 · ${count} 个同组名称`;
      return;
    }
    if (state.searchTarget && state.labelHits.some(hit => isSearchTarget(hit.feature))) {
      el.textContent = `${state.labelHits.length} 个名称`;
      return;
    }
    el.textContent = state.featureTotal
      ? `${state.labelHits.length} 个名称 · ${state.featureTotal} 个候选地貌`
      : '无标注';
  }
}

function updateLoading() {
  const el = $('map-loading');
  if (el) {
    el.hidden = state.loading <= 0;
    el.textContent = `加载中… ${state.loading}`;
  }
  if ([...wantedTiles].some(t => t.failed)) setStatus(onDisc() ? 'LROC 文件读取失败，请重新选择原图' : '底图读取失败，请确认浏览器支持 AVIF 并刷新');
  else if (state.loading <= 0) setStatus('就绪');
  else setStatus(`正在加载 ${state.loading} 块瓦片`);
}

function setStatus(text) {
  const el = $('status');
  if (el) el.textContent = text;
}

function updatePositionReadout(lon, lat, screen) {
  const coords = $('map-coords');
  if (coords) coords.textContent = formatCoord(lon, lat);
  wideUI.coordinate(lon,lat);
  if (screen) state.pointer = { lon, lat, screen };
}

function layoutMapScale(node, box, minW, minH, defaultY) {
  const usableW = Math.max(1, state.width - 8);
  const usableH = Math.max(1, state.height - 8);
  box.w = clamp(box.w, Math.min(minW, usableW), usableW);
  box.h = clamp(box.h, Math.min(minH, usableH), usableH);
  box.left = clamp(box.x ?? 12, 4, Math.max(4, state.width - box.w - 4));
  box.top = clamp(box.y ?? defaultY, 4, Math.max(4, state.height - box.h - 4));
  Object.assign(node.style, { left: `${box.left}px`, top: `${box.top}px`,
    width: `${box.w}px`, height: `${box.h}px` });
}

function bindMapScaleWidget(id, gripId, box, draw, twoAxes) {
  const widget = $(id), grip = $(gripId);
  let drag = null;
  widget.addEventListener('pointerdown', event => {
    if (event.button !== 0 || (event.target !== grip && event.target?.closest?.('button'))) return;
    drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY,
      left: box.left, top: box.top, w: box.w, h: box.h, resize: event.target === grip };
    widget.setPointerCapture(event.pointerId);
    event.stopPropagation();
    event.preventDefault();
  });
  widget.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (drag.resize) {
      box.x = drag.left;
      box.y = drag.top;
      box.w = Math.min(state.width - drag.left - 4, drag.w + dx);
      if (twoAxes) box.h = Math.min(state.height - drag.top - 4, drag.h + dy);
    } else {
      box.x = clamp(drag.left + dx, 4, Math.max(4, state.width - box.w - 4));
      box.y = clamp(drag.top + dy, 4, Math.max(4, state.height - box.h - 4));
    }
    draw();
    event.stopPropagation();
  });
  const end = event => {
    if (drag?.pointer !== event.pointerId) return;
    drag = null;
    event.stopPropagation();
  };
  widget.addEventListener('pointerup', end);
  widget.addEventListener('pointercancel', end);
  widget.addEventListener('lostpointercapture', end);
}

function setScaleBarVisible(visible) {
  state.scaleBar.visible = visible;
  $('scale-bar').hidden = !visible;
  $('scale-close').hidden = true;
  $('map-scale-toggle').setAttribute('aria-pressed', String(visible));
  if (visible) drawScaleBar();
}

function drawScaleBar() {
  const box = state.scaleBar;
  if (!box.visible) return;
  layoutMapScale($('scale-bar'), box, 72, 28, state.height - 42 - (wideUI.scaleLift || 0));
  const x = box.left + box.w / 2, y = box.top + box.h / 2;
  const sample = (cx, cy) => {
    const a = screenToLonLat(cx - .5, cy), b = screenToLonLat(cx + .5, cy);
    const distance = a && b ? measureDistanceKm(a, b) : 0;
    return distance > 1e-10 ? distance : 0;
  };
  const kmPerPixel = sample(x, y) || sample(state.width / 2, state.height / 2);
  if (!(kmPerPixel > 0)) return;
  const roughStep = Math.max(.001, 14 * kmPerPixel);
  const power = 10 ** Math.floor(Math.log10(roughStep));
  const step = (roughStep >= 5 * power ? 5 : roughStep >= 2 * power ? 2 : 1) * power;
  const km = Math.max(step, Math.floor(Math.max(1, box.w - 22) * kmPerPixel / step) * step);
  if (km >= 1) {
    const digits = km >= 100 ? 0 : km >= 10 ? 1 : 2;
    $('scale-label').textContent = `${km.toFixed(digits)} km`;
  } else {
    $('scale-label').textContent = `${Math.round(km * 1000)} m`;
  }
  $('scale-rule').style.width = `${Math.min(box.w - 20, km / kmPerPixel)}px`;
}

/* ── layers and data ────────────────────────────────────────────────────── */

function layerColour(layer) {
  if (layer.id === 'base') return '#d9c9a3';
  if (layer.id === 'graticule') return '#7aa2f7';
  return LAYER_COLORS[layer.id] || '#b9bec9';
}

function buildLayerList(payload) {
  state.layers = payload;
  state.active.clear();
  state.emphasis.clear();
  buildClassChips(payload);
  updateLayerHint();
  render();
  refreshFeatures();
}

/** One class's public state: hidden, shown, or emphasized. */
function classState(key) {
  if (state.emphasis.has(key)) return 'emphasis';
  return state.active.has(key) ? 'on' : 'off';
}

/** Paint one chip from the state sets. */
function paintClassChip(chip, key) {
  const mode = classState(key);
  chip.dataset.on = String(mode !== 'off');
  chip.dataset.state = mode;
  chip.setAttribute('aria-pressed', String(mode !== 'off'));
  chip.setAttribute('aria-label', chip.title + (mode === 'emphasis' ? '，强调' : ''));
  const input = chip.querySelector('input');
  if (input) input.checked = mode !== 'off';
}

/** 关 → 开 → 强调 → 关.  Emphasis means "show this class above everything,
 *  and highlight every feature in it"; the features themselves are still
 *  collision-checked, so emphasizing a class does not turn the map into a
 *  pile of overlapping names. */
function cycleClassState(key) {
  const mode = classState(key);
  if (mode === 'off') {
    state.active.add(key);
    state.emphasis.delete(key);
  } else if (mode === 'on') {
    state.active.add(key);
    state.emphasis.add(key);
  } else {
    state.active.delete(key);
    state.emphasis.delete(key);
  }
}

/** The class switches in the annotation panel. */
function buildClassChips(payload) {
  const host = $('label-classes');
  if (!host) return;
  host.innerHTML = '';
  for (const layer of payload.layers || []) {
    if (layer.type !== 'features') continue;
    if (!(layer.id in state.density)) {
      state.density[layer.id] = Number($('label-density')?.value ?? 1);
    }
    const chip = document.createElement('label');
    chip.className = 'cls-chip';
    chip.tabIndex = 0;
    chip.setAttribute('role', 'button');
    chip.title = `${layerLabel(layer)}${layer.count !== undefined
      ? ` · ${layer.count} 个` : ''}`;
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(layer.default);
    input.dataset.layer = layer.id;
    if (input.checked) state.active.add(layer.id);
    const swatch = document.createElement('i');
    swatch.style.background = layerColour(layer);
    const text = document.createElement('span');
    text.textContent = layerLabel(layer);
    chip.appendChild(input);
    chip.appendChild(swatch);
    chip.appendChild(text);
    if (layer.count !== undefined) {
      const count = document.createElement('small');
      count.textContent = layer.count.toLocaleString();
      chip.appendChild(count);
    }
    paintClassChip(chip, layer.id);
    // Three states, one click apart: 关 → 开 → 强调 → 关.  The checkbox is
    // kept for settings/reset code and assistive technology; the visible
    // click is the state machine, and preventDefault stops the label from
    // toggling the hidden box to a second truth.
    input.addEventListener('change', () => {
      if (input.checked) state.active.add(layer.id);
      else {
        state.active.delete(layer.id);
        state.emphasis.delete(layer.id);
      }
      paintClassChip(chip, layer.id);
      updateLayerHint();
      scheduleFeatures();
      render();
    });
    const advance = (event) => {
      if (event.target === input) return;
      event.preventDefault();
      cycleClassState(layer.id);
      paintClassChip(chip, layer.id);
      updateLayerHint();
      scheduleFeatures();
      render();
    };
    chip.addEventListener('click', advance);
    chip.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') advance(event);
    });
    host.appendChild(chip);
  }
  updateLayerHint();
}

function updateLayerHint() {
  const layers = (state.layers?.layers || []).filter(layer => layer.type === 'features');
  const count = layers.filter(layer => state.active.has(layer.id)).length;
  $('class-count').textContent = `已选 ${count} / ${layers.length}`;
}

function refreshCraterCaptions() {
  labelPlacements = null;
  if (state.selected?.class === 'crater') {
    const title = $('selection-info').querySelector('h3');
    if (title) title.textContent = featureName(state.selected);
  }
  render();
}

function refreshLayerLanguage() {
  // New names need a new layout, even though the selection itself is unchanged.
  labelPlacements = null;
  for (const input of document.querySelectorAll('#label-classes input[data-layer]')) {
    const layer = (state.layers && state.layers.layers || [])
      .find((item) => item.id === input.dataset.layer);
    if (!layer) continue;
    const chip = input.closest('.cls-chip');
    if (!chip) continue;
    const text = chip.querySelector('span');
    if (text) text.textContent = layerLabel(layer);
    chip.title = `${layerLabel(layer)}${layer.count !== undefined
      ? ` · ${layer.count} 个` : ''}`;
    paintClassChip(chip, layer.id);
  }
  if (state.selected) selectFeature(state.selected, !$('map-window-info').hidden);
  else render();
}

function setAllLayers(on) {
  state.emphasis.clear();
  for (const input of document.querySelectorAll('#label-classes input[data-layer]')) {
    input.checked = on;
    if (on) state.active.add(input.dataset.layer);
    else state.active.delete(input.dataset.layer);
    const chip = input.closest('.cls-chip');
    if (chip) paintClassChip(chip, input.dataset.layer);
  }
  updateLayerHint();
  scheduleFeatures();
  render();
}

async function loadLayers() {
  const response = await fetch('/api/map/layers');
  if (!response.ok) throw new Error(await response.text());
  buildLayerList(await response.json());
}

async function loadHealth() {
  const response = await fetch('/api/map/health');
  if (!response.ok) throw new Error(await response.text());
  state.health = await response.json();
  const health = state.health;
  if ($('map-version') && health.version) {
    $('map-version').textContent = String(health.version);
  }
  $('fact-features').textContent = health.feature_count.toLocaleString();
  $('source-label').textContent = 'SLDEM2015 + LOLA · DE440s';
}

/* ── search ─────────────────────────────────────────────────────────────── */

let searchTimer = null;
let searchRevision = 0;

function dismissSearch() {
  clearTimeout(searchTimer);
  searchRevision++;
  $('search-results').hidden = true;
}

function renderSearchResults(results) {
  const box = $('search-results');
  box.innerHTML = '';
  if (!results.length) {
    box.hidden = true;
    return;
  }
  for (const row of results) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'search-result';
    const left = document.createElement('b');
    left.textContent = searchName(row);
    const right = document.createElement('small');
    const rowLayer = (state.layers && state.layers.layers || [])
      .find((item) => item.id === row.class);
    right.textContent = `${rowLayer ? layerLabel(rowLayer) : row.class} · `
      + formatCoord(row.lon, row.lat);
    item.appendChild(left);
    item.appendChild(right);
    const choose = () => {
      dismissSearch();
      $('search-input').value = searchName(row);
      $('search-input').focus({preventScroll: true});
      focusFeature(row);
    };
    item.addEventListener('click', choose);
    item.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp', 'Escape'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') dismissSearch();
      const next = event.key === 'ArrowDown' ? item.nextElementSibling :
        event.key === 'ArrowUp' ? item.previousElementSibling : null;
      (next || $('search-input')).focus();
    });
    box.appendChild(item);
  }
  box.hidden = false;
}

async function runSearch(event) {
  if (event) event.preventDefault();
  dismissSearch();
  const revision = searchRevision;
  // A chosen result is written as "中文（English）"; searching again should use
  // the Chinese half rather than the display form.
  const raw = $('search-input').value.trim();
  const text = raw.replace(/（[^）]*）$/, '').trim() || raw;
  if (!text) return;
  try {
    // The catalogue indexes [哈得来坑]C坑; allow the displayed [哈得来] C too.
    const query = text.replace(/^\[([^\]]+?)坑?\]\s*([A-Za-z]{1,2})坑?$/, '[$1坑]$2坑');
    const response = await fetch('/api/map/search?q=' + encodeURIComponent(query));
    if (!response.ok) throw new Error(await response.text());
    const payload = await response.json();
    if (revision !== searchRevision) return;
    renderSearchResults(payload.results || []);
    if (!(payload.results || []).length) setStatus('没有匹配的地名');
  } catch (error) {
    if (revision === searchRevision) setStatus('搜索失败：' + String(error.message || error));
  }
}

/* ── manual anchors ────────────────────────────────────────────────────────
 *
 * Shift-click drops a numbered anchor.  In measurement mode the tool owns
 * Shift-drag, so the manual anchor steps aside.  The
 * caption is the reader's: double-click renames it, dragging moves it.  The
 * anchors are stored by lon/lat, so they stay on the ground through pans and
 * projection changes.
 */
const MANUAL_COLOUR = '#ff5a52';
const MANUAL_LIMIT = 10;

function markStrokeWidth(mark) {
  return mark.strokeWidth ?? Math.min(6, Math.max(1.4, Math.round((mark.size || labelFontPx()) * 2.2) / 10));
}

function drawManualMarks() {
  state.manualLayout = [];
  if (!state.labels || !state.manualMarks.length) return;
  const autoSize = labelFontPx();
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const mark of state.manualMarks) {
    if (!Number.isFinite(mark.lon) || !Number.isFinite(mark.lat)) continue;
    const point = lonlatToScreen(mark.lon, mark.lat);
    if (point.visible === false) continue;
    if (!insideScreen(point, 40)) continue;
    const fontPx = mark.size || autoSize;
    ctx.font = `${mark.bold ? 'bold ' : ''}${fontPx}px ${mark.face || 'system-ui'}, sans-serif`;
    const radius = Math.max(2.2, fontPx * 0.15);
    const width = Math.max(fontPx * 1.4, ctx.measureText(mark.text).width) + 7;
    const height = fontPx * 1.35;
    let labelX = point.x + radius + 5;
    const drag = state.manualDrag?.id === mark.id ? state.manualDrag : null;
    if (drag ? drag.leftSide : labelX + width > state.width - 2) {
      labelX = point.x - radius - 5 - width;
    }
    labelX = Math.max(2, Math.min(state.width - width - 2, labelX));
    let labelY = point.y - height / 2;
    labelY = Math.max(2, Math.min(state.height - height - 2, labelY));
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = mark.color || MANUAL_COLOUR;
    ctx.fill();
    if (mark === state.selectedMark && !state.fullscreen) {
      ctx.strokeStyle = '#ffda85';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    }
    const markerStroke = Number(state.markerStrokeWidth) || 0;
    if (markerStroke >= 0.6) {
      ctx.lineWidth = markerStroke;
      ctx.strokeStyle = state.markerStroke || '#030509';
      ctx.stroke();
    }
    const stroke = markStrokeWidth(mark);
    if (stroke > 0) {
      ctx.lineWidth = stroke;
      ctx.strokeStyle = mark.stroke || '#0c0e14';
      ctx.lineJoin = 'round';
      ctx.strokeText(mark.text, labelX + 3, labelY + height / 2);
    }
    ctx.fillStyle = mark.color || MANUAL_COLOUR;
    ctx.fillText(mark.text, labelX + 3, labelY + height / 2);
    state.manualLayout.push({
      mark, x: point.x, y: point.y, radius,
      left: labelX, top: labelY, right: labelX + width, bottom: labelY + height,
    });
  }
  ctx.restore();
}

function onMarkText(item, x, y) {
  return x >= item.left && x <= item.right && y >= item.top - 2 && y <= item.bottom + 2
    && Math.hypot(x - item.x, y - item.y) > item.radius + 4;
}

function manualAt(sx, sy) {
  for (let index = state.manualLayout.length - 1; index >= 0; index -= 1) {
    const item = state.manualLayout[index];
    if (Math.hypot(sx - item.x, sy - item.y) <= item.radius + 5) return item;
    if (sx >= item.left - 2 && sx <= item.right + 2
        && sy >= item.top - 2 && sy <= item.bottom + 2) return item;
  }
  return null;
}

function addManualMarkAt(geo) {
  if (!state.labels) {
    setStatus('先打开月面地貌标注，再添加手动标记', 'error');
    return null;
  }
  if (!geo) {
    setStatus('这里不在月面上，取不到经纬度', 'error');
    return null;
  }
  if (state.manualMarks.length >= MANUAL_LIMIT) {
    setStatus(`手动标记最多 ${MANUAL_LIMIT} 个`, 'error');
    return null;
  }
  const used = new Set(state.manualMarks.map((mark) => mark.number));
  let number = 1;
  while (used.has(number)) number += 1;
  state.manualSeq += 1;
  const mark = {
    id: state.manualSeq, number, lon: geo.lon, lat: geo.lat,
    text: `标记点${number}`,
  };
  state.manualMarks.push(mark);
  updateManualCount();
  selectManualMark(mark);
  setStatus(`已添加手动标记：${formatCoord(mark.lon, mark.lat)}`);
  return mark;
}

function updateManualCount() {
  const button = $('manual-clear');
  const count = state.manualMarks.length;
  const clear = $('manual-clear-right');
  clear.hidden = !count;
  clear.disabled = button.disabled = !count;
  clear.title = `清除全部手动标记（${count}）`;
  button.title = `清空手动标记（${count}/${MANUAL_LIMIT}） · Shift + 点击添加，拖动文字移动，双击编辑`;
}

function clearManualMarks() {
  if (!state.manualMarks.length) {
    setStatus('还没有手动标记');
    return;
  }
  const count = state.manualMarks.length;
  if (state.selectedMark) selectFeature(null);
  state.manualMarks = [];
  state.manualSeq = 0;
  updateManualCount();
  render();
  setStatus(`已清空 ${count} 个手动标记`);
}

function selectManualMark(mark) {
  clearSearchTarget();
  state.selected = null;
  clearFamily();
  state.selectedMark = mark;
  const panel = $('selection-info');
  panel.className = 'selection-info';
  panel.innerHTML = '';
  const name = document.createElement('h3');
  name.textContent = mark.text;
  const heading = document.createElement('div');
  heading.className = 'mark-heading';
  heading.appendChild(name);
  panel.appendChild(heading);
  const facts = document.createElement('dl');
  for (const [label, value] of [
    ['类型', '手动标记'], ['坐标', formatCoord(mark.lon, mark.lat)],
    ['字体', ({serif: '衬线', monospace: '等宽'})[mark.face] || '无衬线'],
    ['字号', (mark.size ? mark.size + ' px' : '自动') + (mark.bold ? ' · 粗体' : '')],
    ['颜色', mark.color || MANUAL_COLOUR],
    ['描边', markStrokeWidth(mark) ? `${mark.stroke || '#0c0e14'} · ${markStrokeWidth(mark)} px` : '关闭'],
  ]) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    facts.appendChild(dt);
    facts.appendChild(dd);
  }
  panel.appendChild(facts);
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.textContent = '编辑标记';
  edit.addEventListener('click', () => editManualMark(mark));
  heading.appendChild(edit);
  wideUI.selection(mark);
  render();
}

function editManualMark(mark) {
  selectManualMark(mark);
  $('mark-text').value = mark.text;
  $('mark-face').value = mark.face || 'sans-serif';
  $('mark-size').value = mark.size || '';
  $('mark-color').value = mark.color || MANUAL_COLOUR;
  $('mark-bold').checked = !!mark.bold;
  $('mark-stroke').value = mark.stroke || '#0c0e14';
  $('mark-stroke-width').value = markStrokeWidth(mark);
  $('mark-editor').showModal();
  $('mark-text').select();
}

function wireMarkEditor() {
  $('mark-cancel').addEventListener('click', () => $('mark-editor').close());
  $('mark-form').addEventListener('submit', event => {
    event.preventDefault();
    const mark = state.selectedMark;
    const text = $('mark-text').value.trim();
    if (!text || !mark) {
      $('mark-text').select();
      return;
    }
    Object.assign(mark, {
      text, size: Number($('mark-size').value), face: $('mark-face').value,
      color: $('mark-color').value, bold: $('mark-bold').checked,
      stroke: $('mark-stroke').value, strokeWidth: $('mark-stroke-width').valueAsNumber,
    });
    $('mark-editor').close();
    selectManualMark(mark);
  });
}

/* ── interaction ────────────────────────────────────────────────────────── */

function stagePoint(event) {
  const rect = stage.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

let interactionTimer = null;

/** A drag or a wheel burst: paint the moving base at reduced resolution. */
function beginInteraction() {
  state.interacting = true;
  if (interactionTimer) {
    clearTimeout(interactionTimer);
    interactionTimer = null;
  }
}

/** After the last wheel event, sharpen once the camera has settled. */
function endInteractionSoon(delay) {
  if (interactionTimer) clearTimeout(interactionTimer);
  interactionTimer = setTimeout(() => {
    interactionTimer = null;
    if (state.drag || state.manualDrag) return;
    state.interacting = false;
    render();
  }, delay === undefined ? 180 : delay);
}

function endInteraction() {
  if (interactionTimer) {
    clearTimeout(interactionTimer);
    interactionTimer = null;
  }
  state.interacting = false;
}

/** Start a pan drag on the map.  Shared by the left button and by the middle
 *  button, which pans even while the measuring tool owns the left one. */
function beginStagePan(event, clearOnClick = false) {
  beginInteraction();
  state.drag = {
    x: event.clientX, y: event.clientY,
    lon: state.centerLon, lat: state.centerLat, disc:{...state.disc},
    pointerId: event.pointerId, clearOnClick,
  };
  stage.classList.add('dragging');
  stage.style.cursor = 'grabbing';
  stage.setPointerCapture(event.pointerId);
  event.preventDefault();
}

stage.addEventListener('pointerdown', (event) => {
  if (!event.target?.closest?.('#scale-bar')) $('scale-close').hidden = true;
  if (event.target && event.target.closest
      && event.target.closest('button')) return;
  const point = stagePoint(event);
  // The middle button pans even while 测量 is armed: a reader who is measuring
  // can still move the map without putting the tool away.
  if (event.button === 1) {
    beginStagePan(event);
    return;
  }
  if (event.button !== 0) return;
  if (state.fullscreen) {
    const blank = !!state.selected && !manualAt(point.x, point.y) && !featureAt(point.x, point.y);
    beginStagePan(event, blank);
    return;
  }
  // 测量工具 owns the left button while it is armed: a drag draws, a press on
  // the line or a handle moves it, and Shift-drag draws a circle.
  if (measure.on && measureDown(event, point)) {
    stage.setPointerCapture(event.pointerId);
    stage.classList.add('measuring');
    event.preventDefault();
    return;
  }
  const textHit = selectedTextHit(point.x, point.y);
  if (textHit && beginTextDrag(event, textHit)) {
    event.preventDefault();
    return;
  }
  if (event.shiftKey) {
    addManualMarkAt(screenToLonLat(point.x, point.y));
    event.preventDefault();
    return;
  }
  const manual = manualAt(point.x, point.y);
  if (manual) {
    selectManualMark(manual.mark);
    if (onMarkText(manual, point.x, point.y)) {
      beginInteraction();
      state.manualDrag = {
        id: manual.mark.id, pointerId: event.pointerId, x: point.x, y: point.y,
        dx: manual.x - point.x, dy: manual.y - point.y, leftSide: manual.left < manual.x,
      };
      stage.style.cursor = 'grabbing';
      stage.setPointerCapture(event.pointerId);
    }
    setStatus(`${manual.mark.text}：${formatCoord(manual.mark.lon, manual.mark.lat)}`);
    event.preventDefault();
    return;
  }
  const hit = featureAt(point.x, point.y);
  if (hit) {
    selectFeature(hit);
    event.preventDefault();
    return;
  }
  // An empty press may still turn into a pan. Only clear on release.
  beginStagePan(event, !!(state.selected || state.selectedMark) && !measure.on);
});

stage.addEventListener('pointermove', (event) => {
  const point = stagePoint(event);
  const geo = screenToLonLat(point.x, point.y);
  if (!geo) {
    state.pointer=null;
  }
  if (state.textDrag) {
    textDragMove(event);
    event.preventDefault();
    return;
  }
  // A pan drag outranks the measuring tool: the middle button can start one
  // while 测量 is armed, and the picture has to follow it.
  if (state.drag && !state.manualDrag) {
    if (event.pointerId !== state.drag.pointerId) return;
    if (geo) updatePositionReadout(geo.lon, geo.lat, point);
    const dx = event.clientX - state.drag.x;
    const dy = event.clientY - state.drag.y;
    if (state.drag.clearOnClick) {
      if (Math.hypot(dx, dy) < 3) return;
      state.drag.clearOnClick = false;
    }
    if (onDisc()) {
      state.disc.x=state.drag.disc.x-dx/discRadius();
      state.disc.y=state.drag.disc.y-dy/discRadius();
    } else {
      state.centerLon=state.drag.lon-dx/ppd();
      state.centerLat=latitude(ordinate(state.drag.lat)+dy/ppd());
    }
    clampCenter();
    renderSoon(true);
    scheduleFeatures();
    scheduleViewSave();
    event.preventDefault();
    return;
  }
  if (measure.on) {
    if (measure.drag) {
      measureMove(point);
      if (geo) updatePositionReadout(geo.lon, geo.lat, point);
      render();
      event.preventDefault();
      return;
    }
    stage.style.cursor = measureHitTest(point.x, point.y) ? 'move' : 'crosshair';
    if (geo) updatePositionReadout(geo.lon, geo.lat, point);
    return;
  }
  if (state.manualDrag) {
    const drag = state.manualDrag;
    if (drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.hypot(point.x - drag.x, point.y - drag.y) < 3) return;
    drag.moved = true;
    const anchor = {x: point.x + drag.dx, y: point.y + drag.dy};
    const location = screenToLonLat(anchor.x, anchor.y);
    if (location && insideScreen(anchor, 0)) {
      const mark = state.manualMarks.find((item) => item.id === drag.id);
      if (mark) {
        mark.lon = location.lon;
        mark.lat = location.lat;
        updatePositionReadout(location.lon, location.lat, anchor);
        renderSoon();
        setStatus(`${mark.text}：${formatCoord(mark.lon, mark.lat)}`);
      }
    }
    event.preventDefault();
    return;
  }
  if (geo) updatePositionReadout(geo.lon, geo.lat, point);
  const manual = !state.fullscreen && manualAt(point.x, point.y);
  if (manual) {
    stage.style.cursor = onMarkText(manual, point.x, point.y) ? 'grab' : 'pointer';
    return;
  }
  stage.style.cursor = featureAt(point.x, point.y) ? 'pointer' : '';
});

function endDrag(event) {
  if (state.textDrag) {
    state.textDrag = null;
    stage.style.cursor = measure.on ? 'crosshair' : '';
    if (event && event.pointerId !== undefined) {
      try { stage.releasePointerCapture(event.pointerId); } catch (error) { /* noop */ }
    }
    flushRender();
    return;
  }
  if (measure.drag) {
    measureUp();
    stage.classList.remove('measuring');
    if (event && event.pointerId !== undefined) {
      try { stage.releasePointerCapture(event.pointerId); } catch (error) { /* noop */ }
    }
    flushRender();
    return;
  }
  if (state.manualDrag) {
    if (event?.pointerId != null && state.manualDrag.pointerId !== event.pointerId) return;
    stage.style.cursor = '';
    const moved = state.manualDrag.moved;
    state.manualDrag = null;
    if (moved && state.selectedMark) selectManualMark(state.selectedMark);
    endInteraction();
    if (event && event.pointerId !== undefined) {
      try { stage.releasePointerCapture(event.pointerId); } catch (error) { /* noop */ }
    }
    flushRender();
    return;
  }
  const drag = state.drag;
  if (!drag || event.pointerId !== drag.pointerId) return;
  state.drag = null;
  endInteraction();
  stage.classList.remove('dragging');
  // The measuring tool owns the inline cursor; put it back after a pan.
  stage.style.cursor = measure.on ? 'crosshair' : '';
  if (event && event.pointerId !== undefined) {
    try { stage.releasePointerCapture(event.pointerId); } catch (error) { /* noop */ }
  }
  if (drag.clearOnClick && event.type === 'pointerup' && event.button === 0
      && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 3) {
    selectFeature(null);
    return;
  }
  flushRender();
  scheduleFeatures();
}

stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);
stage.addEventListener('pointerleave', () => {
});

stage.addEventListener('dblclick', (event) => {
  if (state.fullscreen) {
    setMapFullscreen(false);
    return;
  }
  const point = stagePoint(event);
  const manual = manualAt(point.x, point.y);
  if (manual) {
    editManualMark(manual.mark);
    return;
  }
  const feature = featureAt(point.x, point.y);
  if (!feature) return;
  const text = `${featureName(feature)}　${formatCoord(feature.lon, feature.lat)}`;
  if (!navigator.clipboard || !navigator.clipboard.writeText) {
    setStatus('剪贴板不可用', 'error');
    return;
  }
  navigator.clipboard.writeText(text)
    .then(() => setStatus(`已复制：${text}`))
    .catch(() => setStatus('复制失败', 'error'));
});

stage.addEventListener('wheel', (event) => {
  event.preventDefault();
  const point = stagePoint(event);
  beginInteraction();
  zoomBy(Math.exp(-event.deltaY * 0.0016), point, true);
  endInteractionSoon();
}, { passive: false });

/* ── view persistence and share links ───────────────────────────────────── */

/** The current view as the hash a shared link carries. */
function mapViewHash() {
  if (onDisc()) return `#${state.centerLon.toFixed(5)},${state.centerLat.toFixed(5)},${Math.floor(viewZoom())},1,${state.projection},${state.disc.k.toFixed(4)}`;
  return `#${state.centerLon.toFixed(4)},${state.centerLat.toFixed(4)},`
    + `${state.zoom},${state.scale.toFixed(3)}` + (mercator()?',mercator':'');
}

/** Remember the view without touching the address bar.
 *
 * Writing ``history.replaceState`` on every pan and wheel tick is what filled
 * a Windows browser's history with one entry per gesture.  The view now lives
 * in local storage; the URL only changes when the reader asks for a link.
 */
function scheduleViewSave() {
  if (state.hashTimer) clearTimeout(state.hashTimer);
  state.hashTimer = setTimeout(saveViewState, 350);
}

function saveViewState() {
  state.hashTimer = null;
  rememberDisc();
  if (!state.health || (onDisc() ? !state.plate.remote : !atlasAvailable || localAtlas)) return;
  try {
    const key='lunarmap-static-view';
    const value=mapViewHash().slice(1);
    if (!onDisc()) window.localStorage.setItem(key+'-flat',value);
    window.localStorage.setItem(key,value+(onDisc()?','+state.plate.id:''));
  } catch (error) { /* private mode or a locked-down host */ }
}

function readSavedView() {
  let raw = '';
  try {
    raw = window.localStorage.getItem('lunarmap-static-view') || '';
  } catch (error) {
    return false;
  }
  if (isDiscMode(raw.split(',')[4])) {
    try {applyViewHash(window.localStorage.getItem('lunarmap-static-view-flat'))} catch {}
  }
  return applyViewHash(raw);
}

/** Copy the current view into the address bar over the existing entry, then
 *  put the whole URL on the clipboard. */
function copyMapLink() {
  const hash = mapViewHash()+(onDisc() && state.plate.remote ? ','+state.plate.id : '');
  try {
    history.replaceState(null, '', hash);
  } catch (error) { /* file:// or a locked-down host */ }
  const current = String((window.location && window.location.href) || '');
  const url = current ? current.split('#')[0] + hash : hash;
  const done = () => setStatus('已复制当前视角链接');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(done).catch(() => {
      setStatus('链接：' + url);
    });
  } else {
    setStatus('链接：' + url);
  }
}

function applyViewHash(raw) {
  const parts = String(raw || '').replace(/^#/, '').split(',');
  if (parts.length < 3) return false;
  const lon = Number(parts[0]);
  const lat = Number(parts[1]);
  const zoom = Number(parts[2]);
  const scale = Number(parts[3]);
  if (![lon, lat, zoom].every(Number.isFinite)) return false;
  if (isDiscMode(parts[4]) && Math.abs(lat)<=90 && onHemisphere(lon,lat,discCenter(parts[4]))) {
    state.pendingCenter=discCenter(parts[4]);
    state.pendingDisc={...discPoint(lon,lat,state.pendingCenter),k:clamp(Number(parts[5])||1,.01,512)};
    state.pendingPlateId=parts[6] || '';
    return true;
  }
  state.projection=parts[4]==='mercator' ? 'mercator' : 'equirect';
  $('projection').value=state.projection;
  state.centerLon = clamp(lon, -180, 180);
  state.centerLat = clamp(lat, -90, 90);
  state.zoom = clamp(Math.round(zoom), MIN_ZOOM, MAX_ZOOM);
  if (Number.isFinite(scale) && scale > 0) state.scale = clamp(scale, 0.18, 16);
  return true;
}

function readHash() {
  return applyViewHash(window.location && window.location.hash);
}

/* ── wiring ─────────────────────────────────────────────────────────────── */

/** The geometric-overlay switches, read once and then kept in state. */
function readMarks() {
  const read = (id, fallback) => {
    const input = $(id);
    return input ? input.checked : fallback;
  };
  state.marks = {
    terminator: read('mark-terminator', true),
    poles: read('mark-poles', true),
    equator: read('mark-equator', true),
    subsolar: read('mark-subsolar', true),
    libration: read('mark-libration', true),
    graticule: read('mark-graticule', true),
  };
}

function syncMarkChips() {
  for (const input of document.querySelectorAll('.mark-chip input')) {
    const chip = input.closest('.mark-chip');
    if (chip) chip.dataset.on = String(input.checked);
  }
  $('graticule-spacing').disabled = !state.marks.graticule;
  const marks = Object.values(state.marks);
  $('mark-count').textContent = `已选 ${marks.filter(Boolean).length} / ${marks.length}`;
  $('marks-all').textContent = marks.every(Boolean) ? '全不选' : '全选';
}

/** Re-ask the light with a short delay: dragging a number is one request. */
let lightingTimer = null;
function applyLightingSoon(immediate) {
  wideUI.summary?.();
  if (lightingTimer) clearTimeout(lightingTimer);
  const run = () => {
    lightingTimer = null;
    loadLighting().catch((error) => {
      setStatus('星历计算失败：' + String(error.message || error));
    });
  };
  if (immediate) run();
  else lightingTimer = setTimeout(run, 220);
}

/** Move the instant by one step of the nudge ladder (-1d, +15m, …). */
function nudgeLighting(step) {
  const match = /^([+-])(\d+)([mhdw])$/.exec(String(step));
  if (!match) return;
  const when = lightingWhen();
  if (!when) return;
  const unit = match[3] === 'm' ? 60
    : match[3] === 'h' ? 3600
      : match[3] === 'd' ? 86400 : 604800;
  const delta = Number(match[2]) * (match[1] === '-' ? -1 : 1) * unit * 1000;
  const local = new Date(Date.parse(when) + delta + lightZoneOffset() * 3600 * 1000);
  if (local.getUTCFullYear()<2000 || local.getUTCFullYear()>2050) {
    setStatus('观测时间支持 2000–2050 年');
    return;
  }
  const pad = (n) => String(n).padStart(2, '0');
  $('light-when').value = `${local.getUTCFullYear()}-`
    + `${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`
    + `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
  applyLightingSoon(true);
}

const annotationModes = ['map-style-open', 'map-classes-open', 'map-geometry-open'];
let previousPanes = null;
const annotationSlots = new WeakMap();

function setMapDisclosure(button, open) {
  const panel = $(button.getAttribute('aria-controls'));
  // Detached panes can be outside the toolbar. Hide and restore them with it,
  // including when measurement, fullscreen or a narrow drawer closes the bar.
  if (panel.id === 'annot-detail' && panel.hidden === open) {
    if (open) {
      previousPanes ??= annotationModes.filter(id => id !== 'map-geometry-open');
      for (const id of previousPanes) setMapDisclosure($(id), true);
    } else {
      previousPanes = annotationModes.filter(id => $(id).getAttribute('aria-expanded') === 'true');
      for (const id of previousPanes) setMapDisclosure($(id), false);
    }
  }
  if (!open && document.activeElement && panel.contains(document.activeElement)) button.focus();
  panel.hidden = !open;
  const slot = annotationSlots.get(panel);
  if (slot) slot.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (button.dataset.windowLabel) {
    const label = (open ? '折叠' : '展开') + button.dataset.windowLabel;
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}

function wireMapWindows(shell, columns, resetColumns) {
  const layer = $('map-window-layer');
  const items = Array.from(document.querySelectorAll('[data-map-window]'), (panel) => {
    const column = columns.find(({side}) => side === panel.dataset.mapWindow);
    const fold = column.trigger || $(panel.id + '-fold');
    if (!column.trigger) fold.dataset.windowLabel ||= panel.getAttribute('aria-label');
    return {
      panel, column, fold,
      expanded: fold.getAttribute('aria-expanded') === 'true',
    };
  });
  let gesture = null;
  let topWindow = 0;
  wideUI.raise = panel => { panel.style.zIndex = String(++topWindow); };

  const place = (panel, x, y) => {
    const maxX = Math.max(6, layer.clientWidth - panel.offsetWidth - 6);
    const limit = panel.classList.contains('wide-panel') ? wideUI.limit : layer.clientHeight - 6;
    const maxY = Math.max(6, limit - panel.offsetHeight);
    panel.style.left = `${Math.round(clamp(x, 6, maxX))}px`;
    const minY = panel.classList.contains('wide-panel') ? wideUI.top : 6;
    panel.style.top = Math.round(clamp(y, Math.min(minY, maxY), maxY)) + 'px';
  };
  const fit = (panel) => {
    if (panel.parentElement === layer && layer.clientWidth && panel.style.left && !panel.hidden) {
      place(panel, parseFloat(panel.style.left), parseFloat(panel.style.top));
    }
  };
  wideUI.fit = fit;
  const dock = (item, before, resetOrder = false) => {
    const {panel, column} = item;
    const slot = annotationSlots.get(panel);
    const sibling = before && before.parentElement === column.panel ? before : null;
    column.panel.insertBefore(panel, resetOrder ? null : slot || sibling);
    if (slot) {
      slot.remove();
      annotationSlots.delete(panel);
    }
    for (const property of ['left', 'top', 'width', 'height', 'z-index']) panel.style.removeProperty(property);
  };

  for (const [index, item] of items.entries()) {
    const {panel, column, fold} = item;
    $(panel.id + '-reset').addEventListener('click', (event) => {
      if (gesture) return;
      const next = items.slice(index + 1).find(({panel: sibling}) => sibling.parentElement === column.panel);
      dock(item, next?.panel);
      if (!column.trigger && !fold.closest('#sky-tools')) setMapDisclosure(fold, item.expanded);
      event.currentTarget?.focus({preventScroll: true});
      panel.scrollIntoView({block: 'nearest'});
    });
    panel.addEventListener('pointerdown', () => {
      if (panel.parentElement === layer) panel.style.zIndex = String(++topWindow);
    }, {capture: true});
    const begin = (event, edge = '') => {
      if (panel.classList.contains('wide-pinned') || gesture || event.button !== 0 || event.target.closest('button, label, input, select')) return;
      const box = panel.getBoundingClientRect();
      const origin = layer.getBoundingClientRect();
      gesture = {
        item, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
        left: box.left - origin.left, top: box.top - origin.top, width: box.width,
        edge, height: box.height, oldWidth: panel.style.width, oldHeight: panel.style.height,
        wasFloating: panel.parentElement === layer, next: panel.nextElementSibling,
        moved: false, overDock: false,
      };
      shell.setPointerCapture(event.pointerId);
      event.preventDefault();
    };
    $(panel.id + '-head').addEventListener('pointerdown', event => begin(event));
    panel.querySelector('.map-window-resize')?.addEventListener('pointerdown', event => begin(event, 'se'));
    if (panel.classList.contains('annotation-pane')) {
      for (const edge of ['n', 's', 'w', 'e', 'ne', 'nw', 'se', 'sw']) {
        const handle = document.createElement('span');
        handle.className = 'annotation-edge';
        handle.dataset.edge = edge;
        handle.setAttribute('aria-hidden', 'true');
        handle.addEventListener('pointerdown', event => begin(event, edge));
        panel.appendChild(handle);
      }
    }
  }

  shell.addEventListener('pointermove', (event) => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const {item, startX, startY, left, top, width} = gesture;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const {panel, column} = item;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      gesture.moved = true;
      if (!gesture.wasFloating) {
        // Keep adjacent panes from sliding under the one being resized.
        if (gesture.edge && panel.classList.contains('annotation-pane')) {
          const slot = document.createElement('div');
          slot.style.width = width + 'px';
          slot.style.height = gesture.height + 'px';
          slot.style.maxWidth = '100%';
          column.panel.insertBefore(slot, panel);
          annotationSlots.set(panel, slot);
        }
        layer.appendChild(panel);
        panel.style.width = `${width}px`;
      }
      panel.style.zIndex = String(++topWindow);
      panel.classList.add('map-window-moving');
    }
    const {edge, height} = gesture;
    if (edge) {
      // Constrain the moving sides, keeping the opposite sides fixed.
      const right = left + width, bottom = top + height;
      const x = edge.includes('w') ? clamp(left + dx, 6, right - 206) : left;
      const y = edge.includes('n') ? clamp(top + dy, 6, bottom - 115) : top;
      const x2 = edge.includes('e') ? clamp(right + dx, x + 206, layer.clientWidth - 6) : right;
      const y2 = edge.includes('s') ? clamp(bottom + dy, y + 115, layer.clientHeight - 6) : bottom;
      panel.style.width = Math.round(x2 - x) + 'px';
      panel.style.height = Math.round(y2 - y) + 'px';
      place(panel, x, y);
      return;
    }
    const home = column.panel.getBoundingClientRect();
    gesture.overDock = !column.free && !column.panel.hidden && event.clientX >= home.left && event.clientX <= home.right
      && event.clientY >= home.top && event.clientY <= home.bottom;
    column.panel.classList.toggle('map-drop-target', gesture.overDock);
    place(panel, left + dx, top + dy);
  });
  const finish = (event) => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const {item, moved, overDock, wasFloating, left, top, next, oldWidth, oldHeight} = gesture;
    gesture = null;
    const {panel, column} = item;
    if (!moved) {
      if (event.type==='pointerup' && item.fold.closest('#sky-tools')) item.fold.click();
      return;
    }
    column.panel.classList.remove('map-drop-target');
    panel.classList.remove('map-window-moving');
    if (event.type !== 'pointerup') {
      if (!wasFloating) dock(item, next);
      panel.style.width = oldWidth;
      panel.style.height = oldHeight;
      if (wasFloating) place(panel, left, top);
    } else if (overDock) {
      const before = Array.from(column.panel.children).find((sibling) => {
        if (!sibling.dataset.mapWindow) return false;
        const bounds = sibling.getBoundingClientRect();
        return event.clientY < bounds.top + bounds.height / 2;
      });
      dock(item, before);
    }
  };
  $('map-layout-reset').addEventListener('click', () => {
    if (gesture) return;
    resetColumns();
    for (const item of items) {
      dock(item, null, true);
      setMapDisclosure(item.fold, item.expanded);
    }
    if ($('map-header').hidden) $('map-header-grip').click();
    setStatus('已恢复默认工作区布局');
  });
  shell.addEventListener('pointerup', finish);
  shell.addEventListener('lostpointercapture', finish);
  window.addEventListener('resize', () => items.forEach(({panel}) => fit(panel)));
  if (window.ResizeObserver) {
    const observer = new ResizeObserver((entries) => entries.forEach(({target}) => fit(target)));
    for (const {panel} of items) observer.observe(panel);
  }
}

function wireMapHeaderGrip() {
  const grip = $('map-header-grip');
  let drag = null;
  let dragged = false;
  const setOpen = (open) => {
    if (open === (grip.getAttribute('aria-expanded') === 'true')) return;
    if (!open) {
      dismissSearch();
      setMapDisclosure($('map-label-options-toggle'), false);
    }
    setMapDisclosure(grip, open);
    wideUI.headerChanged(open);
    const label = open ? '收起顶栏' : '展开顶栏';
    grip.setAttribute('aria-label', label);
    grip.title = (open ? '向上' : '向下') + '拖动或点击' + label + '及右下信息栏';
    if (!window.ResizeObserver) resizeCanvas();
  };
  grip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    dragged = false;
    drag = { id: event.pointerId, y: event.clientY };
    grip.setPointerCapture(event.pointerId);
    grip.classList.add('map-resizing');
  });
  const finish = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const distance = event.clientY - drag.y;
    drag = null;
    grip.classList.remove('map-resizing');
    if (event.type !== 'pointerup' || Math.abs(distance) < 20) return;
    dragged = true;
    setOpen(distance > 0);
  };
  grip.addEventListener('pointerup', finish);
  grip.addEventListener('pointercancel', finish);
  grip.addEventListener('lostpointercapture', finish);
  grip.addEventListener('click', (event) => {
    if (dragged && event.detail) return;
    setOpen(grip.getAttribute('aria-expanded') === 'false');
  });
}

function wireMapWorkspace() {
  wireMapHeaderGrip();
  const shell = $('map-shell');
  const annotation = $('map-label-options-toggle');
  const columns = ['left','right'].map(side => ({side, panel: $('map-window-layer'), free:true}));
  const modes = annotationModes.map($);
  const modeDocks = modes.map(mode => {
    const panel = $(mode.getAttribute('aria-controls'));
    mode.addEventListener('click', () => {
      setMapDisclosure(mode, panel.hidden);
      if (!panel.hidden) panel.scrollIntoView({block: 'nearest'});
    });
    $(panel.id + '-close').addEventListener('click', () => {
      setMapDisclosure(mode, false);
      mode.focus({preventScroll: true});
    });
    return {side: panel.dataset.mapWindow, panel: $('map-annotation-panes'), trigger: mode, free: true};
  });
  const closeOptions = () => {
    setMapDisclosure(annotation, false);
    annotation.focus({preventScroll: true});
  };
  $('annot-detail-fold').addEventListener('click', closeOptions);
  const showAnnotations = open => setMapDisclosure(annotation, open);
  annotation.addEventListener('click', () => showAnnotations($('annot-detail').hidden));
  $('labels-toggle').addEventListener('click', () => {
    if (state.labels && previousPanes === null) showAnnotations(true);
  });
  // Also works after the annotation panel has been dragged out of the header.
  shell.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || $('annot-detail').hidden ||
        event.target.closest('#search-form') || state.fullscreen) return;
    event.stopPropagation();
    const focused = event.target.closest('.annotation-pane');
    const active = focused && modes.find(mode => mode.getAttribute('aria-controls') === focused.id);
    if (active) {
      setMapDisclosure(active, false);
      active.focus({preventScroll: true});
    } else closeOptions();
  });
  $('map-measure').addEventListener('click', () => {
    if (measure.on) setMapDisclosure(annotation, false);
  });
  for (const button of document.querySelectorAll('[data-map-fold]')) {
    button.addEventListener('click', () => {
      if (!button.disabled) setMapDisclosure(button, button.getAttribute('aria-expanded') === 'false');
    });
  }
  const toolDock = {side: 'tools', panel: $('map-annotation-home'), trigger: annotation};
  wireMapWindows(shell, [...columns, toolDock, ...modeDocks], () => {
    setMapDisclosure(annotation, false);
    previousPanes = null;
  });
  wideUI.restore();
}

/** The hemisphere letter beside the map's observer fields follows the sign. */
function updateMapHemispheres() {
  const lat = Number($('light-lat') && $('light-lat').value);
  const lon = Number($('light-lon') && $('light-lon').value);
  if ($('map-lat-hemi')) $('map-lat-hemi').textContent = lat < 0 ? 'S' : 'N';
  if ($('map-lon-hemi')) $('map-lon-hemi').textContent = lon < 0 ? 'W' : 'E';
}

let fullscreenNoticeTimer;
function setMapFullscreen(on) {
  state.fullscreen = !!on;
  const notice = $('fullscreen-notice');
  clearTimeout(fullscreenNoticeTimer);
  notice.hidden = !on;
  if (on) fullscreenNoticeTimer = setTimeout(() => { notice.hidden = true; }, 2000);
  if (document.body) document.body.classList.toggle('map-fullscreen', state.fullscreen);
  if (on) {
    setMapDisclosure($('map-label-options-toggle'), false);
    dismissSearch();
  }
  $(on ? 'map-stage' : 'map-fullscreen').focus({preventScroll: true});
  if ($('map-fullscreen')) {
    $('map-fullscreen').setAttribute('aria-pressed', String(state.fullscreen));
  }
  // The stage's rectangle changes with the chrome, so the canvas and the
  // projection both have to be measured again.
  resizeCanvas();
  render();
  scheduleFeatures();
  setStatus(state.fullscreen ? '全屏地图' : '就绪');
}

function paintRange(input) {
  const min = Number(input.min || 0), max = Number(input.max || 100);
  const fraction = min === max ? 0 : (Number(input.value) - min) / (max - min);
  input.style.setProperty('--ui-range', (100 * fraction).toFixed(2) + '%');
}

// The wide build moves the existing controls before their listeners are wired.
const wideUI = {
  coordinate(lon,lat) { this.lastCoordinate={lon,lat}; },
  mount() {
    const header=$('map-header'), shell=$('map-shell'), layer=$('map-window-layer');
    const display=$('map-window-display'), info=$('map-window-info');
    const left=$('map-left'), right=$('map-right'), bar=document.createElement('div');
    const icon=(id,title,path)=>{
      const button=document.createElement('button');
      button.type='button';
      button.id=id;
      button.className='map-icon-button';
      button.title=title;
      button.setAttribute('aria-label',title);
      button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
      return button;
    };
    const closePath='M6 6l12 12M6 18L18 6';
    const pinPath='M9 3h6l-1 8 4 3v1H6v-1l4-3zM12 15v6';
    const settings=icon('display-toggle','月面显示设置','M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z');
    settings.setAttribute('aria-controls',display.id);
    settings.setAttribute('aria-expanded','false');
    bar.className='wide-sources moon-bar';
    const brand=left.querySelector('.brand');
    header.prepend(brand);
    brand.title+=' '+$('map-version').textContent;
    $('map-version').remove();
    const reset=$('map-layout-reset');
    reset.className='';
    reset.textContent='布局复位';
    const actions=document.createElement('div');
    actions.className='wide-actions';
    actions.append($('map-copy-link'),reset);
    $('map-display').append(actions);
    bar.append(...display.querySelectorAll('.projection-field'),settings);
    header.querySelector('.map-find').after(bar);
    const observerPanel=$('map-window-observer'), moon=$('map-window-moon');
    const persistent=[observerPanel,moon], panels=[...persistent,display,info];
    layer.append(...panels);
    for (const side of [left,right]) {
      $(side.id+'-divider').remove();
      side.remove();
    }
    const more=icon('wide-more','地图工具','M4 12h2m5 0h2m5 0h2');
    more.setAttribute('aria-controls','measure-home');
    more.setAttribute('aria-expanded','false');
    header.querySelector('.map-find').append(more);
    const tools=open=>{
      more.setAttribute('aria-expanded',String(open));
      $('measure-home').classList.toggle('open',open);
    };
    more.onclick=()=>tools(more.getAttribute('aria-expanded')!=='true');
    $('measure-home').addEventListener('click',e=>{
      if (e.target.closest('#fit,#map-measure,#map-fullscreen,#export-map')) tools(false);
    });
    $('position-info').previousElementSibling.remove();
    $('position-info').remove();
    const readout=$('map-coords').parentElement;
    const copy=$('copy-coords');
    copy.className='map-icon-button';
    copy.setAttribute('aria-label','复制坐标');
    copy.title='复制当前读数（C）';
    copy.innerHTML=icon('','', 'M8 8h12v13H8zM15 5V3H4v13h1').innerHTML;
    readout.append(copy);
    const corner=$('map-corner');
    info.setAttribute('aria-label','地貌详情');
    $('map-window-info-head').title='拖动标题移动地貌详情';
    $('map-window-info-reset').title='复位地貌详情位置';
    $('map-window-info-reset').setAttribute('aria-label','复位地貌详情位置');
    const closeInfo=$('clear-selection');
    closeInfo.setAttribute('aria-label','取消选中');
    closeInfo.className='map-icon-button';
    closeInfo.innerHTML=icon('','',closePath).innerHTML;
    const copyFeature=document.createElement('button');
    copyFeature.textContent='复制坐标';
    copyFeature.title='复制选中对象的坐标';
    copyFeature.onclick=async()=>{
      const item=state.selected || state.selectedMark;
      if (!item) return;
      try { await navigator.clipboard.writeText(formatCoord(item.lon,item.lat)); setStatus('坐标已复制'); }
      catch { setStatus('复制失败'); }
    };
    $('right-actions').prepend(copyFeature);
    const isPinned=panel=>panel.querySelector('.wide-pin').getAttribute('aria-pressed')==='true';
    const compact=matchMedia('(max-width:900px)');
    const storageKey=()=> 'sta.wide.right.'+(compact.matches?'compact':'desktop');
    const fold=panel=>$(panel.id+'-fold');
    const expanded=panel=>fold(panel).getAttribute('aria-expanded')==='true';
    const setPin=(panel,value)=>{
      const pin=panel.querySelector('.wide-pin');
      pin.setAttribute('aria-pressed',String(value));
      pin.title=value?'取消固定':'固定窗口';
      pin.setAttribute('aria-label',pin.title);
      panel.classList.toggle('wide-pinned',value);
      if (!value && panel.dataset.pinHome) {
        panel.style.left=panel.style.top='';
        delete panel.dataset.pinHome;
      }
    };
    const showSettings=open=>{
      display.hidden=!open;
      settings.setAttribute('aria-expanded',String(open));
      if (open) {
        tools(false);
        setMapDisclosure($('map-label-options-toggle'),false);
        setMapDisclosure(fold(display),true);
        this.raise(display);
        position();
      }
    };
    this.summary=()=>{
      $('observer-summary').textContent=$('light-when').value.replace('T',' ') || '观测时间';
      $('moon-summary').textContent=$('mi-map-phase').textContent+' · '+$('mi-map-illum').textContent;
    };
    const summaryChanges=new MutationObserver(this.summary);
    for (const id of ['mi-map-phase','mi-map-illum']) {
      summaryChanges.observe($(id),{childList:true,characterData:true,subtree:true});
    }
    $('light-when').addEventListener('input',this.summary);
    for (const panel of panels) {
      panel.classList.add('wide-panel');
      panel.hidden=true;
      const group=panel.querySelector('.map-window-actions');
      const pin=icon(panel.id+'-pin','固定窗口',pinPath);
      pin.classList.add('wide-pin');
      group.prepend(pin);
      setPin(panel,false);
      pin.onclick=()=>{
        if (!isPinned(panel) && !panel.style.left && !persistent.includes(panel)) {
          panel.style.left=panel.offsetLeft+'px';
          panel.style.top=panel.offsetTop+'px';
          panel.dataset.pinHome='true';
        }
        setPin(panel,!isPinned(panel));
      };
      const name=panel.getAttribute('aria-label');
      const close=panel===info?closeInfo:icon(panel.id+'-close','关闭'+name,closePath);
      group.append(close);
      if (persistent.includes(panel)) {
        $(panel.id+'-head').addEventListener('click',event=>{
          if (isPinned(panel) && !event.target.closest('button')) fold(panel).click();
        });
        close.onclick=()=>setMapDisclosure(fold(panel),false);
      } else if (panel===display) close.onclick=()=>{showSettings(false);settings.focus()};
      $(panel.id+'-reset').addEventListener('click',()=>setPin(panel,false));
    }
    settings.onclick=()=>showSettings(display.hidden);

    // Keep custom coordinates separate from automatic placement on each screen size.
    function save() {
      const layout={details: $('moon-info-toggle').getAttribute('aria-expanded')==='true'};
      for (const panel of panels) {
        layout[panel.id]={x:parseFloat(panel.style.left),y:parseFloat(panel.style.top),
          pinned:isPinned(panel),pinHome:!!panel.dataset.pinHome,open:expanded(panel)};
      }
      try { localStorage.setItem(storageKey(),JSON.stringify(layout)); } catch {}
    }
    this.restore=(defaults=false)=>{
      let layout={};
      if (!defaults) {
        try { layout=JSON.parse(localStorage.getItem(storageKey())) || {}; } catch {}
      }
      for (const panel of panels) {
        const saved=layout[panel.id] || {};
        delete panel.dataset.pinHome;
        if (saved.pinHome) panel.dataset.pinHome='true';
        panel.style.left=Number.isFinite(saved.x)?saved.x+'px':'';
        panel.style.top=Number.isFinite(saved.y)?saved.y+'px':'';
        setPin(panel,!!saved.pinned);
        if (persistent.includes(panel)) {
          setMapDisclosure(fold(panel),!header.hidden && saved.visible!==false && saved.open===true);
        }
      }
      setMapDisclosure($('moon-info-toggle'),!!layout.details);
      this.summary();
      position();
      if (!display.hidden) this.raise(display);
      if (!info.hidden) this.raise(info);
    };
    compact.addEventListener('change',()=>this.restore());
    reset.addEventListener('click',()=>{
      showSettings(false);
      tools(false);
      queueMicrotask(()=>{this.restore(true); save()});
    });
    shell.addEventListener('click',e=>{
      const trigger=e.target.closest('#sky-tools button');
      if (trigger && trigger.getAttribute('aria-expanded')==='true') {
        setMapDisclosure($('map-label-options-toggle'),false);
        this.raise($(trigger.getAttribute('aria-controls')));
      }
      if (trigger || e.target.closest('.wide-panel')) {
        this.summary();
        position();
        save();
      }
    });
    shell.addEventListener('pointerup',e=>{
      if (e.target===shell) { position(); save(); }
    });
    window.addEventListener('pagehide',save);

    function position() {
      if (!layer.clientWidth) return;
      const w=layer.clientWidth,h=layer.clientHeight;
      const top=Math.ceil((header.hidden?$('map-header-grip'):header).getBoundingClientRect().bottom)+8;
      // Leave the coordinates and both reopening buttons accessible, even after dragging.
      const scale=state.scaleBar;
      // Test the two readouts separately when they wrap onto different rows.
      const sky=$('sky-tools');
      const scaleRight=12+scale.w+6;
      let lift=0;
      for (const part of [sky,readout]) {
        if (part.offsetWidth && corner.offsetLeft+part.offsetLeft<scaleRight) {
          lift=Math.max(lift,h-corner.offsetTop-part.offsetTop-8);
        }
      }
      if (wideUI.scaleLift!==lift) {
        wideUI.scaleLift=lift;
        if (scale.y==null) drawScaleBar();
      }
      const limit=Math.min(corner.offsetTop-8,
        scale.visible && scale.y==null && lift ? h-42-lift-8 : h);
      wideUI.top=top;
      wideUI.limit=limit;
      shell.style.setProperty('--wide-bottom',(h-limit)+'px');
      shell.style.setProperty('--wide-top',top+'px');
      for (const panel of panels) wideUI.fit?.(panel);
      const home=(panel,x,y)=>{
        if (panel.hidden || panel.style.left) return;
        panel.style.setProperty('--home-x',Math.max(6,Math.min(x,w-panel.offsetWidth-6))+'px');
        panel.style.setProperty('--home-y',Math.max(top,Math.min(y,limit-panel.offsetHeight))+'px');
      };
      // Grow up from the readouts. Limit long lists to the available height
      // and reserve space for the selection when no second column fits.
      const item=state.selected || state.selectedMark;
      const narrow=w<2*sky.offsetWidth+30;
      const reserveInfo=narrow && item && !info.hidden && !info.style.left
        ? Math.min(180,Math.floor((limit-top)*0.36)) : 0;
      let start=top+reserveInfo;
      let end=limit;
      const auto=[];
      for (const panel of persistent) {
        if (panel.hidden || panel.style.left) {
          panel.style.maxHeight='';
          if (!panel.hidden && panel.offsetLeft+panel.offsetWidth>w-panel.offsetWidth-18) {
            const above=panel.offsetTop-8, below=panel.offsetTop+panel.offsetHeight+8;
            if (above-start>=end-below) end=above;
            else start=below;
          }
        } else auto.push(panel);
      }
      // Measure the observation form first so expanded lunar details scroll
      // inside their own window without displacing the form or the toolbar.
      let available=end-start;
      for (const panel of auto) {
        const reserve=panel===observerPanel && auto.length===2?Math.min(130,Math.floor(available/2)):0;
        panel.style.maxHeight=Math.max(34,available-reserve)+'px';
        available-=panel.offsetHeight+8;
      }
      for (const panel of auto.reverse()) {
        end-=panel.offsetHeight;
        home(panel,w-panel.offsetWidth-10,end);
        end-=8;
      }
      const settingX=settings.getBoundingClientRect().right-display.offsetWidth;
      const beside=w-display.offsetWidth-sky.offsetWidth-18;
      home(display,Math.max(10,narrow?settingX:Math.min(beside,settingX)),top);
      info.style.maxHeight=reserveInfo && auto.length?Math.max(50,end-top)+'px':'';
      if (!item || info.hidden || info.style.left) return;
      const {lon, lat} = labelPosition(item);
      const point=lonlatToScreen(lon,lat);
      const iw=info.offsetWidth,ih=info.offsetHeight,rightX=w-iw-10,bottom=limit-ih;
      const candidates=[[rightX,top],[10,top],[rightX,end-ih],[rightX,bottom],[10,bottom]];
      function score([x,y]) {
        let cost=y>bottom || y<top?1e6:0;
        if (point.x>x-20 && point.x<x+iw+20 && point.y>y-20 && point.y<y+ih+20) cost+=5e5;
        for (const p of [observerPanel,moon,display]) {
          if (p.hidden) continue;
          const dx=Math.min(x+iw,p.offsetLeft+p.offsetWidth)-Math.max(x,p.offsetLeft);
          const dy=Math.min(y+ih,p.offsetTop+p.offsetHeight)-Math.max(y,p.offsetTop);
          cost+=Math.max(0,dx)*Math.max(0,dy);
        }
        return cost;
      }
      home(info,...candidates.sort((a,b)=>score(a)-score(b))[0]);
    }
    this.selection=item=>{
      info.hidden=!item;
      if (!item) return;
      if (!isPinned(info)) setMapDisclosure(fold(info),true);
      $('right-selection').scrollTop=0;
      this.raise(info);
      position();
    };
    $('map-scale-toggle').addEventListener('click',()=>requestAnimationFrame(position));
    const resize=new ResizeObserver(position);
    for (const node of [header,layer,corner,readout,$('scale-bar'),...panels]) resize.observe(node);
    const outside=e=>{
      // Keep the tool accessible for the next tap in the touch measurement cycle.
      if (e.pointerType==='touch' && measure.on && (e.target===canvas || e.target===stage)) return;
      if (!more.contains(e.target) && !$('measure-home').contains(e.target)) tools(false);
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',e=>{
      if (e.isComposing || $('mark-editor').open || $('source-picker').open || state.fullscreen) return;
      if (e.key==='Escape') {
        if (!display.hidden) { showSettings(false); settings.focus(); }
        else if ($('measure-home').classList.contains('open')) tools(false);
        else if (!$('search-results').hidden || !$('annot-detail').hidden) return;
        else if (!info.hidden) selectFeature(null);
        else return;
        e.stopPropagation();
        e.preventDefault();
      } else if (e.key.toLowerCase()==='c' && !e.metaKey && !e.ctrlKey && !e.altKey &&
          !e.target.closest('input,textarea,select,[contenteditable]')) copy.click();
    },true);
    this.headerChanged=open=>{
      if (!open) {
        for (const panel of persistent) setMapDisclosure(fold(panel),false);
        if (!isPinned(display)) showSettings(false);
        tools(false);
        save();
      }
      $('sky-tools').hidden=!open;
      position();
    };
    position();
  }
};

function wire() {
  wideUI.mount();
  wireBases();
  const zoomCommand = (factor, immediate) => {
    if (immediate) {
      // A single click can afford one sharp repaint; the reduced-resolution
      // path is for a wheel burst or a held key.
      endInteraction();
      zoomBy(factor);
      return;
    }
    beginInteraction();
    zoomBy(factor, null, true);
    endInteractionSoon();
  };
  $('zoom-in').addEventListener('click', () => zoomCommand(1.6, true));
  $('zoom-out').addEventListener('click', () => zoomCommand(1 / 1.6, true));
  wireMapToolbar(zoomButtons);
  $('fit').addEventListener('click', fitView);
  if ($('manual-clear')) {
    $('manual-clear').addEventListener('click', clearManualMarks);
    $('manual-clear-right').addEventListener('click', clearManualMarks);
  }
  updateManualCount();
  if ($('map-fullscreen')) {
    $('map-fullscreen').addEventListener('click', () => setMapFullscreen(true));
  }
  wireMapTouch();
  if ($('map-measure')) wireMeasureButton();
  const search = $('search-form');
  search.addEventListener('submit', runSearch);
  for (const type of ['focusin', 'pointerdown']) {
    document.addEventListener(type, event => {
      if (!search.contains(event.target)) dismissSearch();
    });
  }
  // Search-as-you-type: the catalogue is small and already in memory on the
  // server, so waiting for Enter made a working search look broken.  An empty
  // box closes the list; one character is enough to ask.
  let composing = false;
  const searchSoon = () => {
    dismissSearch();
    const text = $('search-input').value.trim();
    if (!text) return;
    searchTimer = setTimeout(() => runSearch(), 180);
  };
  $('search-input').addEventListener('compositionstart', () => {
    composing = true;
    dismissSearch();
  });
  $('search-input').addEventListener('compositionend', () => {
    composing = false;
    searchSoon();
  });
  $('search-input').addEventListener('input', () => {
    // An IME's intermediate pinyin is not a query: wait for the committed
    // characters, or a Chinese search fires a burst of misses first.
    if (!composing) searchSoon();
  });
  $('search-input').addEventListener('keydown', (event) => {
    if (composing || event.isComposing) return;
    if (event.key === 'Escape') dismissSearch();
    if (event.key === 'ArrowDown' && !$('search-results').hidden) {
      event.preventDefault();
      $('search-results').children[0]?.focus();
    }
  });
  $('classes-all').addEventListener('click', () => setAllLayers(true));
  $('classes-none').addEventListener('click', () => setAllLayers(false));
  const setLabels = (on) => {
    state.labels = on;
    if (!on) clearFamily();
    $('labels-toggle').setAttribute('aria-pressed', String(on));
    render();
    updateFeatureCount();
  };
  $('labels-toggle').addEventListener('click', () => setLabels(!state.labels));
  if ($('label-density')) {
    const density = $('label-density');
    const MAX_VALUE = 4;
    const applyDensity = () => {
      state.autoDensity = false;
      const value = Number(density.value);
      const max = value >= 3.5;
      const wasMax = densityIsMax();
      if ($('density-value')) {
        $('density-value').textContent = max
          ? 'MAX' : `${Math.round(Math.min(3, value) * 100)}%`;
      }
      for (const layer of (state.layers && state.layers.layers) || []) {
        if (layer.type === 'features') state.density[layer.id] = max ? MAX_VALUE : value;
      }
      // MAX changes the *query* (no diameter floor, higher ceiling), not just
      // the drawing, so the catalogue has to be asked for again.  Ordinary
      // percentage changes only thin what is drawn and need no round trip.
      if (max !== wasMax) scheduleFeatures();
      render();
    };
    // 100% is a detent: one rightward drag stops there, and a second drag is
    // needed to pass it.  Above 100% the labels stop avoiding each other.
    // 300% is the second stop; pulling past it lands on MAX, which also drops
    // the server's diameter floor and the page's caption-size gate.
    let densityDetentSeen = false;
    let densityLocked = false;
    density.addEventListener('pointerdown', () => { densityLocked = false; });
    density.addEventListener('input', () => {
      let value = Number(density.value);
      if (value > 1 && !densityDetentSeen) {
        // The first attempt to cross 100% stops on the line.  The flag is not
        // reset by that release: the next deliberate drag is allowed through.
        value = 1;
        densityDetentSeen = true;
        densityLocked = true;
      } else if (value > 1 && densityLocked) {
        value = 1;
      }
      // The 300% line is a detent while the pointer is between it and MAX.
      // Past the midpoint of that last stretch the request becomes MAX, so a
      // single continued drag goes straight to "everything".
      if (value > 3 && value < 3.5) value = 3;
      else if (value >= 3.5) value = MAX_VALUE;
      if (value !== Number(density.value)) density.value = String(value);
      applyDensity();
    });
    density.addEventListener('change', () => {
      densityLocked = false;
      applyDensity();
    });
    // Double-click returns the density to 100%, the point where every class is
    // on but the captions still avoid one another.
    density.addEventListener('dblclick', () => {
      densityDetentSeen = true;       // 100% itself is never stopped by the detent
      densityLocked = false;
      density.value = '1';
      applyDensity();
    });
  }
  $('name-language').addEventListener('change', (event) => {
    const wanted = event.target.value;
    state.language = wanted === 'en' || wanted === 'both' ? wanted : 'zh';
    refreshLayerLanguage();
  });
  // 标注外观: the same handful of choices the full-disk page exposes.  Every
  // one of them is a redraw, not a re-fetch: the catalogue did not change.
  const styleControls = [
    ['label-font', 'labelFont', 'number'],
    ['label-colour', 'labelColour', 'check'],
    ['text-color', 'textColor', 'text'],
    ['text-stroke', 'textStroke', 'text'],
    ['text-stroke-width', 'textStrokeWidth', 'number'],
    ['marker-stroke', 'markerStroke', 'text'],
    ['marker-stroke-width', 'markerStrokeWidth', 'number'],
    ['text-bold', 'textBold', 'check'],
    ['outline-color', 'outlineColor', 'text'],
    ['outline-width', 'outlineWidth', 'number'],
    ['outline-style', 'outlineStyle', 'text'],
    ['label-overlap', 'avoidOverlap', 'avoid'],
  ];
  for (const [id, key, kind] of styleControls) {
    const input = $(id);
    if (!input) continue;
    const apply = () => {
      if (kind === 'check') state[key] = !!input.checked;
      else if (kind === 'avoid') state.avoidOverlap = !input.checked;
      else if (kind === 'number') {
        const value = Number(input.value);
        state[key] = Number.isFinite(value) && value > 0 ? value : 0;
      } else state[key] = String(input.value || '');
      render();
    };
    input.addEventListener('input', apply);
    input.addEventListener('change', apply);
  }
  // 卫星坑 A/a: the caption mode, not a different feature set.
  if ($('label-satellite')) {
    $('label-satellite').addEventListener('click', () => {
      const button = $('label-satellite');
      const full = button.getAttribute('aria-pressed') === 'false';
      state.satelliteFull = full;
      button.setAttribute('aria-pressed', String(full));
      button.textContent = full ? 'A' : 'a';
      refreshCraterCaptions();
    });
  }
  if ($('label-satellites')) {
    $('label-satellites').addEventListener('change', (event) => {
      state.satellites = event.target.checked;
      render();
    });
  }
  if ($('label-crater-suffix')) {
    $('label-crater-suffix').addEventListener('change', (event) => {
      state.craterSuffix = !event.target.checked;
      refreshCraterCaptions();
    });
  }
  if ($('label-crater-emphasis')) {
    $('label-crater-emphasis').addEventListener('change', (event) => {
      state.craterEmphasis = Math.max(0, Number(event.target.value) || 0);
      render();
    });
  }
  if ($('map-label-reset')) {
    $('map-label-reset').addEventListener('click', () => { resetLabelSettings(); });
  }
  $('crater-only-outlines').addEventListener('change', event => {
    state.craterOnlyOutlines = event.target.checked;
    render();
  });
  bindMapScaleWidget('scale-bar', 'scale-grip', state.scaleBar, drawScaleBar, false);
  $('map-scale-toggle').addEventListener('click', () => setScaleBarVisible(!state.scaleBar.visible));
  $('scale-bar').addEventListener('click', event => {
    if (!event.target?.closest?.('button')) $('scale-close').hidden = false;
  });
  $('scale-close').addEventListener('click', () => {
    setScaleBarVisible(false);
    $('map-scale-toggle').focus({preventScroll: true});
  });
  // Observation: every edit is the request; there is no apply button left.
  updateMapHemispheres();
  for (const id of ['light-when', 'light-tz', 'light-lat', 'light-lon', 'light-height']) {
    const input = $(id);
    if (!input) continue;
    input.addEventListener('change', () => {
      if (id === 'light-tz') input.value = formatZoneOffset(input.value);
      updateMapHemispheres();
      applyLightingSoon(true);
    });
    input.addEventListener('input', () => {
      updateMapHemispheres();
      applyLightingSoon(false);
    });
  }
  for (const button of document.querySelectorAll('#light-nudges [data-nudge]')) {
    button.addEventListener('click', () => nudgeLighting(button.dataset.nudge));
  }
  $('light-now').addEventListener('click', () => {
    setLightNow();
    applyLightingSoon(true);
  });
  $('highlight-related').addEventListener('click', toggleFamily);

  const markInputs = Array.from(document.querySelectorAll('.mark-chip input'));
  const applyMarks = () => {
    readMarks();
    syncMarkChips();
    render();
  };
  for (const input of markInputs) {
    input.addEventListener('change', applyMarks);
  }
  $('marks-all').addEventListener('click', () => {
    const checked = markInputs.some((input) => !input.checked);
    for (const input of markInputs) input.checked = checked;
    applyMarks();
  });
  readMarks();
  syncMarkChips();
  $('graticule-spacing').addEventListener('input', (event) => {
    state.graticuleSpacing = GRATICULE_SPACINGS[Number(event.target.value)] || 0;
    const text = state.graticuleSpacing ? `${state.graticuleSpacing}°` : '自动';
    $('graticule-spacing-value').textContent = text;
    event.target.setAttribute('aria-valuetext', text);
    render();
  });
  wireMapWorkspace();
  wireMarkEditor();
  $('map-copy-link').addEventListener('click', copyMapLink);

  if ($('light-tz')) {
    $('light-tz').value = formatZoneOffset(-new Date().getTimezoneOffset() / 60);
  }
  setLightNow();
  applyLightingSoon(true);
  $('outline-toggle').addEventListener('change', (event) => {
    state.outlines = event.target.checked;
    // The outline geometry rides along with the feature query, so a fresh
    // query is what turns the layer on or off.
    refreshFeatures();
  });
  $('text-follow-toggle').addEventListener('change', (event) => {
    state.textFollow = event.target.checked;
    // Turning it on may be the first thing that asks for outline paths.
    refreshFeatures();
  });
  $('round-outline-toggle').addEventListener('change', (event) => {
    state.roundOutlines = event.target.checked;
    render();
  });
  $('linear-outline-toggle').addEventListener('change', (event) => {
    state.linearOutlines = event.target.checked;
    render();
  });
  $('mountain-outline-toggle').addEventListener('change', (event) => {
    state.mountainOutlines = event.target.checked;
    render();
  });
  const brightness = $('base-brightness');
  brightness.addEventListener('input', () => {
    const value = Number(brightness.value);
    brightnessByBase.set(brightnessKey(), value);
    showBrightness(value);
    render();
  });
  const resetBrightness = () => {
    brightnessByBase.delete(brightnessKey());
    showBrightness(defaultBrightness());
    render();
  };
  brightness.addEventListener('dblclick', resetBrightness);
  $('base-brightness-reset').addEventListener('click', resetBrightness);
  $('clear-selection').addEventListener('click', () => {
    selectFeature(null);
  });
  $('copy-coords').addEventListener('click', async () => {
    const point = wideUI.lastCoordinate || state.selectedMark || state.pointer;
    const text = point ? formatCoord(point.lon, point.lat) : formatCoord(state.centerLon, state.centerLat);
    try {
      await navigator.clipboard.writeText(text);
      setStatus('坐标已复制');
    } catch (error) {
      setStatus('复制失败');
    }
  });
  $('export-map').addEventListener('click', exportView);
  document.addEventListener('keydown', (event) => {
    if ($('mark-editor').open || $('source-picker').open) return;
    if (event.target && /input|textarea|select/i.test(event.target.tagName)) return;
    if (event.key === '+' || event.key === '=') { zoomCommand(1.6); event.preventDefault(); }
    else if (event.key === '-' || event.key === '_') { zoomCommand(1 / 1.6); event.preventDefault(); }
    else if (event.key === '0') { fitView(); event.preventDefault(); }
    else if (event.key === 'ArrowLeft') { panBy(-0.18, 0); event.preventDefault(); }
    else if (event.key === 'ArrowRight') { panBy(0.18, 0); event.preventDefault(); }
    else if (event.key === 'ArrowUp') { panBy(0, 0.18); event.preventDefault(); }
    else if (event.key === 'ArrowDown') { panBy(0, -0.18); event.preventDefault(); }
    else if (event.key === 'Escape') {
      dismissSearch();
      if (state.fullscreen) setMapFullscreen(false);
    }
  });
  window.addEventListener('resize', resizeCanvas);
  // Read the final value after the density detents and double-click resets.
  for (const slider of document.querySelectorAll('input[type="range"]')) {
    const paint = () => paintRange(slider);
    paint();
    for (const event of ['input', 'change', 'dblclick']) slider.addEventListener(event, paint);
  }
  if (window.ResizeObserver) {
    new ResizeObserver(() => resizeCanvas()).observe(stage);
  }
  // A monitor change can leave the CSS viewport unchanged.
  function trackResolution() {
    const query = window.matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)');
    query.addEventListener('change', () => {
      trackResolution();
      resizeCanvas();
    }, {once:true});
  }
  trackResolution();
}

function panBy(fractionX, fractionY) {
  beginInteraction();
  if (onDisc()) {
    state.disc.x+=fractionX*state.width/discRadius();
    state.disc.y-=fractionY*state.height/discRadius();
  } else {
    state.centerLon+=fractionX*state.width/ppd();
    state.centerLat=latitude(ordinate(state.centerLat)+fractionY*state.height/ppd());
  }
  clampCenter();
  renderSoon();
  endInteractionSoon();
  scheduleFeatures();
  scheduleViewSave();
}

async function exportView() {
  const button = $('export-map');
  button.disabled = true;
  try {
    endInteraction();
    flushRender();
    const view = mapViewHash();
    const deadline = Date.now() + 15000;
    if (!await refreshFeatures()) throw new Error("标注尚未就绪");
    while (state.loading > 0 && Date.now() < deadline && view === mapViewHash()) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    flushRender();
    if (state.loading || view !== mapViewHash() || [...wantedTiles].some(t => t.failed)) {
      throw new Error('视图变化或瓦片不完整');
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG');
    const link = document.createElement('a');
    link.download = 'LunarMap-static-' + Date.now() + '.png';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch (error) {
    setStatus('导出失败：' + error.message);
  } finally {
    button.disabled = false;
  }
}

// Feature tags are stored locally. JSON transfers contain catalogue identities, not map geometry.
function createFeatureTags() {
  const key = 'moon.feature-tags.v1';
  const data = new Map(),
    registry = new Map();
  const idOf = (f) =>
    f.class === 'lunar100' && f.lunar100
      ? 'L' + f.lunar100
      : f.feature_id
        ? 'IAU:' + f.feature_id
        : JSON.stringify([f.class, f.name_en || f.name, f.lon, f.lat]);
  const title = (f) => f.name_zh || f.name || f.name_en;
  const element = (tag, text, id) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (id) node.id = id;
    return node;
  };
  const button = (text, id, activate) => {
    const node = element('button', text, id);
    node.type = 'button';
    node.onclick = activate;
    return node;
  };
  const palette = ['#ffce59', '#55d9e8', '#ff867b', '#ac9bff', '#7cde91', '#f3a5db'];
  const validColor = (value) => typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value);
  const shapes = new Map([
    ['native', ['原生']],
    ['circle', ['○ 圆形', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z']],
    ['diamond', ['◇ 菱形', 'M12 1.5 22.5 12 12 22.5 1.5 12Z']],
    ['triangle', ['△ 三角形', 'M12 2 22 20H2Z']],
    ['square', ['□ 方形', 'M3.5 3.5H20.5V20.5H3.5Z']],
    ['star', ['☆ 五角星', 'M12 1 15.2 8.3 23 9 17 14.3 18.8 22 12 17.8 5.2 22 7 14.3 1 9 8.8 8.3Z']],
    ['cross', ['＋ 十字', 'M12 2V22M2 12H22']],
  ]);
  const all = () => Array.from(data.values());

  function ensureTag(name, shape, enabled = true) {
    if (!registry.has(name))
      registry.set(name, {
        name,
        shape: shapes.has(shape) ? shape : 'native',
        color: palette[registry.size % palette.length],
        enabled,
      });
    return name;
  }
  const defaultName = '观测计划';
  let active = defaultName,
    show = false,
    only = false,
    groupSort = 'manual',
    groupOrder = [];
  const collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin', { numeric: true, sensitivity: 'base' });
  const compare = (a, b) => collator.compare(a, b);
  const modes = [
    ['manual', '手动排序'],
    ['name', '名称升序'],
    ['desc', '名称降序'],
    ['added', '添加顺序'],
  ];
  const groupModes = [...modes, ['count', '数量从多到少']];
  const memberModes = [...modes, ['lon', '经度升序'], ['lat', '纬度升序'], ['size', '直径从大到小']];
  const sortKey = (choices, key, auto) => (choices.some(([id]) => id === key) ? key : auto ? 'name' : 'manual');
  const reconcile = (saved, base) => {
    const remaining = new Set(base),
      result = [];
    for (const id of saved || []) if (remaining.delete(id)) result.push(id);
    return result.concat([...remaining]);
  };
  function reorder(sequence) {
    registry.clear();
    for (const tag of sequence) registry.set(tag.name, tag);
  }
  function tags() {
    const seq = Array.from(registry.values());
    if (groupSort === 'added') return seq;
    if (groupSort === 'manual') return reconcile(groupOrder, registry.keys()).map((name) => registry.get(name));
    if (groupSort === 'count') {
      const counts = new Map();
      for (const row of data.values()) for (const n of row.tags) counts.set(n, (counts.get(n) || 0) + 1);
      return seq.sort(
        (a, b) => (counts.get(b.name) || 0) - (counts.get(a.name) || 0) || compare(a.name, b.name)
      );
    }
    return seq.sort((a, b) => compare(a.name, b.name) * (groupSort === 'desc' ? -1 : 1));
  }
  function organise() {
    groupOrder = reconcile(groupOrder, registry.keys());
    const indexes = new Map(tags().map((t, i) => [t.name, i]));
    const memberships = new Map([...registry.keys()].map((n) => [n, []]));
    for (const [id, entry] of data) {
      entry.tags.sort((a, b) => indexes.get(a) - indexes.get(b));
      for (const n of entry.tags) memberships.get(n).push(id);
    }
    for (const t of registry.values()) {
      t.created = reconcile(t.created, memberships.get(t.name));
      t.order = reconcile(t.order, t.created);
      t.sort = sortKey(memberModes, t.sort, t.auto);
    }
  }
  function members(tag) {
    const sequence = tag.sort === 'manual' ? tag.order : tag.created;
    const entries = (sequence || []).map((id) => data.get(id)).filter(Boolean);
    if (tag.sort === 'manual' || tag.sort === 'added') return entries;
    return entries.sort(({ feature: a }, { feature: b }) => {
      const byName = compare(title(a), title(b));
      if (tag.sort === 'lon' || tag.sort === 'lat') return a[tag.sort] - b[tag.sort] || byName;
      if (tag.sort === 'size') return (b.diameter_km || 0) - (a.diameter_km || 0) || byName;
      return tag.sort === 'desc' ? -byName : byName;
    });
  }
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(key) || window.localStorage.getItem('moon.feature-tags.preview.v3') || 'null'
    );
    const previous = saved
      ? null
      : JSON.parse(window.localStorage.getItem('moon.feature-tags.preview.v2') || 'null');
    const source = saved || previous;
    const aliases = new Map();
    if (source) {
      for (const t of source.tags) {
        if (previous) aliases.set(JSON.stringify([t.group, t.name]), t.name);
        ensureTag(t.name, t.shape, t.enabled);
        const tag = registry.get(t.name);
        if (t.enabled) tag.enabled = true;
        if (validColor(t.color)) tag.color = t.color;
        if (t.order) tag.order = t.order;
        if (t.created) tag.created = t.created;
        tag.sort = sortKey(memberModes, t.sort, t.auto);
      }
      show = source.mode === 'highlight' || source.mode === 'only';
      only = source.mode === 'only';
      groupSort = sortKey(groupModes, source.groupSort, source.autoSort);
      groupOrder = source.groupOrder || [];
    }
    const entries =
      source?.entries ?? JSON.parse(window.localStorage.getItem('moon.feature-tags.preview.v1') || '[]');
    for (const { feature, tags: raw } of entries) {
      const ids = raw
        .map((id) => (previous ? aliases.get(id) : id))
        .filter((name) => typeof name === 'string' && name.trim());
      for (const name of ids) ensureTag(name);
      if (ids.length && feature && Number.isFinite(feature.lon) && Number.isFinite(feature.lat))
        data.set(idOf(feature), { feature, tags: [...new Set(ids)] });
    }
    if (!source?.mode) {
      if (!all().some((e) => e.tags.includes('已观测'))) registry.delete('已观测');
      ensureTag(defaultName);
      reorder([registry.get(defaultName), ...tags().filter((t) => t.name !== defaultName)]);
    }
    active = registry.has(defaultName) ? defaultName : tags()[0]?.name || '';
  } catch {
    ensureTag(defaultName);
    setStatus('标签读取失败', 'error');
  }
  const mode = () => (only ? 'only' : show ? 'highlight' : 'off');
  function persist() {
    try {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          tags: [...registry.values()],
          entries: all(),
          show,
          only,
          mode: mode(),
          groupSort,
          groupOrder,
        })
      );
    } catch {
      setStatus('仅本页保留标签', 'error');
    }
  }
  let rows = [];
  function match() {
    const enabled = tags().filter((t) => t.enabled);
    const entries = enabled.length === 1 ? members(enabled[0]) : all();
    rows = entries
      .map(({ feature, tags }) => ({
        feature,
        matches: tags.map((id) => registry.get(id)).filter((t) => t.enabled),
      }))
      .filter((row) => row.matches.length);
    native.clear();
    for (const { feature, matches } of rows) {
      const colors = [...new Set(matches.filter((t) => t.shape === 'native').map((t) => t.color))];
      if (colors.length) native.set(idOf(feature), colors);
    }
  }
  const layer = element('div', null, 'tag-layer');
  canvas.after(layer);
  const svgButton = (name, id, path, action) => {
    const node = button('', id, action);
    node.className = 'map-icon-button';
    node.setAttribute('aria-label', name);
    node.title = name;
    const ns = 'http://www.w3.org/2000/svg',
      svg = document.createElementNS(ns, 'svg'),
      d = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    d.setAttribute('d', path);
    svg.append(d);
    node.append(svg);
    return node;
  };
  // Toolbar switch and independent group / member editors.
  const tools = element('div', null, 'tag-tools');
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', '地貌标签');
  const toggleTags = svgButton(
    '地貌标签',
    'tag-visible',
    'M3 4a1 1 0 0 1 1-1h8l9 9a1.5 1.5 0 0 1 0 2l-7 7a1.5 1.5 0 0 1-2 0L3 12Z M9.5 8A1.5 1.5 0 1 1 6.5 8a1.5 1.5 0 1 1 3 0Z',
    () => {
      if (!show) {
        show = true;
        only = false;
      } else if (!only) only = true;
      else {
        show = false;
        only = false;
      }
      refresh();
    }
  );
  const open = button('', 'tag-open', () => {
    if (dialog.hidden) showPanel();
    else hidePanel(true);
  });
  open.className = 'map-icon-button caret';
  open.title = '标签显示设置与导出';
  open.setAttribute('aria-label', '标签设置');
  open.setAttribute('aria-controls', 'tag-panel');
  open.setAttribute('aria-expanded', 'false');
  tools.append(toggleTags, open);
  document.getElementById('map-scale-toggle').before(tools);
  const dialog = element('section', null, 'tag-panel');
  dialog.className = 'map-window' + (document.getElementById('map-corner') ? ' wide-panel' : '');
  dialog.hidden = true;
  dialog.setAttribute('aria-label', '地貌标签');
  const head = element('div'),
    options = element('div'),
    body = element('div'),
    actions = element('div');
  head.className = 'map-window-head';
  actions.className = 'map-window-actions';
  body.className = 'map-window-body';
  options.className = 'tg-options';
  const list = element('div', null, 'tag-list'),
    filters = element('div', null, 'tag-filters');
  const count = element('div', null, 'tag-count');
  const memberBar = element('div', null, 'tag-member-bar');
  let editingGroups = false,
    editingMembers = false;
  function setGroups(on) {
    cancelDrag?.();
    editingGroups = on;
    if (!on) finishEdit();
    const top = filters.scrollTop;
    updateGroups();
    filters.scrollTop = top;
    (on ? done : manager).focus({ preventScroll: true });
  }
  function setMembers(on) {
    cancelDrag?.();
    editingMembers = on;
    if (on) {
      const selected = tags().filter((tag) => tag.enabled);
      if (selected.length === 1) current = selected[0].name;
    }
    updateMembers();
    list.scrollTop = 0;
    (on ? memberDone : memberManager).focus({ preventScroll: true });
  }
  const manager = button('标签组管理', 'tag-manage', () => setGroups(true));
  const memberManager = button('标签管理', 'tag-member-manage', () => setMembers(true));
  const done = button('完成', 'tag-done', () => setGroups(false));
  const memberDone = button('完成', 'tag-member-done', () => setMembers(false));
  done.setAttribute('aria-label', '完成标签组管理');
  memberDone.setAttribute('aria-label', '完成标签管理');
  const create = button('＋ 新增', 'tag-new', () => beginEdit('new'));
  const sortBar = element('div', null, 'tag-sort-bar');
  const saveButton = (id) => {
    const b = svgButton('导出全部地貌标签 JSON', id, 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5', download);
    b.append('导出');
    return b;
  };
  const save = saveButton('tag-save');
  const close = svgButton('关闭标签设置', 'tag-close', 'm6 6 12 12M18 6 6 18', () => hidePanel(true));
  const selectAll = button('全部选中', 'tag-all', () => {
    for (const t of tags()) t.enabled = true;
    refresh();
  });
  selectAll.title = '同时高亮全部标签';
  let current = '',
    syncEditor = () => {};
  const editBox = element('div', null, 'tag-operations');
  editBox.className = 'tg-form';
  editBox.hidden = true;
  const paths = {
    grab: 'M8 5h.1M16 5h.1M8 12h.1M16 12h.1M8 19h.1M16 19h.1',
    rename: 'M4 16 16 4l4 4L8 20H4Z M13 7l4 4',
    remove: 'M6 6l12 12M6 18 18 6',
    delete: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7m4-7v7',
  };
  function action(kind, label, fn) {
    const b = svgButton(label, null, paths[kind], fn);
    if (kind === 'grab') b.querySelector('path').setAttribute('stroke-width', '3.5');
    b.classList.add('tg-' + kind);
    return b;
  }
  function detach(entry, name) {
    entry.tags = entry.tags.filter((n) => n !== name);
    const id = idOf(entry.feature);
    if (!entry.tags.length) data.delete(id);
    const tag = registry.get(name);
    if (tag?.order) tag.order = tag.order.filter((x) => x !== id);
  }
  function finishEdit() {
    editBox.hidden = true;
    editBox.replaceChildren();
  }
  function beginEdit(op, tag) {
    finishEdit();
    const old = tag?.name,
      remove = op === 'delete';
    const cancel = button('取消', 'tag-cancel', () => {
      finishEdit();
      create.focus({ preventScroll: true });
    });
    const input = element('input', null, 'tag-edit-name');
    input.type = 'text';
    input.value = old || '';
    input.maxLength = 40;
    input.placeholder = '标签名';
    input.setAttribute('aria-label', old ? '修改标签名' : '新增标签名');
    const submit = button(remove ? '确认删除' : '保存', 'tag-apply', () => {
      if (remove) {
        for (const entry of all()) if (entry.tags.includes(old)) detach(entry, old);
        registry.delete(old);
        if (active === old) active = tags()[0]?.name || '';
        if (current === old) current = tags()[0]?.name || '';
      } else {
        const name = input.value.trim();
        if (!name || registry.has(name)) return;
        if (tag) {
          for (const entry of all()) entry.tags = entry.tags.map((n) => (n === old ? name : n));
          groupOrder = groupOrder.map((n) => (n === old ? name : n));
          tag.name = name;
          reorder([...registry.values()]);
          if (active === old) active = name;
        } else {
          ensureTag(name);
          active = name;
        }
        if (!editingMembers || current === old) current = name;
      }
      finishEdit();
      refresh();
      create.focus({ preventScroll: true });
    });
    if (remove) {
      const warning = element('span', old + ' · ' + members(tag).length + ' 个地貌');
      submit.className = 'tg-warn';
      submit.title = '删除整个标签及所有关联，保留地貌和其他标签';
      editBox.append(warning, submit, cancel);
    } else {
      const validate = () => {
        const value = input.value.trim();
        submit.disabled = !value || registry.has(value);
        input.title = value && registry.has(value) ? '标签名已存在' : '';
      };
      input.oninput = validate;
      validate();
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          submit.click();
        }
      };
      editBox.append(input, submit, cancel);
    }
    editBox.hidden = false;
    (remove ? cancel : input).focus();
    if (!remove) input.select();
  }
  let cancelDrag = null;
  // Commit a drag only on release. Escape, blur and pointer cancellation retain the saved order.
  function sortable(row, container, sequence, i, title, commit) {
    const handle = action('grab', '拖动排序 · ' + title, () => {});
    handle.title = '上下拖动调整顺序，也可聚焦后按 ↑ 或 ↓';
    handle.disabled = sequence.length < 2;
    row.classList.add('tg-row');
    row.prepend(handle);
    const move = (to) => {
      if (to === i || to < 0 || to >= sequence.length) return;
      const copy = sequence.slice();
      copy.splice(to, 0, copy.splice(i, 1)[0]);
      const scroll = container.scrollTop;
      commit(copy);
      refresh();
      container.scrollTop = scroll;
      const grab = container.children[to]?.querySelector('.tg-grab');
      grab?.focus({ preventScroll: true });
      grab?.scrollIntoView({ block: 'nearest' });
    };
    handle.onkeydown = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        move(i + (e.key === 'ArrowUp' ? -1 : 1));
      }
    };
    row.addEventListener('pointerdown', (e) => {
      if (
        e.button !== 0 ||
        !e.isPrimary ||
        sequence.length < 2 ||
        cancelDrag ||
        (container === filters && !editBox.hidden)
      )
        return;
      if (e.target.closest('.tg-order') || (e.pointerType !== 'mouse' && !handle.contains(e.target))) return;
      const pointer = e.pointerId,
        startY = e.clientY;
      let y = startY,
        to = i,
        active = false,
        frame = 0;
      const nodes = Array.from(container.children),
        rects = nodes.map((n) => n.getBoundingClientRect());
      const initial = container.scrollTop;
      function paintDrag() {
        const delta = y - startY + container.scrollTop - initial;
        const center = rects[i].top + rects[i].height / 2 + delta;
        to = i;
        while (to > 0 && center < rects[to - 1].bottom) to--;
        while (to < rects.length - 1 && center > rects[to + 1].top) to++;
        const step = rects[i].height + (parseFloat(getComputedStyle(container).rowGap) || 0);
        nodes.forEach((n, j) => {
          const dy = j === i ? delta : j >= to && j < i ? step : j > i && j <= to ? -step : 0;
          n.style.transform = dy ? 'translateY(' + dy + 'px)' : '';
        });
      }
      function scroll() {
        if (!active) return;
        const bounds = container.getBoundingClientRect();
        const d = y < bounds.top + 16 ? -5 : y > bounds.bottom - 16 ? 5 : 0;
        if (d) {
          const max = rects.at(-1).bottom - rects[0].top - container.clientHeight;
          container.scrollTop = Math.max(0, Math.min(max, container.scrollTop + d));
          paintDrag();
        }
        frame = requestAnimationFrame(scroll);
      }
      function drag(ev) {
        if (ev.pointerId !== pointer) return;
        y = ev.clientY;
        if (!active && Math.abs(y - startY) < 4) return;
        if (!active) {
          active = true;
          row.setPointerCapture(pointer);
          row.classList.add('tg-moving');
          frame = requestAnimationFrame(scroll);
        }
        ev.preventDefault();
        paintDrag();
      }
      function stop(ev) {
        if (ev && ev.pointerId !== pointer) return;
        window.removeEventListener('pointermove', drag, true);
        window.removeEventListener('pointerup', stop, true);
        window.removeEventListener('pointercancel', stop, true);
        window.removeEventListener('blur', abort);
        cancelDrag = null;
        cancelAnimationFrame(frame);
        if (!active) return;
        active = false;
        if (row.hasPointerCapture(pointer)) row.releasePointerCapture(pointer);
        row.classList.remove('tg-moving');
        for (const n of nodes) n.style.transform = '';
        const suppress = (click) => {
          click.preventDefault();
          click.stopImmediatePropagation();
        };
        window.addEventListener('click', suppress, true);
        setTimeout(() => window.removeEventListener('click', suppress, true), 0);
        if (ev?.type === 'pointerup') move(to);
      }
      const abort = () => stop(null);
      cancelDrag = abort;
      window.addEventListener('pointermove', drag, true);
      window.addEventListener('pointerup', stop, true);
      window.addEventListener('pointercancel', stop, true);
      window.addEventListener('blur', abort);
    });
  }
  function check(text, id, checked, action) {
    const node = element('input', null, id);
    node.type = 'checkbox';
    node.checked = checked;
    node.onchange = () => {
      const index = [...filters.querySelectorAll('input')].indexOf(node);
      const top = filters.scrollTop;
      action(node.checked);
      refresh();
      filters.scrollTop = top;
      filters.querySelectorAll('input')[index]?.focus({ preventScroll: true });
    };
    const label = element('label', text);
    label.prepend(node);
    return label;
  }
  function locate(feature) {
    hidePanel();
    if (typeof setRightTab === 'function') setRightTab('selection');
    dismissSearch();
    document.getElementById('search-input').value = searchName(feature);
    focusFeature(feature);
  }
  function management(groupMode, counts) {
    if (!registry.has(current)) current = registry.has(active) ? active : tags()[0]?.name || '';
    const sequence = tags(),
      tag = registry.get(current);
    const bar = element('div');
    bar.className = 'tg-controls';
    const sort = element('select', null, groupMode ? 'tag-sort' : 'tag-member-sort');
    sort.setAttribute('aria-label', groupMode ? '标签组排序' : '标签排序');
    for (const [key, text] of groupMode ? groupModes : memberModes) sort.add(new Option(text, key));
    sort.value = groupMode ? groupSort : tag?.sort || 'manual';
    sort.onchange = () => {
      if (groupMode) groupSort = sort.value;
      else tag.sort = sort.value;
      refresh();
      document.getElementById(sort.id)?.focus({ preventScroll: true });
    };
    const reset = svgButton(
      '复位排序',
      groupMode ? 'tag-reset' : 'tag-member-reset',
      'M4 10a8 8 0 1 1 1 7M4 4v6h6',
      () => {
        if (groupMode) {
          groupOrder = [...registry.keys()];
          groupSort = 'manual';
        } else {
          tag.order = tag.created.slice();
          tag.sort = 'manual';
        }
        refresh();
      }
    );
    reset.className = 'tg-reset';
    reset.append('复位');
    reset.title = groupMode ? '仅将标签组的手动顺序恢复为添加顺序' : '仅将当前组地貌的手动顺序恢复为添加顺序';
    sort.disabled = reset.disabled = !sequence.length;
    bar.append(sort, reset);
    if (groupMode) {
      bar.prepend(create);
      sortBar.append(bar);
      options.replaceChildren(element('strong', '标签组管理 · ' + sequence.length), done);
      filters.classList.add('tg-reorder');
      sequence.forEach((tag, i) => {
        const line = element('div');
        line.className = 'tg-line';
        const pick = element('span', tag.name + ' · ' + (counts.get(tag.name) || 0));
        pick.className = 'tg-pick tg-name';
        pick.style.setProperty('--tag-color', tag.color);
        const controls = element('div');
        controls.className = 'tg-order';
        controls.append(
          action('rename', '重命名标签组', () => beginEdit('rename', tag)),
          action('delete', '删除标签组', () => beginEdit('delete', tag))
        );
        line.append(pick, controls);
        sortable(line, filters, sequence, i, tag.name, (copy) => {
          groupOrder = copy.map((t) => t.name);
          groupSort = 'manual';
        });
        filters.append(line);
      });
      return;
    }
    const picker = element('select', null, 'tag-scope');
    picker.setAttribute('aria-label', '选择标签组');
    for (const item of sequence) picker.add(new Option(item.name, item.name));
    picker.value = current;
    picker.onchange = () => {
      current = picker.value;
      updateMembers();
      list.scrollTop = 0;
      document.getElementById('tag-scope').focus({ preventScroll: true });
    };
    bar.prepend(picker);
    memberBar.append(bar);
    const entries = tag ? members(tag) : [];
    count.replaceChildren(element('strong', '标签管理 · ' + entries.length), memberDone);
    list.classList.add('tg-reorder');
    entries.forEach((entry, i) => {
      const row = element('div');
      row.className = 'tg-member';
      const focus = button(title(entry.feature), null, () => locate(entry.feature));
      focus.title = entry.feature.name_en + ' · ' + formatCoord(entry.feature.lon, entry.feature.lat);
      focus.className = 'tg-locate';
      const controls = element('div');
      controls.className = 'tg-order';
      controls.append(
        action('remove', '从此标签移除地貌', () => {
          detach(entry, current);
          refresh();
        })
      );
      row.append(focus, controls);
      sortable(row, list, entries, i, focus.textContent, (copy) => {
        tag.sort = 'manual';
        tag.order = copy.map((e) => idOf(e.feature));
      });
      list.append(row);
    });
  }
  // Only link to features returned by this version of the map. No internal ID
  // or geometry from a file is ever used in the map.
  async function resolveFeature(record) {
    const { lon, lat } = record;
    const bounds = {
      west: lon - 0.2,
      east: lon + 0.2,
      south: lat - 0.2,
      north: lat + 0.2,
      zoom: 12,
      limit: 12000,
    };
    const same = (f) =>
      f.class === record.class &&
      (idOf(f) === idOf(record) ||
        (!record.feature_id &&
          !record.lunar100 &&
          f.name_en === record.name_en &&
          Math.abs(f.lat - lat) < 1e-5 &&
          Math.abs(f.lon - lon) < 1e-5));
    const query = new URLSearchParams({ ...bounds, classes: record.class, outlines: 1 });
    const response = await fetch('/api/map/features?' + query);
    if (!response.ok) throw Error('地貌目录读取失败');
    return (await response.json()).features.find(same);
  }
  // Validate and resolve all references before modifying the active collection.
  const importing = element('div', null, 'tag-io');
  importing.hidden = true;
  importing.setAttribute('role', 'status');
  const inputFile = element('input', null, 'tag-file');
  inputFile.type = 'file';
  inputFile.accept = '.json,application/json';
  inputFile.hidden = true;
  const loadButton = svgButton('导入标签 JSON', 'tag-import', 'M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5', () => {
    inputFile.value = '';
    inputFile.click();
  });
  loadButton.append('导入');
  let loadId = 0;
  function endImport() {
    ++loadId;
    importing.hidden = true;
    importing.replaceChildren();
    body.classList.remove('reading-tags');
  }
  function message(text) {
    importing.hidden = false;
    body.classList.add('reading-tags');
    importing.replaceChildren(element('div', text));
  }
  function result(text) {
    message(text);
    importing.append(button('完成', 'tag-read-ok', endImport));
  }
  function checkFile(doc) {
    const valid = (ok, reason = '标签文件格式无效') => {
      if (!ok) throw Error(reason);
    };
    valid(
      doc &&
        [1, 2, 3, 4].includes(doc.version) &&
        doc.body === 'Moon' &&
        doc.units === 'degrees' &&
        doc.longitudePositive === 'east' &&
        doc.latitudePositive === 'north' &&
        Array.isArray(doc.features),
      '不支持的标签文件'
    );
    const incoming = new Map();
    const label = (name) => {
      valid(typeof name === 'string' && name.trim() && name.length <= 40, '标签名无效');
      return name.trim();
    };
    const register = (t) => {
      const name = label(t.name),
        shape = t.shape ?? 'native',
        color = t.color ?? palette[incoming.size % palette.length];
      valid(shapes.has(shape) && validColor(color), '标记形状或颜色无效');
      if (incoming.has(name)) {
        valid(doc.version < 3, '文件中有重复标签名');
        return;
      }
      for (const field of ['order', 'manualOrder', 'creationOrder']) {
        const seq = t[field];
        valid(
          seq == null ||
            (Array.isArray(seq) &&
              new Set(seq).size === seq.length &&
              seq.every((i) => Number.isSafeInteger(i) && i >= 0 && i < doc.features.length)),
          '地貌顺序无效'
        );
      }
      incoming.set(name, {
        name,
        shape,
        color: color.toLowerCase(),
        enabled: t.enabled !== false,
        sort: sortKey(memberModes, t.sort, t.auto),
        order: t.manualOrder || t.order || [],
        created: t.creationOrder || [],
      });
    };
    if (doc.version === 2) {
      valid(Array.isArray(doc.groups));
      for (const group of doc.groups) {
        valid(Array.isArray(group.tags));
        group.tags.forEach(register);
      }
    } else if (doc.version !== 1) {
      valid(Array.isArray(doc.tags));
      doc.tags.forEach(register);
    }
    const records = doc.features.map((f) => {
      valid(
        f &&
          typeof f.class === 'string' &&
          /^[a-z0-9_]+$/.test(f.class) &&
          typeof f.name_en === 'string' &&
          Number.isFinite(f.lon) &&
          Math.abs(f.lon) <= 180 &&
          Number.isFinite(f.lat) &&
          Math.abs(f.lat) <= 90 &&
          Array.isArray(f.tags) &&
          f.tags.length,
        '地貌记录无效'
      );
      valid(f.feature_id == null || /^\d+$/.test(String(f.feature_id)), '地貌编号无效');
      const names = f.tags.map((raw) => label(doc.version === 2 ? raw.name : raw));
      for (const name of names) {
        if (doc.version === 1 && !incoming.has(name)) register({ name });
        valid(incoming.has(name), '地貌引用了未定义的标签');
      }
      return { raw: f, names: [...new Set(names)] };
    });
    valid(incoming.size, '文件没有标签');
    const orderNames = (seq) => {
      valid(
        seq == null ||
          (Array.isArray(seq) &&
            seq.length === incoming.size &&
            new Set(seq).size === seq.length &&
            seq.every((n) => incoming.has(n))),
        '标签组顺序无效'
      );
      return seq || [...incoming.keys()];
    };
    const sorted = new Map(orderNames(doc.creationOrder).map((n) => [n, incoming.get(n)]));
    return {
      incoming: sorted,
      records,
      sort: sortKey(groupModes, doc.sort, doc.autoSort),
      manual: orderNames(doc.manualOrder),
    };
  }
  async function prepare(file, id) {
    let parsed;
    try {
      parsed = checkFile(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
    } catch (e) {
      throw Error(
        e instanceof SyntaxError ? 'JSON 格式无效' : e instanceof TypeError ? '标签文件格式无效' : e.message
      );
    }
    const { incoming, records } = parsed,
      entries = new Map(),
      keys = [];
    const unknown = [];
    for (let i = 0; i < records.length; i += 4) {
      if (id !== loadId) return;
      const batch = records.slice(i, i + 4);
      const matches = await Promise.all(batch.map((r) => resolveFeature(r.raw)));
      for (const [j, { raw, names }] of batch.entries()) {
        const feature = matches[j];
        if (!feature) {
          unknown.push(raw.name_en);
          continue;
        }
        const fid = idOf(feature);
        keys.push(fid);
        const entry = entries.get(fid) || { feature, tags: [] };
        entry.tags = [...new Set([...entry.tags, ...names])];
        entries.set(fid, entry);
      }
    }
    if (id !== loadId) return;
    if (unknown.length)
      throw Error('当前地貌目录未匹配 ' + unknown.length + ' 项（' + unknown.slice(0, 3).join('、') + '）');
    for (const t of incoming.values()) {
      for (const field of ['order', 'created']) {
        t[field] = t[field].map((i) => keys[i]);
        if (t[field].some((fid) => !entries.get(fid)?.tags.includes(t.name))) throw Error('标签内地貌顺序无效');
      }
    }
    const collisions = [...incoming.keys()].filter((n) => registry.has(n)).length;
    message(file.name);
    importing.append(
      element('div', '文件　' + incoming.size + ' 个标签 · ' + entries.size + ' 个地貌'),
      element('div', '本机　' + registry.size + ' 个标签 · ' + data.size + ' 个地貌'),
      element('div', '同名标签　' + collisions)
    );
    const choose = element('select', null, 'tag-strategy');
    choose.setAttribute('aria-label', '导入方式');
    choose.add(new Option('合并 · 保留本机同名样式', 'merge'));
    choose.add(new Option('覆盖 · 替换本机全部标签', 'replace'));
    const controls = element('div');
    controls.className = 'tg-options';
    const apply = button('确认合并', 'tag-import-apply', () => {
      if (loadId !== id) return;
      const replace = choose.value === 'replace';
      const nextTags = replace ? new Map() : new Map(registry);
      const nextData = replace ? new Map() : new Map(data);
      for (const [name, tag] of incoming) if (!nextTags.has(name)) nextTags.set(name, tag);
      for (const [fid, item] of entries) {
        const prev = nextData.get(fid);
        nextData.set(fid, { feature: item.feature, tags: [...new Set([...(prev?.tags || []), ...item.tags])] });
      }
      const nextSort = replace ? parsed.sort : groupSort;
      const nextOrder = replace ? parsed.manual : reconcile(groupOrder, [...registry.keys(), ...parsed.manual]);
      try {
        window.localStorage.setItem(
          key,
          JSON.stringify({
            tags: [...nextTags.values()],
            entries: [...nextData.values()],
            show,
            only,
            mode: mode(),
            groupSort: nextSort,
            groupOrder: nextOrder,
          })
        );
      } catch {
        result('本机保存失败，原标签未更改');
        return;
      }
      data.clear();
      for (const [fid, item] of nextData) data.set(fid, item);
      reorder([...nextTags.values()]);
      groupSort = nextSort;
      groupOrder = nextOrder;
      active = registry.has(defaultName) ? defaultName : tags()[0]?.name || '';
      current = active;
      editingGroups = editingMembers = false;
      finishEdit();
      refresh();
      endImport();
      setStatus(
        '已' + (replace ? '覆盖' : '合并') + '标签 · ' + registry.size + ' 个标签 · ' + data.size + ' 个地貌'
      );
    });
    choose.onchange = () => {
      apply.textContent = choose.value === 'replace' ? '确认覆盖' : '确认合并';
      apply.classList.toggle('tg-warn', choose.value === 'replace');
    };
    controls.append(button('取消', 'tag-import-cancel', endImport), apply);
    importing.append(choose, controls);
  }
  inputFile.onchange = async () => {
    const file = inputFile.files[0];
    if (!file) return;
    if (dialog.hidden) showPanel();
    const id = ++loadId;
    message('正在核对地貌…');
    importing.append(button('取消', 'tag-import-cancel', endImport));
    try {
      await prepare(file, id);
    } catch (e) {
      if (id === loadId) result((e instanceof TypeError ? '地貌目录读取失败' : e.message) + ' · 原标签未更改');
    }
  };
  actions.append(loadButton, save, close);
  head.append(element('h2', '地貌标签'), actions);
  body.append(importing, options, sortBar, editBox, filters, count, memberBar, list);
  dialog.append(inputFile);
  dialog.append(head, body);
  document.body.append(dialog);
  function alignPanel() {
    if (dialog.hidden) return;
    const rect = tools.getBoundingClientRect();
    if (!rect.width || state.fullscreen) return hidePanel();
    const top = rect.bottom + 9;
    dialog.style.left = Math.max(8, Math.min(rect.left, innerWidth - dialog.offsetWidth - 8)) + 'px';
    dialog.style.top = top + 'px';
    dialog.style.maxHeight = Math.max(50, innerHeight - top - 12) + 'px';
  }
  function showPanel() {
    dismissSearch();
    for (const id of ['map-label-options-toggle', 'measure-options']) {
      const other = document.getElementById(id);
      if (other?.getAttribute('aria-expanded') === 'true') other.click();
    }
    updateList();
    dialog.hidden = false;
    open.setAttribute('aria-expanded', 'true');
    alignPanel();
    manager.focus({ preventScroll: true });
  }
  function hidePanel(focus = false) {
    cancelDrag?.();
    endImport();
    finishEdit();
    editingGroups = editingMembers = false;
    dialog.hidden = true;
    open.setAttribute('aria-expanded', 'false');
    if (focus) open.focus({ preventScroll: true });
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!dialog.hidden && !dialog.contains(e.target) && !tools.contains(e.target)) hidePanel();
    },
    true
  );
  document.addEventListener('focusin', (e) => {
    if (!dialog.hidden && !dialog.contains(e.target) && !tools.contains(e.target)) hidePanel();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (!dialog.hidden && e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        if (cancelDrag) cancelDrag();
        else if (!importing.hidden) endImport();
        else if (editingMembers && [count, memberBar, list].some((node) => node.contains(e.target)))
          setMembers(false);
        else if (!editBox.hidden) {
          finishEdit();
          create.focus({ preventScroll: true });
        } else if (editingGroups) setGroups(false);
        else if (editingMembers) setMembers(false);
        else hidePanel(true);
      }
    },
    true
  );
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('pointerdown', (e) => e.stopPropagation());
  window.addEventListener('resize', alignPanel);
  tools.closest('.map-navigation').addEventListener('scroll', alignPanel);
  new ResizeObserver(alignPanel).observe(document.getElementById('map-header'));
  function updateList() {
    match();
    toggleTags.dataset.mode = mode();
    toggleTags.setAttribute('aria-pressed', String(show));
    toggleTags.title =
      (!show
        ? '标签关闭 · 点击高亮已选标签'
        : only
          ? '仅标签地貌 · 点击关闭标签'
          : '标签高亮 · 点击只显示标签地貌') +
      '（' +
      rows.length +
      '）';
    toggleTags.setAttribute('aria-label', '地貌标签 · ' + (only ? '仅标签地貌' : show ? '高亮' : '关闭'));
    open.dataset.count = String(rows.length);
    save.disabled = !registry.size;
    if (!registry.size) editingMembers = false;
    memberManager.disabled = selectAll.disabled = !registry.size;
    const top = filters.scrollTop,
      bottom = list.scrollTop;
    updateGroups();
    updateMembers();
    filters.scrollTop = top;
    list.scrollTop = bottom;
  }
  function updateGroups() {
    sortBar.replaceChildren();
    sortBar.hidden = !editingGroups;
    filters.classList.remove('tg-reorder');
    filters.replaceChildren();
    const counts = new Map();
    for (const entry of all()) for (const id of entry.tags) counts.set(id, (counts.get(id) || 0) + 1);
    if (editingGroups) {
      management(true, counts);
      return;
    }
    options.replaceChildren(create, selectAll, manager);
    for (const tag of tags()) {
      const line = element('div');
      line.className = 'tg-line';
      const n = counts.get(tag.name) || 0;
      const enabled = check(tag.name + ' · ' + n, null, tag.enabled, (on) => (tag.enabled = on));
      const shape = element('select');
      shape.setAttribute('aria-label', tag.name + ' 标记形状');
      for (const [value, [name]] of shapes) shape.add(new Option(name, value));
      shape.value = tag.shape;
      const color = element('input');
      color.type = 'color';
      color.value = tag.color;
      color.setAttribute('aria-label', tag.name + ' 高亮颜色');
      color.title = '高亮颜色';
      const redraw = () => {
        match();
        selectionOnlyLayout = false;
        labelPlacements = null;
        render();
      };
      shape.onchange = () => {
        tag.shape = shape.value;
        persist();
        redraw();
      };
      color.oninput = () => {
        tag.color = color.value;
        redraw();
        syncEditor();
      };
      color.onchange = () => {
        tag.color = color.value;
        persist();
        redraw();
        syncEditor();
      };
      line.append(enabled, color, shape);
      filters.append(line);
    }
  }
  function updateMembers() {
    count.className = 'tg-members';
    memberBar.replaceChildren();
    memberBar.hidden = !editingMembers;
    list.classList.remove('tg-reorder');
    list.replaceChildren();
    if (editingMembers) {
      management(false);
      return;
    }
    count.replaceChildren(element('span', '地貌 ' + rows.length + ' / ' + data.size), memberManager);
    for (const { feature, matches } of rows) {
      const item = button('', null, () => locate(feature));
      item.title = feature.name_en + ' · ' + formatCoord(feature.lon, feature.lat);
      item.append(element('span', title(feature)), element('small', matches.map((t) => t.name).join(' · ')));
      list.append(item);
    }
  }
  function refresh() {
    organise();
    persist();
    updateList();
    syncEditor();
    selectionOnlyLayout = false;
    labelPlacements = null;
    render();
    updateFeatureCount();
  }
  function download() {
    const features = all().map(({ feature: f, tags }) => ({
      feature_id: f.feature_id ? String(f.feature_id) : null,
      ...(f.lunar100 ? { lunar100: f.lunar100 } : {}),
      name_zh: f.name_zh || '',
      name_en: f.name_en || f.name,
      class: f.class,
      lon: f.lon,
      lat: f.lat,
      tags,
    }));
    const indices = new Map(all().map((entry, i) => [entry, i]));
    const doc = {
      version: 4,
      autoSort: groupSort === 'name',
      sort: groupSort,
      manualOrder: groupOrder,
      creationOrder: [...registry.keys()],
      body: 'Moon',
      units: 'degrees',
      longitudePositive: 'east',
      latitudePositive: 'north',
      tags: tags().map((t) => ({
        name: t.name,
        shape: t.shape,
        color: t.color,
        enabled: t.enabled,
        auto: t.sort === 'name',
        sort: t.sort,
        order: members(t).map((e) => indices.get(e)),
        manualOrder: t.order.map((id) => indices.get(data.get(id))),
        creationOrder: t.created.map((id) => indices.get(data.get(id))),
      })),
      features,
    };
    const link = element('a');
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json;charset=utf-8' })
    );
    link.download = 'moon-feature-tags.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  // Attach only to catalogue entries, never to manually placed coordinate pins.
  function edit(f, heading) {
    const id = idOf(f),
      form = element('div', null, 'tag-editor');
    const field = element('select', null, 'tag-name');
    field.setAttribute('aria-label', '选择标签');
    const draft = element('input', null, 'tag-draft');
    draft.type = 'text';
    draft.placeholder = '新标签名';
    draft.maxLength = 40;
    draft.setAttribute('aria-label', '新标签名');
    const cancel = button('取消', 'tag-draft-cancel', () => {
      creating = false;
      sync();
      field.focus();
    });
    const pills = element('div');
    pills.className = 'pills';
    let creating = false;
    const add = button('加入标签', 'tag-add', () => {
      const name = creating ? draft.value.trim() : field.value;
      if (!name || state.selected !== f || add.disabled) return;
      active = name;
      creating = false;
      ensureTag(name);
      const entry = data.get(id) || { feature: f, tags: [] };
      if (!entry.tags.includes(name)) entry.tags.push(name);
      registry.get(name).enabled = true;
      data.set(id, entry);
      refresh();
      hydrate(entry);
    });
    function validate() {
      const name = creating ? draft.value.trim() : field.value;
      const joined = data.get(id)?.tags.includes(name);
      add.disabled = !name || joined || (creating && registry.has(name));
      add.textContent = creating
        ? registry.has(name)
          ? '已存在'
          : '新建并加入'
        : joined
          ? '已加入'
          : '加入标签';
    }
    function sync() {
      const ids = data.get(id)?.tags || [];
      if (!registry.size) creating = true;
      field.replaceChildren(...tags().map((t) => new Option(t.name, t.name)), new Option('＋ 新建标签', ''));
      field.value = registry.has(active) ? active : tags()[0]?.name || '';
      field.hidden = creating;
      draft.hidden = !creating;
      cancel.hidden = !creating || !registry.size;
      validate();
      pills.replaceChildren();
      for (const name of ids) {
        const chip = button(name + ' ×', null, () => {
          detach(data.get(id), name);
          refresh();
        });
        chip.title = '移除「' + name + '」';
        chip.style.setProperty('--tag-color', registry.get(name).color);
        pills.append(chip);
      }
    }
    field.onchange = () => {
      if (!field.value) {
        creating = true;
        draft.value = '';
        sync();
        draft.focus();
      } else {
        active = field.value;
        validate();
      }
    };
    draft.oninput = validate;
    form.onkeydown = (e) => {
      e.stopPropagation();
      if (e.isComposing || e.target !== draft) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        add.click();
      }
      if (e.key === 'Escape' && registry.size) {
        e.preventDefault();
        cancel.click();
      }
    };
    syncEditor = () => {
      if (form.isConnected) sync();
    };
    form.append(field, draft, add, cancel, pills);
    sync();
    heading.after(form);
  }
  // Custom symbols use the same projected centres as the corresponding map labels.
  const svgNS = 'http://www.w3.org/2000/svg';
  function icon(shape, highlight) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.dataset.shape = shape;
    for (const [color, width] of [
      ['#211609', 4],
      [highlight, 2],
    ]) {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', shapes.get(shape)[1]);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', width);
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('stroke-linecap', 'round');
      svg.append(path);
    }
    return svg;
  }
  let hits = [];
  const pins = new Map();
  function paint() {
    hits = [];
    const visibleIds = new Set();
    if (show)
      for (const { feature, matches } of rows) {
        const centre = labelPosition(feature),
          p = lonlatToScreen(centre.lon, centre.lat);
        if (p.visible === false || !insideScreen(p, 0)) continue;
        hits.push({ ...p, feature });

        const distinct = [
          ...new Map(matches.filter((t) => t.shape !== 'native').map((t) => [t.shape + t.color, t])).values(),
        ];
        if (!distinct.length) continue;
        const id = idOf(feature),
          signature = distinct.map((t) => t.shape + t.color).join(',');

        visibleIds.add(id);
        let ring = pins.get(id);
        if (!ring) {
          ring = element('i');
          ring.dataset.feature = feature.name_en;
          pins.set(id, ring);
          layer.append(ring);
        }
        if (ring.dataset.signature !== signature) {
          ring.dataset.signature = signature;
          ring.replaceChildren(
            ...distinct.map(({ shape, color }, index) => {
              const svg = icon(shape, color);
              if (index) svg.style.left = 13 + (index - 1) * 14 + 'px';
              return svg;
            })
          );
        }
        ring.style.left = p.x + 'px';
        ring.style.top = p.y + 'px';
      }
    for (const [id, ring] of pins)
      if (!visibleIds.has(id)) {
        ring.remove();
        pins.delete(id);
      }
  }
  function countText() {
    if (show && only) return state.labelHits.length + ' 个名称 · ' + rows.length + ' 个标签地貌';
    return null;
  }
  // A search result can omit its outline. Recover the local geometry even
  // if the standard layer is off or this feature misses the viewport quota.
  async function hydrate(entry) {
    const f = entry.feature;
    if (f.outline || !f.class) return;
    const id = idOf(f);
    try {
      const full = state.features.find((row) => row.outline && idOf(row) === id) || (await resolveFeature(f));
      if (!full?.outline || data.get(id) !== entry) return;
      entry.feature = full;
      if (show) render();
    } catch {
      /* Keep the normal point until the local layer is available. */
    }
  }
  async function hydrateSaved() {
    const pending = all().filter((e) => !e.feature.outline);
    for (let i = 0; i < pending.length; i += 4) await Promise.all(pending.slice(i, i + 4).map(hydrate));
  }
  // Native tags reuse the catalogue geometry. Split a multi-colour outline
  // into sectors without changing the map's selected outline colour.
  const drawn = new Set(),
    native = new Map();
  function textColour(f) {
    if (
      show &&
      native.size &&
      REGION_LABEL_CLASSES.has(f.class) &&
      (!state.outlines || state.outlineStyle === 'none' || !f.outline)
    )
      return native.get(idOf(f))?.[0];
  }
  function drawMarker(item) {
    if (!show || !native.size) return paintCatalogueMarker(item);
    const id = idOf(item.feature),
      colors = native.get(id);
    if (!colors) return paintCatalogueMarker(item);
    drawn.add(id);
    if (!item.feature.outline && data.get(id)?.feature.outline) {
      item = { ...item, feature: data.get(id).feature };
    }
    if (colors.length === 1) return paintCatalogueMarker(item, colors[0]);
    const { x, y } = item.screen;
    const radius = 2 * (state.width + state.height + Math.abs(x) + Math.abs(y));
    const unit = (2 * Math.PI) / colors.length;
    colors.forEach((color, index) => {
      ctx.save();
      try {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, radius, index * unit - Math.PI / 2, (index + 1) * unit - Math.PI / 2);
        ctx.closePath();
        ctx.clip();
        paintCatalogueMarker(item, color);
      } finally {
        ctx.restore();
      }
    });
  }
  function drawWithTags() {
    drawn.clear();
    if (!show || !only) {
      drawCatalogueFeatures();
      if (show && native.size) {
        const live = new Map(state.features.filter((f) => f.outline).map((f) => [idOf(f), f]));
        for (const { feature } of rows) {
          const id = idOf(feature);
          if (!native.has(id) || drawn.has(id)) continue;
          const item = visibleFeatureItem(live.get(id) || feature, false);
          if (!item) continue;
          drawFeatureMarker(item);
          if (
            REGION_LABEL_CLASSES.has(feature.class) &&
            (!state.outlines || !item.feature.outline || state.outlineStyle === 'none')
          ) {
            const placement = layoutFeatureLabel(item, [], true);
            if (placement) paintFeatureLabel(placement);
          }
        }
      }
      return;
    }
    selectionOnlyLayout = false;
    labelPlacements = null;
    state.labelHits = [];
    state.textTracks = {};
    drawnFeatures = null;
    const live = new Map(state.features.filter((f) => f.outline).map((f) => [idOf(f), f]));
    const items = rows
      .map(({ feature }) => visibleFeatureItem(live.get(idOf(feature)) || feature, false))
      .filter(Boolean);
    for (const item of items) drawFeatureMarker(item);
    const occupied = [];
    const customIds = new Set(
      rows.filter((r) => r.matches.some((t) => t.shape !== 'native')).map((r) => idOf(r.feature))
    );
    for (const { screen, partial, feature } of items) {
      if (!partial && customIds.has(idOf(feature)))
        occupied.push({ left: screen.x - 12, right: screen.x + 12, top: screen.y - 12, bottom: screen.y + 12 });
    }
    for (const item of items) {
      const custom = customIds.has(idOf(item.feature));
      const placement = layoutFeatureLabel(
        { ...item, landmark: true, radius: custom ? 0 : item.radius, marker: custom ? 11 : item.marker },
        occupied
      );
      if (!placement) continue;
      paintFeatureLabel(placement);
      if (placement.box) {
        occupied.push(placement.box);
        state.labelHits.push({ feature: item.feature, ...placement.box });
      }
    }
    updateFeatureCount();
  }
  function hitTest(x, y) {
    let closest,
      dist = show ? 12 : 8;
    for (const hit of hits) {
      const d = Math.hypot(hit.x - x, hit.y - y);
      if (d < dist) {
        dist = d;
        closest = hit.feature;
      }
    }
    if (closest) return closest;
    if (!show || !only) return undefined;
    return (
      state.labelHits.find((h) => x >= h.left - 2 && x <= h.right + 2 && y >= h.top - 2 && y <= h.bottom + 2)
        ?.feature || null
    );
  }
  organise();
  updateList();
  return { edit, drawMarker, drawWithTags, paint, hitTest, textColour, countText, hydrateSaved };
}

const featureTags = createFeatureTags();

async function boot() {
  wire();
  resizeCanvas();
  // Recheck the stage after the initial page layout has settled.
  for (const delay of [120, 400, 1200]) {
    setTimeout(() => {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 1 && rect.height > 1
          && (Math.abs(rect.width - state.width) > 0.5
              || Math.abs(rect.height - state.height) > 0.5)) {
        resizeCanvas();
      }
    }, delay);
  }
  if (!readHash()) readSavedView();
  window.addEventListener('pagehide',saveViewState);
  clampCenter();
  try {
    await Promise.all([loadHealth(), loadLayers()]);
    installSources(state.health);
    saveViewState();
    setStatus('就绪');
  } catch (error) {
    setStatus('本地地图服务连接失败：' + String(error.message || error));
    return;
  }
  featureTags.hydrateSaved();
  updatePositionReadout(state.centerLon, state.centerLat);
  render();
  scheduleFeatures();
}

boot();
