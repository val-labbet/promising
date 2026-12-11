/*

The map: areas one goes into, a level at a time, and points on them, on a
background map. Leaflet (system/lib/leaflet) draws it; the areas and points are
sources in meta/data.yaml (docs/data.md).

  - map:
    - at: asked.karta             where what is chosen is kept: { län: '10', kommuner: '1080' }
    - layers: län, kommuner, kommunvalkretsar, valdistrikt
                                  sources with area: true, the outermost first
    - points: vallokaler          sources with point:, the layer at the bottom
    - all: Sverige                the name of the top, in the trail (All)
    - search: Sök område          a field that finds areas and points by name (none without it)
    - fullscreen: true            a button for the browser's full screen
    - height: 70vh                (60vh); fill: down to the bottom of the window
    - trail: false                no trail above the map (none either with an aside)
    - tiles: https://tile.openstreetmap.org/{z}/{x}/{y}.png     the background (this one
                                  without it); none: no background
    - attribution: © OpenStreetMap    who made the background, shown in a corner
    - id: karta                   needed only with more than one map on a page
    - aside:                      drawn on the map, at the left, scrolled on its own (a table);
      - funneling-table: …        the map shows what is around it, not under it

Following a table (a group or funneling-table) instead of at:

    - open: asked.öppen           the table's open rows
    - by: LÄN, KOMMUN             the table's by: one layer each, and one more for the items

The point source (the first in points:) says in data.yaml which areas an item is
in, by its fields: - areas: [ - län: LÄNSKOD, - kommuner: 'LÄNSKOD, KOMMUNKOD' ]
(the fields' values joined make the area's id). Opening Blekinge in the table
goes to Blekinge on the map, clicking Blekinge on the map opens it in the
table, and a valdistrikt opens its vallokal (open.item, the item's key with /).
The same areas: tell which areas a point belongs to everywhere, also when it lies
outside them; without them a point is in the areas whose outline it is inside.

Clicking an area goes into it: the map flies there and shows the areas of the next
layer that lie in it. A level the area is not divided into is passed over (a
kommun without kommunvalkretsar goes straight to its valdistrikt). The next layer
belongs to the chosen area when its features have the chosen layer's key with the
same value (a kommun's Länskod), and a file named with {…} is filled from the
chosen area: geo/valdistrikt/{Kommunkod}.geojson.

The areas next to the way in stay, shaded, so one can go sideways. The area one is
in has a white edge. In the last layer the area and its points are lit up, and the
map shows both.

The points are always there: dots of a pixel or two until one is at the last
layer (or close), then points one can click, those that would cover each other as
one with how many they are. Clicking one goes to it, a few hundred metres around.

The map keeps its element, and Leaflet's map in it, from one draw to the next, so
moving it and typing in its search do not draw the page again. Leaflet is given
the map once the page is drawn (Promising.drawn), when the element has a size.

*/

window.Promising ||= {};
Promising.builtins ||= {};

