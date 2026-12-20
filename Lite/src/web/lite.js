'use strict';

let catalogue, embeddedAtlas;

function foldName(text) {
  const substitutions = {'ß':'ss','ø':'o','æ':'ae','œ':'oe','ł':'l','đ':'d'};
  return text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[ßøæœłđ]/g, ch => substitutions[ch]).trim().replace(/\s+/g,' ');
}

// The optional V5.1 table is separate from the IAU catalogue. Check the
// entire payload before using any record, including on offline file: pages.
function craterCentres(buffer) {
  const centres = new Map();
  if (!buffer || buffer.byteLength !== 62610) return centres;
  let crc = -1;
  for (const byte of new Uint8Array(buffer)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  if ((~crc >>> 0) !== 0x12828718) return centres;
  const view = new DataView(buffer);
  for (let i = 0; i < buffer.byteLength; i += 10) {
    centres.set(String(view.getUint16(i, true)), {
      lon: view.getInt32(i + 2, true) / 1e6,
      lat: view.getInt32(i + 6, true) / 1e6,
    });
  }
  return centres;
}

function indexCatalogue(data, calibration) {
  const centres = craterCentres(calibration);
  const layers = data.layers;
  layers.layers = layers.layers.filter(layer => layer.id !== 'libration');
  layers.feature_classes = layers.feature_classes.filter(key => key !== 'libration');
  const rows = data.features.filter(row => row.class !== 'libration');
  const groups = new Map(), families = new Map();
  const names = rows.map(row => {
    if (row.class === 'crater') {
      const centre = centres.get(row.feature_id);
      if (centre) row.label_center = centre;
      const parent = row.name_en.trim().replace(/\s+[A-Z]{1,2}$/, '');
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent).push(row);
    }
    return foldName([row.name,row.name_en,row.name_zh].join(' '));
  });
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const key = String(members[0].id);
    for (const row of members) row.family_id = key;
    families.set(key, members);
  }
  const exempt = new Set(['statio','lunar100','impact','albedo','imp','other','mare','lacus','sinus','palus']);
  function search(text) {
    const term = foldName(text);
    if (!term) return [];
    const hits = rows.filter((_,i) => names[i].includes(term));
    const prefix = row => foldName(row.name).startsWith(term);
    hits.sort((a,b) => prefix(b)-prefix(a) || b.diameter_km-a.diameter_km);
    return hits.slice(0,20);
  }
  function visible({west,east,south,north,classes,zoom,limit}) {
    const enabled = new Set(classes);
    const floor = [40,25,15,8,4,2,1,0.5,0][Math.max(0,Math.min(8,zoom))];
    const features = [];
    let total = 0;
    for (const row of rows) {
      if (!enabled.has(row.class)) continue;
      const {lon,lat} = row.label_center || row;
      const d = row.diameter_km;
      if (d > 0 && d < floor && !exempt.has(row.class)) continue;
      // Include formations whose rim crosses the viewport or the date line.
      const radius = Math.max(0,d || 0)*90/(Math.PI*1737.4);
      if (lat < south-radius || lat > north+radius) continue;
      const margin = Math.min(180,radius/Math.max(.05,Math.cos(lat*Math.PI/180)));
      const afterWest = lon >= west-margin, beforeEast = lon <= east+margin;
      if (!(west <= east ? afterWest && beforeEast : afterWest || beforeEast)) continue;
      total++;
      if (features.length < limit) features.push(row);
    }
    return {features,total};
  }
  return {layers,families,search,visible,count:rows.length};
}

function embeddedFile(id) {
  const node = document.getElementById(id);
  const encoded = node.textContent;
  node.remove();
  const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded)
    : Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
  return new File([bytes],id);
}

function inflate(id) {
  return new Response(embeddedFile(id).stream().pipeThrough(new DecompressionStream('gzip')));
}

async function loadLite() {
  const levels = [], plates = [];
  state.health = {levels,plates,wac:JSON.parse(document.getElementById('wac').textContent)};
  embeddedAtlas = null;
  let calibration;
  try {
    calibration = await embeddedFile('crater_labels_v5_1.bin').arrayBuffer();
  } catch { /* The original catalogue remains usable without the overlay. */ }
  catalogue = indexCatalogue(await inflate('catalog.gz').json(), calibration);
  $('fact-features').textContent = catalogue.count.toLocaleString();
  buildLayerList(catalogue.layers);
}