(() => {

  'use strict';

  const P = Promising;
  const maps = {};
  const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const ATTRIBUTION = '© OpenStreetMap';
  const WORLD = [[-85.05, -180], [85.05, 180]];
  // Points closer than this many pixels become one
  const CELL = 26;
  const HITS = 12;
  // Points to click from this zoom, or in the last layer
  const CLOSE = 11;
  // How far around a point clicked the map shows, in degrees (a few hundred metres)
  const AROUND = 0.003;

  const words = v => [].concat(v ?? []).flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
  const number = v => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  // geo/valdistrikt/{Kommunkod}.geojson, filled from the chosen area
  const fill = (file, properties) => String(file).replace(/\{([^{}]+)\}/g, (_, k) => properties?.[k] ?? '');
  const nameOf = (source, f) => String((source.name && f.properties?.[source.name]) ?? f.id ?? '');
  // Leaflet puts the attribution in as html; what the yaml says is text
  const plain = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const set = value => value !== undefined && value !== null && value !== '';
  const no = value => value === false || value === 'false';

  // An item's key, as group.js makes it: the key fields' values joined with /
  const keyOf = (source, item) => words(source.key).map(k => item[k] ?? '').join('/');

  // The areas: of a point source, by layer: { län: ['LÄNSKOD'], kommuner: ['LÄNSKOD', 'KOMMUNKOD'] }
  const areasOf = source => {
    const given = source?.areas;
    const pairs = Array.isArray(given) ? given.flatMap(e => e && typeof e === 'object' ? Object.entries(e) : [])
      : given && typeof given === 'object' ? Object.entries(given) : [];
    return Object.fromEntries(pairs.map(([layer, fields]) => [layer, words(fields)]));
  };
  // The id of the area of a layer an item is in, or null when the source does not say
  const areaOf = (source, item, layer) => {
    const fields = areasOf(source)[layer.id ?? layer];
    return fields?.length ? fields.map(k => item[k] ?? '').join('') : null;
  };

  // An area's box in degrees, [south, west, north, east], worked out once
  const boxes = new WeakMap();
  const polygonsOf = f => {
    const g = f.geometry || {};
    return g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  };
  function box (f)
  {
    let b = boxes.get(f);
    if (b) return b;
    b = [90, 180, -90, -180];
    for (const polygon of polygonsOf(f)) for (const [lon, lat] of polygon[0] || []) {
      if (lat < b[0]) b[0] = lat;
      if (lon < b[1]) b[1] = lon;
      if (lat > b[2]) b[2] = lat;
      if (lon > b[3]) b[3] = lon;
    }
    boxes.set(f, b);
    return b;
  }
  const union = list => list.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [90, 180, -90, -180]);
  const bounds = b => [[b[0], b[1]], [b[2], b[3]]];
  const around = (p, d = AROUND) => [p.lat - d, p.lon - d * 2, p.lat + d, p.lon + d * 2];

  // Whether a place lies in an area: a line from it crosses the edges an odd number of times
  function inside (f, lat, lon)
  {
    const b = box(f);
    if (lat < b[0] || lat > b[2] || lon < b[1] || lon > b[3]) return false;
    let odd = false;
    for (const polygon of polygonsOf(f)) for (const ring of polygon) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) odd = !odd;
      }
    }
    return odd;
  }

  // A point in an area: by the areas its source names, or else by the outline
  const belongs = (place, layer, f) => {
    const id = areaOf(place.source, place.item, layer);
    return id !== null ? id === String(f.id) : inside(f, place.lat, place.lon);
  };

  // A json file in data/: there, or on its way and the page drawn again when it has come
  const loaded = file => {
    const data = P.json.loaded[file];
    if (data) return data;
    P.json(file).then(() => P.draw());
    return null;
  };

  // The features of a layer below an area (all of them at the top)
  const below = (data, above) => (data?.features || []).filter(f => !above || String(f.properties?.[above.layer.key]) === String(above.feature.id));

  // A point source's places, worked out once per list
  const placesOf = new WeakMap();
  function places (source, list)
  {
    let found = placesOf.get(list);
    if (found) return found;
    const [latField, lonField] = words(source.point);
    found = [];
    for (const item of list) {
      const lat = number(item[latField]), lon = number(item[lonField]);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) continue;
      found.push({ source, item, lat, lon, name: String((source.name && item[source.name]) ?? ''), key: keyOf(source, item) });
    }
    placesOf.set(list, found);
    return found;
  }


  // ── Where one is ────────────────────────────────────────────────────────────

  // From the outermost layer in: the areas shown, and those chosen on the way, each with
  // the areas next to it (features: those of its layer in the same area above)
  function walk (layers, chosen)
  {
    const trail = [];
    let shown = null, above = null;
    for (const layer of layers) {
      if (layer.file.includes('{') && !above) continue;
      const data = loaded(fill(layer.file, above?.feature.properties));
      if (!data) return { trail, shown, loading: true };
      const features = below(data, above);
      // Not divided into this layer: on to the next
      if (!features.length) continue;
      const picked = set(chosen[layer.id]) ? features.find(f => String(f.id) === String(chosen[layer.id])) ?? null : null;
      shown = { layer, features, picked };
      if (!picked) break;
      trail.push(above = { layer, feature: picked, features });
    }
    return { trail, shown, loading: false };
  }

  // The areas a place lies in, all the way down, loading what is needed
  async function locate (m, place)
  {
    const chosen = {};
    let above = null;
    for (const layer of m.layers) {
      if (layer.file.includes('{') && !above) continue;
      const features = below(await P.json(fill(layer.file, above?.feature.properties)), above);
      if (!features.length) continue;
      const id = areaOf(place.source, place.item, layer);
      const f = (id !== null && features.find(f => String(f.id) === id)) || features.find(f => inside(f, place.lat, place.lon));
      if (!f) break;
      chosen[layer.id] = f.id;
      above = { layer, feature: f };
    }
    return chosen;
  }


  // ── What is chosen: at:, or a table's open rows ─────────────────────────────

  // { län: '10', kommuner: '1082', valdistrikt: '10820512', vallokaler: '10/82/0512' }
  function read (m, model)
  {
    if (!m.table) {
      const chosen = H.get(model, m.at);
      return chosen && typeof chosen === 'object' ? chosen : {};
    }
    const open = H.get(model, m.open) || {};
    const items = loaded(m.link.file);
    const chosen = {};
    if (!Array.isArray(items)) return chosen;
    let list = items;
    for (let i = 0; i < m.by.length; i++) {
      const field = m.by[i], layer = m.layers[i];
      if (!set(open[field]) || !layer) return chosen;
      list = list.filter(item => String(item[field] ?? '') === String(open[field]));
      if (!list.length) return chosen;
      chosen[layer.id] = areaOf(m.link, list[0], layer);
    }
    const item = set(open.item) ? list.find(i => keyOf(m.link, i) === String(open.item)) : null;
    const layer = m.layers[m.by.length];
    if (item) {
      if (layer) chosen[layer.id] = areaOf(m.link, item, layer);
      chosen[m.link.id] = String(open.item);
    }
    return chosen;
  }

  function write (m, chosen)
  {
    if (!m.table) return P.set(m.at, chosen);
    const items = P.json.loaded[m.link.file] || [];
    const open = {};
    // A point: its rows, and it
    const key = chosen[m.link.id];
    const item = set(key) ? items.find(i => keyOf(m.link, i) === String(key)) : null;
    if (item) {
      for (const field of m.by) open[field] = item[field];
      open.item = String(key);
      return P.set(m.open, open);
    }
    // Areas: the rows of the items in them
    let list = items;
    for (let i = 0; i < m.by.length; i++) {
      const layer = m.layers[i];
      if (!layer || !set(chosen[layer.id])) break;
      list = list.filter(item => areaOf(m.link, item, layer) === String(chosen[layer.id]));
      if (!list.length) break;
      open[m.by[i]] = list[0][m.by[i]];
    }
    const layer = m.layers[m.by.length];
    if (Object.keys(open).length === m.by.length && layer && set(chosen[layer.id])) {
      const one = list.find(item => areaOf(m.link, item, layer) === String(chosen[layer.id]));
      if (one) open.item = keyOf(m.link, one);
    }
    P.set(m.open, open);
  }


  // ── One map ─────────────────────────────────────────────────────────────────

  function create (id)
  {
    const m = { id, hidden: {}, term: '', leaflet: null, drawn: {} };
    m.frame = H.el('div', { class: 'promising-map-frame' });
    m.side = H.el('div', { class: 'promising-map-aside' });
    m.spin = P.spinner();
    m.stage = H.el('div', { class: 'promising-map-stage' }, m.frame, m.side, m.spin);
    m.trail = H.el('nav', { class: 'promising-map-trail' });
    m.found = H.el('ul', { class: 'promising-map-found' });
    m.search = H.el('input', {
      type: 'search', class: 'promising-map-search',
      oninput: event => { m.term = event.target.value; found(m); },
      onkeydown: event => {
        if (event.key === 'Enter') m.found.querySelector('button')?.click();
        if (event.key === 'Escape') { m.term = m.search.value = ''; found(m); }
      },
    });
    m.toggles = H.el('div', { class: 'promising-map-toggles' });
    m.info = H.el('p', { class: 'promising-map-info' });
    m.full = H.el('button', { type: 'button', class: 'promising-map-full', 'aria-label': 'Full screen',
      onclick: () => P.set('ui.fullscreen', P.model.ui.fullscreen ? false : '#map-' + id) }, '⛶');
    m.foot = H.el('div', { class: 'promising-map-foot' }, m.info, m.toggles);
    m.el = H.el('div', { class: 'promising-map', id: 'map-' + id },
      H.el('div', { class: 'promising-map-top' },
        H.el('div', { class: 'promising-map-bar' }, m.trail, m.search, m.full),
        m.found),
      m.stage,
      m.foot);
    return m;
  }

  // What the map should show, worked out while the page is drawn; Leaflet gets it afterwards
  function update (m, vars, model, raw)
  {
    m.layers = words(vars.layers).map(P.source).filter(s => s?.area && s.file);
    m.points = words(vars.points).map(P.source).filter(s => s?.point && s.file);
    m.at = String(vars.at || `ui.map.${m.id}`);
    m.link = m.points.find(s => Object.keys(areasOf(s)).length) ?? null;
    m.by = words(vars.by);
    m.open = set(vars.open) ? String(vars.open) : null;
    m.table = !!(m.open && m.by.length && m.link);
    m.tiles = set(vars.tiles) ? String(vars.tiles) : TILES;
    m.attribution = vars.attribution === undefined ? (vars.tiles ? '' : ATTRIBUTION) : String(vars.attribution);
    m.chosen = read(m, model);
    m.fill = vars.height === 'fill';
    if (!m.fill) m.el.style.setProperty('--promising-map-height', vars.height ? String(vars.height) : '60vh');
    m.search.hidden = !vars.search;
    m.search.placeholder = vars.search ? String(vars.search) : '';
    m.full.hidden = !vars.fullscreen;

    // What is drawn on the map, at the left
    const aside = (Array.isArray(raw) ? raw : []).find(n => P.render.entry(n)[0] === 'aside');
    const content = aside ? P.render.nodes(P.render.entry(aside)[1], model) : [];
    H.mount(m.side, content);
    m.side.hidden = ![...m.side.childNodes].some(n => n.nodeType === 1);
    m.trail.hidden = no(vars.trail) || !m.side.hidden;

    if (!m.layers.length) {
      m.where = null;
      m.info.textContent = 'No layers: name sources with area: true in data.yaml, - layers: län, kommuner';
      return;
    }
    m.where = walk(m.layers, m.chosen);
    trail(m, vars, m.where);
    found(m);
    H.mount(m.toggles, m.points.map(s => H.el('label',
      H.el('input', { type: 'checkbox', checked: !m.hidden[s.id], onchange: event => { m.hidden[s.id] = !event.target.checked; apply(m); } }),
      ' ', s.title ?? s.id)));
    info(m);
  }

  // Waiting for something: a file, or the areas of a point clicked
  const busy = m => !!(m.locating || m.where?.loading || (m.table && !P.json.loaded[m.link.file])
    || m.points.some(s => !m.hidden[s.id] && !P.json.loaded[s.file]));

  // Go to an area: it and the layers above it stay chosen, those below are let go
  function choose (m, layer, feature)
  {
    const chosen = {};
    for (const l of m.layers) {
      if (l === layer) break;
      if (m.chosen[l.id] !== undefined) chosen[l.id] = m.chosen[l.id];
    }
    if (layer && feature) chosen[layer.id] = feature.id;
    go(m, chosen);
  }

  // An area found anywhere: the layers above it from its own properties (a valdistrikt's Kommunkod)
  function chooseAnywhere (m, layer, feature)
  {
    const chosen = {};
    for (const l of m.layers) {
      if (l === layer) { chosen[l.id] = feature.id; break; }
      const value = feature.properties?.[l.key];
      if (set(value)) chosen[l.id] = value;
    }
    go(m, chosen);
  }

  // A point: the areas it is in, and the point itself marked; the map goes close to it
  async function pick (m, place)
  {
    m.locating = true;
    m.spin.hidden = false;
    try {
      const chosen = await locate(m, place);
      chosen[place.source.id] = place.key;
      m.close = place;
      go(m, chosen);
    } finally {
      m.locating = false;
      m.spin.hidden = !busy(m);
    }
  }

  function go (m, chosen)
  {
    m.term = '';
    m.search.value = '';
    H.mount(m.found);
    write(m, chosen);
  }

  function trail (m, vars, where)
  {
    const items = [H.el('button', { type: 'button', onclick: () => choose(m, m.layers[0], null) }, String(vars.all ?? 'All'))];
    where.trail.forEach(({ layer, feature }, i) => {
      const last = i === where.trail.length - 1;
      items.push(' › ', last
        ? H.el('strong', nameOf(layer, feature))
        : H.el('button', { type: 'button', onclick: () => choose(m, where.trail[i + 1].layer, null) }, nameOf(layer, feature)));
    });
    H.mount(m.trail, items);
  }

  function info (m)
  {
    const where = m.where;
    if (!where) return;
    m.spin.hidden = !busy(m);
    if (where.loading) return (m.info.textContent = 'Loading…');
    const shown = where.shown;
    const parts = shown && !shown.picked ? [`${shown.features.length} ${shown.layer.title ?? shown.layer.id}`] : [];
    for (const [s, n] of Object.entries(m.counts || {})) parts.push(`${n} ${s}`);
    m.info.textContent = parts.join(' · ');
  }


  // ── Search ──────────────────────────────────────────────────────────────────

  // The files of a layer that have come: the one, or those of a {…} file loaded so far
  function filesOf (m, layer)
  {
    if (!layer.file.includes('{')) {
      const data = P.json.loaded[layer.file];
      if (!data) P.json(layer.file).then(() => found(m));
      return data ? [data] : [];
    }
    const pattern = new RegExp('^' + layer.file.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^{}]+\}/g, '[^/]+') + '$');
    return Object.keys(P.json.loaded).filter(file => pattern.test(file)).map(file => P.json.loaded[file]);
  }

  // Areas of every layer, and points, whose names hold what was typed: those in the area
  // one is in first, the others shaded
  function found (m)
  {
    const term = m.term.trim().toLowerCase();
    if (!term || !m.where) return H.mount(m.found);
    const last = m.where.trail.at(-1);
    const hits = [];
    m.layers.forEach((layer, depth) => {
      for (const data of filesOf(m, layer)) for (const f of data.features || []) {
        const name = nameOf(layer, f);
        const at = name.toLowerCase().indexOf(term);
        if (at < 0) continue;
        const within = !last || f === last.feature || String(f.properties?.[last.layer.key]) === String(last.feature.id);
        hits.push({ name, kind: layer.title ?? layer.id, within, depth, at, go: () => chooseAnywhere(m, layer, f) });
      }
    });
    for (const s of m.points) {
      const list = P.json.loaded[s.file];
      if (!Array.isArray(list)) continue;
      // One hit for a place that is several points (a school for three valdistrikt)
      const seen = new Set();
      for (const place of places(s, list)) {
        const at = place.name.toLowerCase().indexOf(term);
        const same = `${place.name} ${place.lat.toFixed(4)} ${place.lon.toFixed(4)}`;
        if (at < 0 || seen.has(same)) continue;
        seen.add(same);
        const within = !last || belongs(place, last.layer, last.feature);
        hits.push({ name: place.name, kind: s.title ?? s.id, within, depth: m.layers.length, at, go: () => pick(m, place) });
      }
    }
    // In the area first, then names that begin with it, then the outer layers
    hits.sort((a, b) => (b.within - a.within) || ((a.at > 0) - (b.at > 0)) || (a.depth - b.depth) || a.name.localeCompare(b.name, 'sv'));
    H.mount(m.found, hits.length
      ? hits.slice(0, HITS).map(hit => H.el('li', { class: hit.within ? null : 'promising-map-outside' },
        H.el('button', { type: 'button', onclick: hit.go }, hit.name), ' ', H.el('small', hit.kind)))
      : H.el('li', H.el('em', '–')));
  }


  // ── Leaflet ─────────────────────────────────────────────────────────────────

  // Panes, bottom up: shaded areas, the areas one can go into, the edge of the one one is in, points
  const PANES = [['promising-shaded', 410], ['promising-areas', 420], ['promising-mine', 430], ['promising-points', 440]];

  function start (m)
  {
    const map = m.leaflet = new L.LeafletMap(m.frame, {
      zoomSnap: 0, zoomDelta: 0.5, scrollWheelZoom: false,
      // Never past the edge of the world
      maxBounds: WORLD, maxBoundsViscosity: 1,
    });
    wheel(map);
    map.zoomControl?.setPosition('bottomright');
    for (const [name, z] of PANES) map.createPane(name).style.zIndex = z;
    m.canvas = new L.Canvas({ pane: 'promising-points', padding: 0.2 });
    if (m.tiles && m.tiles !== 'none') {
      new L.TileLayer(m.tiles, { maxZoom: 19, noWrap: true, attribution: plain(m.attribution) }).addTo(map);
    }
    map.setView([62, 16], 4);
    // Points become one, or apart again, once one has stopped zooming
    let later = 0;
    map.on('zoomend', () => { clearTimeout(later); later = setTimeout(() => points(m, true), 120); });
    // A new size (full screen, the panel opening) is told to Leaflet
    if (window.ResizeObserver) new ResizeObserver(() => sized(m)).observe(m.frame);
  }

  // Leaflet told the size, when there is one (not while the page is away), and how far out
  // one may zoom: until the world fills the frame
  function sized (m)
  {
    const map = m.leaflet;
    if (!map || !m.frame.clientWidth || !m.frame.clientHeight) return false;
    map.invalidateSize({ pan: false });
    map.setMinZoom(Math.max(0, map.getBoundsZoom(WORLD, true)));
    return true;
  }

  // Zooming with the wheel the way flyTo moves: a little every frame, towards where the wheel
  // wants to be, around the pointer, with the map drawn anew only when it stops. Leaflet's own
  // wheel zoom draws everything anew for every turn of the wheel. Uses Leaflet's _move,
  // _moveStart, _moveEnd and _stop, as its flyTo does (2.0.0-beta.6).
  function wheel (map)
  {
    let target = null, point = null, anchor = null, frame = 0;
    const step = () => {
      const zoom = map.getZoom();
      const next = Math.abs(target - zoom) < 0.003 ? target : zoom + (target - zoom) * 0.28;
      const center = map.unproject(map.project(anchor, next).subtract(point).add(map.getSize().divideBy(2)), next);
      if (next === target) {
        map._move(center, next);
        map._moveEnd(true);
        target = null;
        frame = 0;
        return;
      }
      map._move(center, next, { flyTo: true });
      frame = requestAnimationFrame(step);
    };
    map.getContainer().addEventListener('wheel', event => {
      event.preventDefault();
      // Lines and pages to pixels; a pinch on a trackpad comes as the wheel with ctrl
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
      point = map.pointerEventToContainerPoint(event);
      anchor = map.containerPointToLatLng(point);
      if (target === null) {
        map._stop();
        map._moveStart(true, false);
        target = map.getZoom();
      }
      target = Math.min(map.getMaxZoom(), Math.max(map.getMinZoom(), target - pixels / (event.ctrlKey ? 100 : 250)));
      frame ||= requestAnimationFrame(step);
    }, { passive: false });
  }

  const swap = (m, name, layer) => {
    m.drawn[name]?.remove();
    m.drawn[name] = layer;
    layer?.addTo(m.leaflet);
  };

  // Areas as one Leaflet layer, each feature with the layer (source) it belongs to
  function areas (list, pane, style, click)
  {
    if (!list.length) return null;
    const layerOf = new Map(list);
    return new L.GeoJSON({ type: 'FeatureCollection', features: list.map(([f]) => f) }, {
      pane, smoothFactor: 1.5,
      style: f => style(f, layerOf.get(f)),
      onEachFeature: (f, layer) => {
        layer.bindTooltip(H.el('span', nameOf(layerOf.get(f), f)), { sticky: true });
        layer.on('click', () => click(layerOf.get(f), f));
      },
    });
  }

  // The places of the points one sees, by source
  const shownPlaces = m => m.points.filter(s => !m.hidden[s.id]).map(s => [s, P.json.loaded[s.file]])
    .filter(([, list]) => Array.isArray(list)).map(([s, list]) => [s, places(s, list)]);

  // The last area chosen when it is the last there is: it and its points are lit up
  const deepest = where => {
    const last = where?.trail.at(-1);
    return last && last.feature === where.shown?.picked ? last : null;
  };

  // The map down to the bottom of the window (height: fill)
  function fit (m)
  {
    if (!m.fill || P.model.ui.fullscreen) return;
    const top = m.stage.getBoundingClientRect().top + window.scrollY;
    const height = Math.max(280, window.innerHeight - top - m.foot.offsetHeight - 16);
    m.el.style.setProperty('--promising-map-height', height + 'px');
  }

  // Leaflet gets what update worked out: only the parts that have changed are made anew
  function apply (m)
  {
    if (!window.L || !m.el.isConnected) return;
    fit(m);
    if (!m.leaflet) start(m);
    // The size first: a map back on the page after another one still has the size of none
    if (!sized(m)) return;
    const where = m.where;
    if (!where || where.loading) return;
    const { trail, shown } = where;
    const last = trail.at(-1);
    const lit = deepest(where);

    const areasKey = JSON.stringify([trail.map(t => [t.layer.id, t.feature.id]), shown?.layer.id, shown?.features.length, shown?.features[0]?.id]);
    if (areasKey !== m.areasKey) {
      m.areasKey = areasKey;
      // Next to the way in, shaded: one can go sideways
      swap(m, 'shaded', areas(
        trail.flatMap(t => t.features.filter(f => f !== t.feature).map(f => [f, t.layer])),
        'promising-shaded',
        () => ({ className: 'promising-map-shaded', color: '#444', weight: 0.8, fillColor: '#1d2430', fillOpacity: 0.32 }),
        (layer, f) => choose(m, layer, f)));
      // The areas one can go into, coloured
      const open = shown && !shown.picked ? shown.features : [];
      swap(m, 'areas', areas(
        open.map(f => [f, shown.layer]),
        'promising-areas',
        f => ({ className: 'promising-map-area', color: '#223', weight: 1,
          fillColor: `hsl(${(open.indexOf(f) * 47) % 360} 55% 55%)`, fillOpacity: 0.22 }),
        (layer, f) => choose(m, layer, f)));
      // The area one is in: a white edge on a dark one, as a shadow
      swap(m, 'mine', last ? new L.LayerGroup([
        new L.GeoJSON(last.feature, { pane: 'promising-mine', interactive: false, style: { color: '#000', opacity: 0.35, weight: 8, fill: false } }),
        new L.GeoJSON(last.feature, { pane: 'promising-mine', interactive: false,
          style: { className: 'promising-map-mine', color: '#fff', weight: 3, fill: last === lit, fillColor: '#fff', fillOpacity: 0.12 } }),
      ]) : null);
    }

    points(m, false);
    info(m);

    // To the area chosen, when it is another than before; what was moved by hand stays.
    // The last area with its points; a point clicked, close.
    const place = JSON.stringify([trail.map(t => [t.layer.id, t.feature.id]), m.points.map(s => m.chosen[s.id] ?? null)]);
    if (place !== m.place) {
      let target = last ? box(last.feature) : shown ? union(shown.features.map(box)) : null;
      if (lit) {
        const mine = shownPlaces(m).flatMap(([, list]) => list.filter(p => belongs(p, lit.layer, lit.feature)));
        if (mine.length) target = union([target, ...mine.map(p => around(p, 0.0005))]);
      }
      if (m.close) target = around(m.close);
      m.close = null;
      if (target) {
        const side = m.side.hidden ? 0 : m.side.offsetWidth;
        const padding = { paddingTopLeft: [side + 16, 16], paddingBottomRight: [16, 16], maxZoom: 17 };
        if (m.place === undefined) m.leaflet.fitBounds(bounds(target), { ...padding, animate: false });
        else m.leaflet.flyToBounds(bounds(target), { ...padding, duration: 0.6 });
      }
      m.place = place;
      // The row of what is chosen in sight in the aside
      const row = [...m.side.querySelectorAll('[data-open]')].at(-1);
      if (row && !m.side.hidden) {
        const r = row.getBoundingClientRect(), s = m.side.getBoundingClientRect();
        if (r.top < s.top || r.bottom > s.bottom) m.side.scrollTop += r.top - s.top - s.height / 3;
      }
    }
  }

  // The points: dots until one is close; then bright in the area one is in, shaded outside it,
  // those of the last area and the one chosen lit up, and those that would cover each other
  // as one, with how many they are
  function points (m, zoomed)
  {
    const where = m.where;
    const last = where?.trail.at(-1);
    const lit = deepest(where);
    const zoom = m.leaflet.getZoom();
    const close = zoom >= CLOSE || where?.shown?.layer === m.layers.at(-1);
    const lists = m.points.filter(s => !m.hidden[s.id]).map(s => [s, loaded(s.file)]);
    const key = JSON.stringify([lists.map(([s, list]) => s.id + (list ? '' : '…')), last && [last.layer.id, last.feature.id],
      !!lit, m.points.map(s => m.chosen[s.id] ?? null)]);
    if (key === m.pointsKey && close === m.pointsClose && (!zoomed || !close || zoom === m.pointsZoom)) return;
    m.pointsZoom = zoom;
    m.pointsClose = close;
    // Which are in the area: worked out when it changes, not when one zooms
    if (key !== m.pointsKey) {
      m.pointsKey = key;
      m.states = new Map();
      m.counts = {};
      for (const [s, list] of lists) {
        if (!Array.isArray(list)) continue;
        let n = 0;
        for (const place of places(s, list)) {
          const state = String(m.chosen[s.id] ?? '') === place.key ? 'chosen'
            : !last ? 'in' : belongs(place, last.layer, last.feature) ? (lit ? 'chosen' : 'in') : 'out';
          if (state !== 'out') n++;
          m.states.set(place, state);
        }
        if (last) m.counts[s.title ?? s.id] = n;
      }
    }

    const dots = [];
    // Far out: a pixel or two, not to click; only the areas are
    if (!close) {
      for (const [s, list] of lists) {
        if (!Array.isArray(list)) continue;
        for (const place of places(s, list)) {
          const state = m.states.get(place);
          dots.push(new L.CircleMarker([place.lat, place.lon], {
            renderer: m.canvas, pane: 'promising-points', interactive: state === 'chosen',
            radius: state === 'chosen' ? 6 : 1.2, stroke: state === 'chosen', color: '#fff', weight: 2,
            fillColor: state === 'out' ? '#6b7280' : '#c0392b', fillOpacity: state === 'out' ? 0.5 : 0.9,
          }));
        }
      }
      return swap(m, 'points', dots.length ? new L.LayerGroup(dots) : null);
    }

    const cells = new Map();
    for (const [s, list] of lists) {
      if (!Array.isArray(list)) continue;
      for (const place of places(s, list)) {
        const state = m.states.get(place);
        const p = m.leaflet.project([place.lat, place.lon], zoom);
        const cell = `${state} ${Math.floor(p.x / CELL)} ${Math.floor(p.y / CELL)}`;
        if (!cells.has(cell)) cells.set(cell, { state, places: [] });
        cells.get(cell).places.push(place);
      }
    }
    for (const { state, places } of cells.values()) {
      const names = H.el('span', { class: 'promising-map-names' }, places.slice(0, 6).map(p => H.el('span', p.name)),
        places.length > 6 ? H.el('span', `… ${places.length - 6} more`) : null);
      if (places.length === 1) {
        const [place] = places;
        dots.push(new L.CircleMarker([place.lat, place.lon], {
          renderer: m.canvas, pane: 'promising-points',
          radius: state === 'chosen' ? 8 : state === 'in' ? 5 : 3.5,
          color: '#fff', weight: state === 'chosen' ? 3 : 1,
          fillColor: state === 'out' ? '#6b7280' : '#c0392b', fillOpacity: state === 'out' ? 0.55 : 0.95,
        }).bindTooltip(names).on('click', () => pick(m, place)));
        continue;
      }
      // Several: one marker with how many; in at the same place, closer if they are apart
      const s = union(places.map(p => [p.lat, p.lon, p.lat, p.lon]));
      const same = s[2] - s[0] < 1e-4 && s[3] - s[1] < 1e-4;
      const size = Math.round(20 + 6 * Math.log10(places.length));
      dots.push(new L.Marker([(s[0] + s[2]) / 2, (s[1] + s[3]) / 2], {
        icon: new L.DivIcon({
          className: `promising-map-cluster promising-map-${state}`, iconSize: [size, size],
          html: H.el('span', String(places.length)),
        }),
      }).bindTooltip(names).on('click', () => same
        ? pick(m, places[0])
        : m.leaflet.flyToBounds(bounds(s), { padding: [40, 40], maxZoom: 16, duration: 0.5 })));
    }
    swap(m, 'points', dots.length ? new L.LayerGroup(dots) : null);
  }

  P.builtins.map = (vars, model, raw) => {
    const id = String(vars.id || 'map');
    const m = maps[id] ||= create(id);
    update(m, vars, model, raw);
    return m.el;
  };

  // After every draw: the maps on the page get what they should show
  P.drawn(() => {
    if (!window.L) {
      for (const m of Object.values(maps)) if (m.el.isConnected) m.info.textContent = 'Leaflet is not loaded (system/lib/leaflet).';
      return;
    }
    for (const m of Object.values(maps)) apply(m);
  });
  addEventListener('resize', () => { for (const m of Object.values(maps)) if (m.el.isConnected) fit(m); });

})();
