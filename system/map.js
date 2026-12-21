/*

The map: areas one goes into, a level at a time, and points on them, on a
background map, with a table of the same areas beside it, its legend. Leaflet
(system/lib/leaflet) draws the map; the areas and points are sources in
meta/data.yaml (docs/data.md, docs/map.md).

  - map:
    - at: asked.karta             where what is marked is kept: { län: '10', kommuner: '1080,1082' }
    - layers: rike, län, kommuner, valdistrikt
                                  sources with area: true, the outermost first
    - points: vallokaler          sources with point:, the layer at the bottom
    - cluster: false              points close to each other lie on each other (true: as one,
                                  with how many they are)
    - point-rows: true            in the legend, the points of a marked area of the last layer
                                  as rows of their own, a level below it (not in its row)
    - all: Hela landet            the name of the top, in the legend and the trail (All)
    - legend: true                the table of the areas, on the map at the left
    - search: asked.sök           a field whose text filters the legend and the map, kept there
    - placeholder: Sök område     the field's text while it is empty
    - search-min: 3               the letters before it searches (1); Enter searches anyway
    - search-hint: '{n} more…'    what it says until then
    - search-outside: asked.filter.sökning
                                  what does not hold what was typed, in the legend: solo (left
                                  out), spotlight (behind a row of how many, to open), beacon
                                  (grey, where it is; without it)
    - search-more: '{n} more'     the text of that row
    - item-page: vallokal         a point's page, linked from its row in the legend …
    - item-param: valdistrikt     … with its key (its source's key: joined by /)
    - item-info: [ - ADRESS2: Adress, - ÖPPETTID: Öppet ]     what a point's row tells
    - item-link: Mer om vallokalen                            the link's text
    - home: [ - län: asked.filter.län, - kommuner: asked.filter.kommun ]
                                  one's own area of a layer: where it is in the model
    - home-if: asked.filter.fokus == på     whether there is one's own area (yes without it)
    - home-until: asked.filter.fokus        one's own areas only down to this layer (its id),
                                  none when it is no layer's (av)
    - around: asked.filter.utanför
                                  how much is seen around the innermost of them: solo (only
                                  it), spotlight (it and the way to it), beacon (everything,
                                  it marked); or for each layer: [ - län: asked.filter.län-runt ]
    - legend-if: asked.visa in (tabell)     whether the legend, the map and the field are
    - map-if: asked.visa in (karta)         shown (yes without them), as an if: says it
    - search-if: asked.visa in (sök)
    - fullscreen: true            a button for the browser's full screen
    - height: 70vh                (60vh); fill: down to the bottom of the window
    - trail: false                no trail above the map (none either with the legend)
    - tiles: https://tile.openstreetmap.org/{z}/{x}/{y}.png     the background (this one
                                  without it); none: no background
    - attribution: © OpenStreetMap    who made the background, shown in a corner
    - id: karta                   needed only with more than one map on a page

What is marked: the whole of the top at first, then the area clicked, or several
of one level with shift (or ctrl, cmd) held. Each marked area has its parts, the
areas of the next layer in it, each with a colour of its own along the inside of
its edge. The areas next to the way in are shaded, so one can go sideways. The
legend shows the same: each level on the way in, and each marked row with its
parts in a box of its own. Rows and areas have the same classes (promising-marked,
-part, -shaded, -hover, -dim), and each row a small picture of its area.

A level the area is not divided into is passed over, and so is a level of one area
(rike, Gotland's one kommun). The next layer belongs to the marked area when its
features have the marked layer's key with the same value (a kommun's Länskod), and
a file named with {…} is filled from the marked area: geo/valdistrikt/{Kommunkod}.geojson.

The points are always on the map, growing as one zooms in, those that would cover
each other as one with how many they are. In the legend a row of the last layer has
its points; clicking one goes to it, and a row below tells about it. Which area a
point is in: its source's areas: in data.yaml, or else the outline it is inside.

Searching looks in what is marked: with the legend it keeps the rows that hold what
was typed, without it a list of what was found; on the map the parts and points
that hold it.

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
  // Points to click from this zoom, or in the last layer
  const CLOSE = 11;
  // How far around a point clicked the map shows, in degrees (a few hundred metres)
  const AROUND = 0.003;
  // Rows in the legend at most, hits in the list, and files fetched at most for one search
  const ROWS = 400;
  const HITS = 12;
  const FETCH = 8;
  // How long typing waits before it filters, and before what is typed goes into the model
  const FILTERING = 150;
  const TYPING = 700;
  // The legend's width: at least, and remembered for the viewer
  const NARROWEST = 200;
  const WIDTH_KEY = 'promising-legend-width';

  const words = v => [].concat(v ?? []).flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
  const number = v => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  // geo/valdistrikt/{Kommunkod}.geojson, filled from the marked area
  const fill = (file, properties) => String(file).replace(/\{([^{}]+)\}/g, (_, k) => properties?.[k] ?? '');
  const nameOf = (source, f) => String((source.name && f.properties?.[source.name]) ?? f.id ?? '');
  const lower = s => String(s).toLowerCase();
  // Leaflet puts the attribution in as html; what the yaml says is text
  const plain = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const set = value => value !== undefined && value !== null && value !== '';
  const no = value => value === false || value === 'false';
  const sorted = (layer, list) => [...list].sort((a, b) => nameOf(layer, a).localeCompare(nameOf(layer, b), 'sv'));
  const keyOfArea = (layer, f) => layer.id + ':' + f.id;
  const keyOfPoint = place => place.source.id + ':' + place.key;
  // A css variable of the map (or of the page while the map is not on it): --promising-…
  const css = (m, name, fallback) => {
    const value = getComputedStyle(m?.el?.isConnected ? m.el : document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  };
  const cssNumber = (m, name, fallback) => {
    const n = parseFloat(css(m, name, ''));
    return Number.isFinite(n) ? n : fallback;
  };
  // Which areas border on each other: those that share at least two corners (the borders
  // from ../valgeografi are joined, so neighbours share their corners exactly). Worked out once
  // for each list of areas.
  const neighbourhoods = new Map();
  function neighbours (features)
  {
    const key = features.map(f => f.id).join();
    let found = neighbourhoods.get(key);
    if (found) return found;
    const corners = new Map();
    features.forEach((f, i) => {
      for (const polygon of polygonsOf(f)) for (const ring of polygon) for (const [x, y] of ring) {
        const c = x + ' ' + y;
        if (!corners.has(c)) corners.set(c, new Set());
        corners.get(c).add(i);
      }
    });
    const shared = new Map();
    for (const owners of corners.values()) {
      if (owners.size < 2) continue;
      const list = [...owners];
      for (const a of list) for (const b of list) if (a < b) shared.set(a + ' ' + b, (shared.get(a + ' ' + b) || 0) + 1);
    }
    found = features.map(() => new Set());
    for (const [pair, n] of shared) {
      if (n < 2) continue;
      const [a, b] = pair.split(' ').map(Number);
      found[a].add(b);
      found[b].add(a);
    }
    if (neighbourhoods.size > 50) neighbourhoods.clear();
    neighbourhoods.set(key, found);
    return found;
  }

  // A colour for each area, unlike those of its neighbours: --promising-band-colours hues round
  // the colour circle from --promising-band-hue. The areas with the most neighbours first, each
  // the hue farthest from those of its neighbours already coloured (and the least used of those).
  function colouring (m, features)
  {
    const hue = cssNumber(m, '--promising-band-hue', 210);
    const count = Math.max(2, Math.round(cssNumber(m, '--promising-band-colours', 8)));
    const saturation = css(m, '--promising-band-saturation', '70%');
    const lightness = css(m, '--promising-band-lightness', '42%');
    const near = neighbours(features);
    const chosen = new Array(features.length).fill(-1);
    const used = new Array(count).fill(0);
    const apart = (a, b) => Math.min((a - b + count) % count, (b - a + count) % count);
    const order = features.map((_, i) => i).sort((a, b) => near[b].size - near[a].size || String(features[a].id).localeCompare(String(features[b].id)));
    for (const i of order) {
      const around = [...near[i]].map(j => chosen[j]).filter(c => c >= 0);
      let best = 0, score = -Infinity;
      for (let c = 0; c < count; c++) {
        const distance = around.length ? Math.min(...around.map(a => apart(a, c))) : count;
        const s = distance * 1000 - used[c];
        if (s > score) { score = s; best = c; }
      }
      chosen[i] = best;
      used[best]++;
    }
    return new Map(features.map((f, i) => [f, `hsl(${Math.round((hue + chosen[i] * 360 / count) % 360)} ${saturation} ${lightness})`]));
  }
  // - item-info: [ - ADRESS2: Adress ] or ADRESS2, ÖPPETTID: [field, label] pairs
  const pairs = v => Array.isArray(v) && v.some(x => x && typeof x === 'object')
    ? v.flatMap(x => x && typeof x === 'object' ? Object.entries(x) : [[x, x]]).map(([k, l]) => [String(k), String(l)])
    : v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).map(([k, l]) => [String(k), String(l)])
      : words(v).map(x => [x, x]);
  // The viewer's own, in the browser: may be missing
  const storage = (key, value) => {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch { /* none here */ }
    return null;
  };

  // An item's key, as group.js makes it: the key fields' values joined with /
  const keyOf = (source, item) => words(source.key).map(k => item[k] ?? '').join('/');

  // Which area of a layer an item is in, by its source's areas: in data.yaml (core.js)
  const areasOf = source => P.areas_of(source);
  const areaOf = (source, item, layer) => P.area_of(source, item, layer);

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
  // What the map shows of an area: its box, but for one across the 180th meridian (the USA's
  // Aleutians, Russia's far east, Fiji) only the parts on the side of its largest part, so
  // the map goes to it and not to the whole world
  const views = new WeakMap();
  function view (f)
  {
    let v = views.get(f);
    if (v) return v;
    v = box(f);
    if (v[3] - v[1] > 180) {
      const parts = polygonsOf(f).map(polygon => {
        const b = [90, 180, -90, -180];
        for (const [lon, lat] of polygon[0] || []) {
          b[0] = Math.min(b[0], lat); b[1] = Math.min(b[1], lon); b[2] = Math.max(b[2], lat); b[3] = Math.max(b[3], lon);
        }
        return b;
      });
      const largest = parts.reduce((a, b) => (b[2] - b[0]) * (b[3] - b[1]) > (a[2] - a[0]) * (a[3] - a[1]) ? b : a);
      const east = largest[1] + largest[3] > 0;
      v = union(parts.filter(b => (b[1] + b[3] > 0) === east));
    }
    views.set(f, v);
    return v;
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

  // The page drawn again once, however many files have come at the same time (two asking for
  // one file, the walk in and the parts, would draw it twice, the second time taking away
  // what the first started, e.g. the parts unfolding)
  let drawing = false;
  const redraw = () => {
    if (drawing) return;
    drawing = true;
    Promise.resolve().then(() => {
      drawing = false;
      P.draw();
    });
  };

  // A json file in data/: there, or on its way and the page drawn again when it has come
  const loaded = file => {
    const data = P.json.loaded[file];
    if (data) return data;
    P.json(file).then(redraw);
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
    // Those without a place on the map (no latitude) are still listed in the legend
    for (const item of list) {
      const lat = number(item[latField]), lon = number(item[lonField]);
      const located = Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
      found.push({ source, item, lat: located ? lat : NaN, lon: located ? lon : NaN, located,
        name: String((source.name && item[source.name]) ?? ''), key: keyOf(source, item) });
    }
    placesOf.set(list, found);
    return found;
  }

  // A point source's places by the area of a layer they are in, by its areas:, worked out once
  const indexes = new WeakMap();
  function indexOf (source, list, layer)
  {
    let all = indexes.get(list);
    if (!all) indexes.set(list, all = new Map());
    let index = all.get(layer.id);
    if (index) return index;
    index = new Map();
    for (const place of places(source, list)) {
      const id = areaOf(source, place.item, layer);
      if (id === null) continue;
      if (!index.has(id)) index.set(id, []);
      index.get(id).push(place);
    }
    all.set(layer.id, index);
    return index;
  }


  // ── Where one is ────────────────────────────────────────────────────────────

  // From the outermost layer in, the areas picked on the way, each with the areas next to it
  // (features: those of its layer in the same area above). Several picked at one level are
  // the last. A level of one area is gone into by itself (auto); at the top it is the whole,
  // and the next layer is all of it, not those with its key.
  function walk (layers, chosen)
  {
    const trail = [];
    let above = null;
    for (const layer of layers) {
      if (layer.file.includes('{') && !above) continue;
      const data = loaded(fill(layer.file, above?.feature.properties));
      if (!data) return { trail, loading: true };
      const features = below(data, above);
      // Not divided into this layer: on to the next
      if (!features.length) continue;
      const ids = words(chosen[layer.id]);
      const picked = ids.length ? features.filter(f => ids.includes(String(f.id))) : features.length === 1 ? [features[0]] : [];
      if (!picked.length) break;
      const auto = !ids.length && features.length === 1;
      const step = { layer, feature: picked[0], picked, features, auto, whole: auto && !above };
      trail.push(step);
      if (picked.length > 1) break;
      if (!step.whole) above = step;
    }
    return { trail, loading: false };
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
      const f = features.length === 1 ? features[0]
        : (id !== null && features.find(f => String(f.id) === id)) || features.find(f => inside(f, place.lat, place.lon));
      if (!f) break;
      // A level of one is gone into by itself; the whole at the top holds all of the next
      if (features.length > 1) chosen[layer.id] = f.id;
      if (features.length > 1 || above) above = { layer, feature: f };
    }
    return chosen;
  }

  // The areas of the next layer in an area: { layer, features }, null when there are none,
  // undefined while a file is on its way. fetch() says whether to fetch one that has not come.
  function partsOf (m, layer, f, fetch, whole = false)
  {
    for (const l of m.layers.slice(m.layers.indexOf(layer) + 1)) {
      if (l.file.includes('{') && whole) continue;
      const file = fill(l.file, f.properties);
      const data = P.json.loaded[file];
      if (!data) {
        if (!m.asked.has(file) && fetch?.()) {
          m.asked.add(file);
          P.json(file).then(redraw);
        }
        return undefined;
      }
      const features = below(data, whole ? null : { layer, feature: f });
      if (!features.length) continue;
      // One area: what is in it
      if (features.length === 1) return partsOf(m, l, features[0], fetch) ?? { layer: l, features };
      return { layer: l, features };
    }
    return null;
  }

  // The places of the points one sees, by source
  const shownPlaces = m => m.points.filter(s => !m.hidden[s.id]).map(s => [s, P.json.loaded[s.file]])
    .filter(([, list]) => Array.isArray(list)).map(([s, list]) => [s, places(s, list), list]);

  // The places in an area, by the areas their source names or else by the outline
  function placesIn (m, layer, f)
  {
    const key = keyOfArea(layer, f);
    let found = m.within.get(key);
    if (found) return found;
    found = [];
    for (const [s, list, raw] of shownPlaces(m)) {
      if (areasOf(s)[layer.id]?.length) found.push(...(indexOf(s, raw, layer).get(String(f.id)) || []));
      else for (const place of list) if (inside(f, place.lat, place.lon)) found.push(place);
    }
    m.within.set(key, found);
    return found;
  }

  // Whether a place is in the world one sees (one's own area, when it is alone)
  const seen = (m, place) => !m.bound || belongs(place, m.bound.layer, m.bound.feature);
  // The places in what is marked (all one sees at the top)
  const markedPlaces = m => m.held.some(k => !k.whole) ? m.held.flatMap(k => placesIn(m, k.layer, k.feature))
    : shownPlaces(m).flatMap(([, list]) => list).filter(p => seen(m, p));

  // What was typed is in a place's name
  const pointHit = (m, place) => !m.find || lower(place.name).includes(m.find);

  // What was typed is in an area's name, or in the name of a point or an area in it (of the
  // files that have come)
  function hits (m, layer, f)
  {
    if (!m.find) return true;
    const key = keyOfArea(layer, f);
    let hit = m.hits.get(key);
    if (hit !== undefined) return hit;
    hit = lower(nameOf(layer, f)).includes(m.find) || placesIn(m, layer, f).some(p => pointHit(m, p));
    if (!hit) {
      const parts = partsOf(m, layer, f);
      hit = !!parts?.features.some(c => hits(m, parts.layer, c));
    }
    m.hits.set(key, hit);
    return hit;
  }


  // ── What is marked, one's own area, and how much around it ──────────────────

  // From what is chosen: the way in, what is marked and its parts. solo: the world is one's
  // own area. spotlight: it and the way to it, nothing beside, while one is in it.
  function understand (m)
  {
    const chosen = { ...m.chosen };
    const mine = m.layers.filter(l => set(m.home[l.id]));
    const solo = mine.filter(l => m.around[l.id] === 'solo').at(-1) ?? null;
    // Solo: what is chosen is in one's own area, or it is one's own area
    if (solo) {
      const upto = m.layers.slice(0, m.layers.indexOf(solo) + 1).filter(l => set(m.home[l.id]));
      if (!upto.every(l => words(chosen[l.id]).join() === String(m.home[l.id]))) {
        for (const k of Object.keys(chosen)) delete chosen[k];
        for (const l of upto) chosen[l.id] = m.home[l.id];
      }
    }
    m.where = walk(m.layers, chosen);
    const trail = m.where.trail;
    const at = layer => trail.findIndex(t => t.layer === layer);
    // The level the legend starts at (solo), and up to which nothing is beside the way in
    m.top = solo ? at(solo) : -1;
    m.bound = solo && m.top >= 0 ? { layer: solo, feature: trail[m.top].feature } : null;
    m.alone = m.top;
    // Spotlight (undanstoppat): down to one's own area's level, only the way in, nothing beside
    // it, wherever one has gone; the rest is reached from the rows above (Hela landet opens
    // all the län). The points are those of the deepest area on the way there.
    const spot = mine.filter(l => m.around[l.id] === 'spotlight' && m.layers.indexOf(l) > (solo ? m.layers.indexOf(solo) : -1)).at(-1);
    if (spot) {
      const upto = m.layers.indexOf(spot);
      trail.forEach((t, i) => { if (m.layers.indexOf(t.layer) <= upto && i > m.alone) m.alone = i; });
      const t = trail[m.alone];
      if (!m.bound && t && !t.whole && t.picked.length === 1) m.bound = { layer: t.layer, feature: t.feature };
    }
    const last = trail.at(-1);
    m.marked = last ? last.picked.map(feature => ({ layer: last.layer, feature, whole: last.whole })) : [];
    // What the marked row holds: the marked areas, or, when the last was gone into by itself
    // (Sorsele's one valdistrikt), the one above it, so its points are all in it
    const row = trail.filter((t, i) => !t.auto && i > m.top).at(-1);
    m.held = last?.auto && !last.whole && row ? row.picked.map(feature => ({ layer: row.layer, feature, whole: false })) : m.marked;
    // Each marked area's parts, sorted, each with a colour unlike its neighbours' (also those
    // of another marked area); nothing marked: the first layer
    const listed = (layer, features) => sorted(layer, features).map(f => ({ layer, feature: f, colour: null }));
    m.parts = [];
    for (const k of m.marked) {
      const parts = partsOf(m, k.layer, k.feature, () => true, k.whole);
      if (parts === undefined) m.where.loading = true;
      k.parts = parts ? listed(parts.layer, parts.features) : [];
      m.parts.push(...k.parts);
    }
    if (!last && !m.where.loading) {
      const first = m.layers.find(l => !l.file.includes('{'));
      const data = first && loaded(first.file);
      if (data) m.parts = listed(first, below(data, null));
    }
    const colour = colouring(m, m.parts.map(p => p.feature));
    for (const p of m.parts) p.colour = colour.get(p.feature);
  }

  // One's own area at a level: marked in the legend
  const own = (m, layer, f) => String(m.home[layer.id] ?? '') === String(f.id);


  // ── One map ─────────────────────────────────────────────────────────────────

  function create (id)
  {
    const m = { id, hidden: {}, term: '', find: '', leaflet: null, drawn: {}, paths: new Map(), rows: new Map(), ups: new Map(),
      within: new Map(), hits: new Map(), asked: new Set(), clips: [], marked: [], held: [], parts: [], home: {}, around: {},
      opened: new Set(), root: null };
    m.frame = H.el('div', { class: 'promising-map-frame' });
    m.search = H.el('input', {
      type: 'search', class: 'promising-map-search',
      oninput: event => typed(m, event.target.value),
      onkeydown: event => {
        if (event.key === 'Escape') { m.search.value = ''; typed(m, ''); }
        if (event.key === 'Enter') { m.forced = true; typed(m, m.search.value, true); m.found.querySelector('button')?.click(); }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          (m.showLegend ? m.table.querySelector('.promising-legend-name') : m.found.querySelector('button'))?.focus();
        }
      },
    });
    m.note = H.el('p', { class: 'promising-map-note', 'aria-live': 'polite', hidden: true });
    m.found = H.el('ul', { class: 'promising-map-found', onkeydown: event => step(event, m.found, 'button', m.search) });
    m.field = H.el('div', { class: 'promising-map-field' }, m.search, m.note, m.found);
    m.table = H.el('table', { class: 'promising-map-legend', onkeydown: event => keys(m, event) });
    m.side = H.el('div', { class: 'promising-map-aside', onscroll: () => { if (m.el.isConnected) m.sideScroll = m.side.scrollTop; } }, m.table);
    m.edge = edge(m);
    m.spin = P.spinner();
    m.stage = H.el('div', { class: 'promising-map-stage' }, m.frame, m.side, m.edge, m.spin);
    m.trail = H.el('nav', { class: 'promising-map-trail' });
    m.toggles = H.el('div', { class: 'promising-map-toggles' });
    m.info = H.el('p', { class: 'promising-map-info' });
    m.full = H.el('button', { type: 'button', class: 'promising-map-full', 'aria-label': 'Full screen',
      onclick: () => P.set('ui.fullscreen', P.model.ui.fullscreen ? false : '#map-' + id) }, '⛶');
    m.foot = H.el('div', { class: 'promising-map-foot' }, m.info, m.toggles);
    m.bar = H.el('div', { class: 'promising-map-bar' }, m.trail, m.full);
    m.el = H.el('div', { class: 'promising-map', id: 'map-' + id }, H.el('div', { class: 'promising-map-top' }, m.bar), m.stage, m.foot);
    const width = Number(storage(WIDTH_KEY));
    if (width >= NARROWEST) m.el.style.setProperty('--promising-legend-width', width + 'px');
    return m;
  }

  // The legend's edge, to drag it wider or narrower (double click: as it was)
  function edge (m)
  {
    const el = H.el('div', { class: 'promising-map-edge', role: 'separator', 'aria-orientation': 'vertical',
      'aria-label': 'Legend width', title: 'Drag to change the width, double click for the default',
      ondblclick: () => { m.el.style.removeProperty('--promising-legend-width'); storage(WIDTH_KEY, ''); } });
    el.addEventListener('pointerdown', event => {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      const left = m.side.getBoundingClientRect().left;
      const width = e => Math.round(Math.max(NARROWEST, Math.min(m.stage.clientWidth - 80, e.clientX - left)));
      const move = e => m.el.style.setProperty('--promising-legend-width', width(e) + 'px');
      const stop = e => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', stop);
        storage(WIDTH_KEY, String(width(e)));
        m.el.classList.remove('promising-map-resizing');
      };
      m.el.classList.add('promising-map-resizing');
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', stop);
    });
    return el;
  }

  // An if: as a parameter: true without it
  const when = (v, model) => v === undefined || v === null || v === '' || v === true || v === 'true' ? true
    : v === false || v === 'false' ? false : P.render.test(String(v), model);

  // [ - län: asked.filter.län ] → { län: '10' }
  const read = (v, model) => Object.fromEntries(pairs(v).map(([layer, path]) => [layer, H.get(model, path)])
    .filter(([, x]) => set(x)).map(([l, x]) => [l, String(x)]));

  // What the map should show, worked out while the page is drawn; Leaflet gets it afterwards
  function update (m, vars, model)
  {
    // How far the legend is scrolled, before the page is drawn again: taken off the page and put
    // back (full screen, any change), an element is scrolled to its top
    if (m.el.isConnected) m.sideScroll = m.side.scrollTop;
    m.layers = words(vars.layers).map(P.source).filter(s => s?.area && s.file);
    m.points = words(vars.points).map(P.source).filter(s => s?.point && s.file);
    m.at = String(vars.at || `ui.map.${m.id}`);
    m.all = String(vars.all ?? 'All');
    m.tiles = set(vars.tiles) ? String(vars.tiles) : TILES;
    m.attribution = vars.attribution === undefined ? (vars.tiles ? '' : ATTRIBUTION) : String(vars.attribution);
    m.itemPage = set(vars['item-page']) ? String(vars['item-page']) : null;
    m.itemParam = String(vars['item-param'] ?? 'id');
    m.itemInfo = pairs(vars['item-info']);
    m.itemLink = String(vars['item-link'] ?? 'More');
    m.min = Math.max(1, parseInt(vars['search-min'], 10) || 1);
    m.cluster = !no(vars.cluster);
    m.pointRows = vars['point-rows'] === true || vars['point-rows'] === 'true';
    m.hint = String(vars['search-hint'] ?? '{n} more…');
    m.outside = ['solo', 'spotlight', 'beacon'].includes(String(H.get(model, String(vars['search-outside'] ?? '')) ?? '')) ? String(H.get(model, String(vars['search-outside']))) : 'beacon';
    m.more = String(vars['search-more'] ?? '{n} more');
    m.home = when(vars['home-if'], model) ? read(vars.home, model) : {};
    if (vars['home-until'] !== undefined) {
      const until = m.layers.findIndex(l => l.id === String(H.get(model, String(vars['home-until'])) ?? ''));
      m.home = Object.fromEntries(Object.entries(m.home).filter(([id]) => {
        const i = m.layers.findIndex(l => l.id === id);
        return until >= 0 && i >= 0 && i <= until;
      }));
    }
    // One way of seeing around for the innermost of one's own areas, or one for each layer
    if (typeof vars.around === 'string') {
      const value = H.get(model, vars.around);
      const inner = m.layers.filter(l => set(m.home[l.id])).at(-1);
      m.around = inner && set(value) ? { [inner.id]: String(value) } : {};
    } else m.around = read(vars.around, model);
    const chosen = H.get(model, m.at);
    m.chosen = chosen && typeof chosen === 'object' ? chosen : {};
    m.fill = vars.height === 'fill';
    if (!m.fill) m.el.style.setProperty('--promising-map-height', vars.height ? String(vars.height) : '60vh');

    // What is shown: the legend, the map, the field
    m.showLegend = set(vars.legend) && !no(vars.legend) && when(vars['legend-if'], model);
    m.showMap = when(vars['map-if'], model);
    m.searchAt = set(vars.search) ? String(vars.search) : null;
    m.showSearch = !!m.searchAt && when(vars['search-if'], model);
    m.el.hidden = !m.showLegend && !m.showMap && !m.showSearch;
    m.el.classList.toggle('promising-map-nomap', !m.showMap);
    m.el.classList.toggle('promising-map-nolegend', !m.showLegend);
    m.side.hidden = !m.showLegend;
    m.edge.hidden = !m.showLegend || !m.showMap;
    m.trail.hidden = !m.showMap || m.showLegend || no(vars.trail);
    m.full.hidden = !m.showMap || !vars.fullscreen;
    m.foot.hidden = !m.showMap;
    m.search.placeholder = set(vars.placeholder) ? String(vars.placeholder) : '';
    // The field: at the top of the legend, or above the map with a list of what it finds
    if (!m.showSearch) m.field.remove();
    else if (m.showLegend && m.field.parentNode !== m.side) m.side.insertBefore(m.field, m.table);
    else if (!m.showLegend && m.field.parentNode !== m.bar) m.bar.insertBefore(m.field, m.full);
    m.bar.hidden = m.trail.hidden && m.full.hidden && m.field.parentNode !== m.bar;
    // What is typed and not yet in the model stays
    if (!m.typing) m.term = m.showSearch ? String(H.get(model, m.searchAt) ?? '') : '';
    if (m.search.value !== m.term) m.search.value = m.term;

    if (!m.layers.length) {
      m.where = null;
      m.info.textContent = 'No layers: name sources with area: true in data.yaml, - layers: län, kommuner';
      return;
    }
    // The points, for the legend too when there is no map
    for (const source of m.points) if (!m.hidden[source.id]) loaded(source.file);
    understand(m);
    trail(m);
    H.mount(m.toggles, m.points.map(s => H.el('label',
      H.el('input', { type: 'checkbox', checked: !m.hidden[s.id], onchange: event => { m.hidden[s.id] = !event.target.checked; refresh(m); } }),
      ' ', s.title ?? s.id)));
    rows(m);
    found(m);
    info(m);
  }

  // The legend and the map anew, without drawing the page: what was typed, a source switched off
  function refresh (m)
  {
    rows(m);
    found(m);
    if (m.leaflet && m.el.isConnected && m.showMap) {
      marks(m);
      points(m, false);
    }
    info(m);
  }

  // Typing filters when one pauses, from search-min letters (Enter: at once, from one); the
  // model, and the address, get it when one stops
  function typed (m, term, now = false)
  {
    m.term = term;
    m.typing = true;
    if (!now) m.forced = false;
    clearTimeout(m.filtering);
    // On the field around it, not the field itself: Safari draws a search field of its own
    // only as long as nothing else is drawn on it
    m.field.classList.add('promising-map-searching');
    // Emptied (the field's ×, Escape): the whole legend again at once, the marked box at its top
    const emptied = !term.trim();
    const filter = () => {
      m.field.classList.remove('promising-map-searching');
      refresh(m);
      const row = emptied && m.table.querySelector('[aria-current]');
      if (row) toTop(m, row, false);
    };
    if (now || emptied) filter();
    else m.filtering = setTimeout(filter, FILTERING);
    clearTimeout(m.later);
    // Into the model and the address without drawing the page again (the field keeps its focus)
    m.later = setTimeout(() => {
      m.typing = false;
      P.set(m.searchAt, m.term, { render: false });
      P.router?.sync();
    }, TYPING);
  }

  // Waiting for something: a file, or the areas of a point clicked
  const busy = m => !!(m.locating || m.where?.loading || m.points.some(s => !m.hidden[s.id] && !P.json.loaded[s.file]));

  // Several with shift, ctrl or cmd: one more of the same level, or one less
  const several = event => !!(event && (event.shiftKey || event.ctrlKey || event.metaKey));

  // An area, from anywhere: the layers above it from its own properties (a valdistrikt's
  // Kommunkod). With several, it is added to those marked beside it, or taken away.
  function choose (m, layer, feature, event)
  {
    const chosen = {};
    for (const l of m.layers) {
      if (l === layer) {
        chosen[l.id] = String(feature.id);
        const siblings = m.held.length && m.held[0].layer === layer && m.held.every(k => !k.whole);
        if (several(event) && siblings) {
          const now = m.held.map(k => String(k.feature.id));
          const ids = now.includes(String(feature.id)) ? now.filter(id => id !== String(feature.id)) : [...now, String(feature.id)];
          if (ids.length) chosen[l.id] = ids.join(',');
          else delete chosen[l.id];
        }
        break;
      }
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
      m.close = place.located ? place : null;
      go(m, chosen);
    } finally {
      m.locating = false;
      m.spin.hidden = !busy(m);
    }
  }

  // Marked anew: the marked row gets the focus, and the legend scrolls to it
  const go = (m, chosen) => {
    m.focus = true;
    P.set(m.at, chosen);
  };

  // Above the map when there is no legend: the way in, each step a way back out
  function trail (m)
  {
    const trail = m.where.trail;
    const steps = trail.filter((t, i) => !t.auto && i > m.top);
    const top = m.top >= 0 ? trail[m.top] : null;
    const items = [H.el('button', { type: 'button', onclick: () => top ? choose(m, top.layer, top.feature) : go(m, {}) },
      top ? nameOf(top.layer, top.feature) : m.all)];
    steps.forEach((t, i) => {
      const name = t.picked.map(f => nameOf(t.layer, f)).join(', ');
      items.push(' › ', i === steps.length - 1 ? H.el('strong', name)
        : H.el('button', { type: 'button', onclick: () => choose(m, t.layer, t.feature) }, name));
    });
    H.mount(m.trail, items);
  }

  function info (m)
  {
    const where = m.where;
    if (!where) return;
    m.spin.hidden = !busy(m);
    if (where.loading) return (m.info.textContent = 'Loading…');
    const parts = m.parts.length ? [`${m.parts.length} ${m.parts[0].layer.title ?? m.parts[0].layer.id}`] : [];
    for (const [s, n] of Object.entries(m.counts || {})) parts.push(`${n} ${s}`);
    m.info.textContent = parts.join(' · ');
  }


  // ── Search ──────────────────────────────────────────────────────────────────

  // What is typed, when it is enough to search with
  function term (m)
  {
    const t = lower(m.term.trim());
    const short = t.length > 0 && t.length < m.min && !m.forced;
    m.note.textContent = short ? m.hint.replace('{n}', String(m.min - t.length)) : '';
    m.note.hidden = !short;
    return short ? '' : t;
  }

  // Without the legend: a list of what is found in what is marked, areas and points
  function found (m)
  {
    if (!m.showSearch || m.showLegend || !m.find || !m.where || m.where.loading) return H.mount(m.found);
    const hits = [];
    const marked = m.held.filter(k => !k.whole);
    const depthOf = layer => m.layers.indexOf(layer);
    m.layers.forEach((layer, depth) => {
      if (marked.length && depth <= depthOf(marked[0].layer)) return;
      if (m.bound && depth <= depthOf(m.bound.layer)) return;
      for (const data of filesOf(m, layer)) for (const f of data.features || []) {
        const name = nameOf(layer, f);
        const at = lower(name).indexOf(m.find);
        if (at < 0) continue;
        // In what is marked, and in the world one sees
        if (marked.length && !marked.some(k => String(f.properties?.[k.layer.key]) === String(k.feature.id))) continue;
        if (m.bound && String(f.properties?.[m.bound.layer.key]) !== String(m.bound.feature.id)) continue;
        hits.push({ name, kind: layer.title ?? layer.id, depth, at, go: event => choose(m, layer, f, event) });
      }
    });
    const same = new Set();
    for (const place of markedPlaces(m)) {
      const at = lower(place.name).indexOf(m.find);
      const where = `${place.name} ${place.lat.toFixed(4)} ${place.lon.toFixed(4)}`;
      if (at < 0 || same.has(where)) continue;
      same.add(where);
      hits.push({ name: place.name, kind: place.source.title ?? place.source.id, depth: m.layers.length, at, go: () => pick(m, place) });
    }
    hits.sort((a, b) => ((a.at > 0) - (b.at > 0)) || (a.depth - b.depth) || a.name.localeCompare(b.name, 'sv'));
    H.mount(m.found, hits.length
      ? hits.slice(0, HITS).map(hit => H.el('li', H.el('button', { type: 'button', onclick: hit.go }, hit.name), ' ', H.el('small', hit.kind)))
      : H.el('li', H.el('em', '–')));
  }

  // The files of a layer that have come: the one, or those of a {…} file loaded so far
  function filesOf (m, layer)
  {
    if (!layer.file.includes('{')) {
      const data = P.json.loaded[layer.file];
      return data ? [data] : [];
    }
    const pattern = new RegExp('^' + layer.file.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^{}]+\}/g, '[^/]+') + '$');
    return Object.keys(P.json.loaded).filter(file => pattern.test(file)).map(file => P.json.loaded[file]);
  }


  // ── The legend ──────────────────────────────────────────────────────────────

  // The rows: the top, each level on the way in with the row gone into open, and each marked
  // row with its parts in a box of its own (a tbody). Searching, only the parts that hold what
  // was typed, and in them what holds it, as far as it is found.
  function rows (m)
  {
    m.find = term(m);
    // What is in what, anew when the points shown have changed; what was found, every time
    const signature = m.points.map(s => (m.hidden[s.id] ? '-' : '') + (P.json.loaded[s.file] ? s.id : '')).join();
    if (signature !== m.signature) {
      m.signature = signature;
      m.within = new Map();
    }
    m.hits = new Map();
    m.rows = new Map();
    m.ups = new Map();
    if (!m.showLegend || !m.where) return H.mount(m.table);
    const trail = m.where.trail;
    // Where the search began: what was marked then. It holds while one goes in under it, so
    // what was found beside what one goes into stays; gone elsewhere, it begins there.
    const through = r => r.depth < 0 || trail.some(t => t.layer.id === r.layer && t.picked.some(f => r.ids.includes(String(f.id))));
    if (!m.find) m.root = null;
    else if (!m.root || !through(m.root)) {
      const held = m.held.filter(k => !k.whole);
      m.root = held.length ? { layer: held[0].layer.id, ids: held.map(k => String(k.feature.id)), depth: m.layers.indexOf(held[0].layer) } : { layer: null, ids: [], depth: -1 };
    }
    const searched = layer => !!m.find && m.layers.indexOf(layer) > m.root.depth;
    if (!m.find) m.opened.clear();
    const blocks = [];
    let plain = [];
    let count = 0;
    let fetched = 0;
    const fetch = () => fetched++ < FETCH;
    const full = () => count >= ROWS;
    const add = (...rows) => { count++; plain.push(...rows); };

    // In a part, searching: what in it holds what was typed
    const found = (layer, f, depth, into) => {
      const parts = partsOf(m, layer, f, fetch);
      if (parts) {
        for (const c of sorted(parts.layer, parts.features)) {
          if (full()) return;
          if (!hits(m, parts.layer, c)) continue;
          into.push(areaRow(m, parts.layer, c, 'found', depth));
          count++;
          found(parts.layer, c, depth + 1, into);
        }
        return;
      }
      // Not loaded (or not divided): its points; those of the last layer are in its row, or
      // rows of their own (point-rows)
      if (layer === m.layers.at(-1) && !m.pointRows) return;
      for (const place of placesIn(m, layer, f)) {
        if (full()) return;
        if (pointHit(m, place)) into.push(...(m.pointRows ? itemRows(m, place, depth) : [pointRow(m, place, depth)]));
      }
    };

    // Searching, at one level: the rows that hold what was typed, and those that do not as
    // search-outside says: left out, behind a row of how many (opened by clicking it), or grey
    const sift = (key, list, into, depth, draw) => {
      const missed = [];
      for (const item of list) {
        if (full()) return;
        if (item.hit) draw(item, into);
        else if (m.outside === 'beacon') draw(item, into, true);
        else if (m.outside === 'spotlight') missed.push(item);
      }
      if (!missed.length) return;
      if (m.opened.has(key)) for (const item of missed) draw(item, into, true);
      else {
        (into ?? plain).push(H.el('tr', { class: 'promising-legend-hidden', style: { '--depth': depth },
          onclick: () => { m.opened.add(key); refresh(m); } },
        H.el('td', { colspan: '2' }, H.el('button', { type: 'button' }, m.more.replace('{n}', String(missed.length))))));
        count++;
      }
    };

    // point-rows: the points of an area as rows a level below it; the one chosen, and what is
    // told about it, marked in a box of their own
    const items = (k, depth, up) => {
      const list = sorted({ name: 'name' }, placesIn(m, k.layer, k.feature).map(p => ({ id: p.key, properties: { name: p.name }, place: p })));
      sift('items ' + keyOfArea(k.layer, k.feature), list.map(x => ({ place: x.place, hit: pointHit(m, x.place) })), null, depth,
        ({ place }) => {
          if (!isChosen(m, place)) return add(...itemRows(m, place, depth));
          if (plain.length) blocks.push(H.el('tbody', plain));
          plain = [];
          blocks.push(H.el('tbody', { class: 'promising-legend-group' }, itemRows(m, place, depth, up)));
          count++;
        });
    };

    // A marked row and its parts, in a box of their own
    // (A row whose one area of the next layer was gone into by itself, Sorsele's one valdistrikt:
    // that area is its part, and the points of the row's area in none of it are shown too.)
    const group = (row, k, given, area = null) => {
      if (plain.length) blocks.push(H.el('tbody', plain));
      plain = [];
      // The marked box starts at no indent, whatever level it is at; its parts one in
      const depth = 0;
      row.style.setProperty('--depth', 0);
      const alone = k && area && k.feature !== area.feature && !k.whole;
      const parts = alone ? [{ layer: k.layer, feature: k.feature, colour: null }] : k && !k.whole ? k.parts : m.parts;
      const inside = [row];
      if (k && !alone && !parts.length && m.pointRows) {
        const list = placesIn(m, k.layer, k.feature);
        sift('items ' + keyOfArea(k.layer, k.feature), sorted({ name: 'name' }, list.map(p => ({ id: p.key, properties: { name: p.name }, place: p })))
          .map(x => ({ place: x.place, hit: pointHit(m, x.place) })), inside, depth + 1,
        ({ place }, into) => { into.push(...itemRows(m, place, depth + 1)); count++; });
      } else if (k && !alone && !parts.length) inside.push(...pointInfo(m, k.layer, k.feature));
      const back = () => row.querySelector('.promising-legend-name')?.focus();
      const searching = parts.length && searched(parts[0].layer);
      sift('parts ' + (k ? keyOfArea(k.layer, k.feature) : 'top'),
        parts.map(p => ({ p, hit: !searching || hits(m, p.layer, p.feature) })), inside, depth + 1, ({ p }, into, miss) => {
          into.push(areaRow(m, p.layer, p.feature, 'part', depth + 1, { colour: p.colour, up: back, miss }));
          count++;
          into.push(...pointInfo(m, p.layer, p.feature));
          if (m.find && !miss) found(p.layer, p.feature, depth + 2, into);
        });
      // The points in the marked area in none of its parts (a vallokal of a valdistrikt no more)
      if (parts.length) {
        const ids = new Set(parts.map(p => String(p.feature.id)));
        const strays = (alone ? placesIn(m, area.layer, area.feature) : k && !k.whole ? placesIn(m, k.layer, k.feature) : markedPlaces(m))
          .filter(place => { const id = areaOf(place.source, place.item, parts[0].layer); return id !== null && !ids.has(id); });
        sift('strays ' + (k ? keyOfArea(k.layer, k.feature) : 'top'), strays.map(place => ({ place, hit: pointHit(m, place) })), inside, depth + 1,
          ({ place }, into) => into.push(pointRow(m, place, depth + 1)));
      }
      blocks.push(H.el('tbody', { class: 'promising-legend-group' }, inside));
    };

    // The top: the whole (all), or one's own area when it is alone (solo)
    const topStep = m.top >= 0 ? trail[m.top] : null;
    const steps = trail.map((t, i) => ({ ...t, i })).filter(t => t.i > m.top && !t.auto);
    const topMarked = !steps.length;
    const counting = shownPlaces(m).length > 0;
    const topRow = topStep
      ? areaRow(m, topStep.layer, topStep.feature, topMarked ? 'marked' : 'path', 0)
      : row(m, { key: 'top', name: m.all, state: topMarked ? 'marked' : 'path', depth: 0,
        count: counting ? shownPlaces(m).flatMap(([, l]) => l).filter(p => pointHit(m, p)).length : null,
        go: () => go(m, {}) });
    if (topMarked) group(topRow, m.marked.at(-1) ?? null, 0);
    else add(topRow);

    // Each level on the way in: the row gone into, and beside it the others, unless one's own
    // area is alone there (solo, spotlight)
    // Searching below where it began, the others there are sifted as the parts are
    const level = (j, depth, up) => {
      const t = steps[j];
      if (!t) return;
      const last = j === steps.length - 1;
      const list = t.i <= m.alone ? t.picked : t.features;
      const searching = searched(t.layer);
      sift('level ' + t.layer.id + ' ' + t.picked.map(f => f.id).join(), sorted(t.layer, list).map(f => ({ f, hit: t.picked.includes(f) || !searching || hits(m, t.layer, f) })),
        null, depth, ({ f }, into, miss) => {
          const picked = t.picked.includes(f);
          // point-rows with a point of it chosen: the area is on the way in, the point is marked
          const k = picked && last ? m.marked.find(x => x.feature === f) ?? (m.marked.length === 1 ? m.marked[0] : null) : null;
          const pointMarked = !!k && m.pointRows && !k.parts.length && placesIn(m, k.layer, k.feature).some(p => isChosen(m, p));
          const r = areaRow(m, t.layer, f, picked ? (last && !pointMarked ? 'marked' : 'path') : 'shaded', depth, { up, miss });
          if (pointMarked) {
            add(r);
            items(k, depth + 1, r.go);
          } else if (picked && last) group(r, k, depth, { layer: t.layer, feature: f });
          else add(r);
          if (picked && !last) level(j + 1, depth + 1, r.go);
          else if (!picked && searching && !miss) found(t.layer, f, depth + 1, plain);
        });
    };
    level(0, 1, topRow.go);
    if (plain.length) blocks.push(H.el('tbody', plain));
    if (full()) blocks.push(H.el('tbody', H.el('tr', { class: 'promising-legend-more' }, H.el('td', '…'))));
    H.mount(m.table, blocks);
  }

  function areaRow (m, layer, f, state, depth, { colour = null, up = null, miss = false } = {})
  {
    const end = layer === m.layers.at(-1);
    const list = shownPlaces(m).length ? placesIn(m, layer, f) : null;
    return row(m, {
      key: keyOfArea(layer, f), name: nameOf(layer, f), state, depth, colour, up, home: own(m, layer, f), miss,
      count: list && (!end || m.pointRows) ? list.filter(p => pointHit(m, p)).length : null,
      points: list && end && !m.pointRows ? list : null,
      open: !!list && m.pointRows && state === 'marked' && list.some(p => isChosen(m, p)),
      go: event => choose(m, layer, f, event),
    });
  }

  // What was typed marked in a name: Karl<mark>skrona</mark>
  function highlight (m, text)
  {
    if (!m.find) return text;
    const out = [];
    const low = lower(text);
    let at = 0;
    for (let i = low.indexOf(m.find); i >= 0; i = low.indexOf(m.find, at)) {
      if (i > at) out.push(text.slice(at, i));
      out.push(H.el('mark', text.slice(i, i + m.find.length)));
      at = i + m.find.length;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }

  // A row: a picture of its area, its name (a button: Enter marks it), and how many points
  // are in it, or the points themselves
  function row (m, r)
  {
    const marked = r.state === 'marked';
    // A point of it chosen: the area itself is a tab one can click, back to the area alone
    const open = r.open || !!r.points?.some(p => String(m.chosen[p.source.id] ?? '') === p.key);
    const name = H.el('button', { type: 'button', class: 'promising-legend-name',
      onfocus: () => hover(m, r.key, true), onblur: () => hover(m, r.key, false) },
    H.el('span', { class: ['promising-swatch', 'promising-' + r.state], 'aria-hidden': 'true' }),
    H.el('span', highlight(m, r.name)));
    const tr = H.el('tr', {
      class: ['promising-area', 'promising-' + r.state, r.points && 'promising-legend-end', r.home && 'promising-home',
        open && 'promising-legend-point-open', r.miss && 'promising-miss'],
      style: { '--depth': r.depth, '--band': r.colour },
      'aria-current': marked ? 'true' : null,
      // A point in the row goes to the point, not into the row
      onclick: event => {
        if (event.target.closest('.promising-legend-point, a')) return;
        if (!marked || several(event) || open) {
          hold(m, tr, r.key);
          r.go(event);
        } else again(m);
      },
      onmouseenter: () => hover(m, r.key, true),
      onmouseleave: () => hover(m, r.key, false),
    },
    H.el('th', { scope: 'row' }, name),
    H.el('td', r.points ? r.points.map(p => point(m, p)) : r.count ?? ''));
    m.rows.set(r.key, tr);
    if (r.up) m.ups.set(name, r.up);
    tr.go = r.go;
    return tr;
  }

  // Clicked in the legend: what was clicked starts where it was, and glides to the top
  const hold = (m, el, key) => { m.anchor = { key, top: el.getBoundingClientRect().top }; };

  // The marked row clicked again: the map shows it again, and the legend has it at the top
  function again (m)
  {
    if (m.leaflet && m.showMap && m.target) m.leaflet.flyToBounds(bounds(m.target), { ...padding(m), duration: 0.6 });
    const row = m.table.querySelector('[aria-current]');
    if (row) toTop(m, row, true);
  }

  // Without motion when the viewer asks for less of it
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // The marked box (or row) at the top of the legend, below the field; gliding there
  function toTop (m, row, smooth)
  {
    if (!m.showMap || m.side.hidden) return;
    const box = (row.closest('.promising-legend-group') ?? row).getBoundingClientRect();
    const top = m.side.getBoundingClientRect().top + (m.field.parentNode === m.side ? m.field.offsetHeight : 0);
    const to = m.side.scrollTop + box.top - top - 6;
    // Room below the rows, as much as it takes for this box to reach the top, and no more
    const room = parseFloat(m.side.style.getPropertyValue('--promising-legend-room')) || 0;
    const need = to + m.side.clientHeight - (m.side.scrollHeight - room);
    m.side.style.setProperty('--promising-legend-room', Math.max(0, Math.ceil(need)) + 'px');
    if (smooth && !still() && m.side.scrollTo) m.side.scrollTo({ top: to, behavior: 'smooth' });
    else m.side.scrollTop = to;
  }

  // A point in the legend: the dot it is on the map, and its name; clicking it goes to it
  function point (m, place)
  {
    const chosen = String(m.chosen[place.source.id] ?? '') === place.key;
    const el = H.el('button', {
      type: 'button',
      class: ['promising-legend-point', chosen && 'promising-chosen', !pointHit(m, place) && 'promising-dim'],
      'aria-expanded': String(chosen),
      onclick: () => {
        if (chosen) return again(m);
        hold(m, el, keyOfPoint(place));
        pick(m, place);
      },
      onmouseenter: () => spot(m, place, true), onmouseleave: () => spot(m, place, false),
      onfocus: () => spot(m, place, true), onblur: () => spot(m, place, false),
    },
    H.el('span', { class: ['promising-dot', !place.located && 'promising-dot-nowhere'], 'aria-hidden': 'true',
      title: place.located ? null : 'Not on the map' }),
    H.el('span', highlight(m, place.name)));
    m.rows.set(keyOfPoint(place), el);
    return el;
  }

  // A point in no area of the last layer (a vallokal of a valdistrikt there is no more): in the
  // points' column, with the area's empty
  function pointRow (m, place, depth)
  {
    return H.el('tr', { class: 'promising-legend-points promising-legend-end', style: { '--depth': depth } },
      H.el('th', { scope: 'row' }), H.el('td', point(m, place)));
  }

  // The row about the point chosen in an area: what item-info names, and a link to its page
  function pointInfo (m, layer, f)
  {
    const out = [];
    for (const [s] of shownPlaces(m)) {
      const key = String(m.chosen[s.id] ?? '');
      if (!key) continue;
      const place = placesIn(m, layer, f).find(p => p.source === s && p.key === key);
      if (place) out.push(about(m, place, true));
    }
    return out;
  }

  const isChosen = (m, place) => String(m.chosen[place.source.id] ?? '') === place.key;

  // What item-info tells about a point, and a link to its page; with its name when it is not
  // right above it (a tab beside an area's name)
  function about (m, place, named)
  {
    const facts = m.itemInfo.map(([field, label]) => set(place.item[field])
      ? H.el('div', H.el('dt', label), H.el('dd', String(place.item[field]))) : null);
    return H.el('tr', { class: ['promising-legend-info', !named && 'promising-legend-info-below'], style: { '--depth': 0 } },
      H.el('td', { colspan: '2' },
        named ? H.el('strong', place.name) : null,
        H.el('dl', facts),
        m.itemPage ? link(m, place) : null));
  }

  // point-rows: a point as a row of its own, a level below its area; chosen, what is told
  // about it right below it
  function itemRows (m, place, depth, up = null)
  {
    const chosen = isChosen(m, place);
    const button = point(m, place);
    const tr = H.el('tr', { class: ['promising-legend-points', 'promising-legend-item', chosen && 'promising-legend-item-open'], style: { '--depth': depth },
      'aria-current': chosen ? 'true' : null },
    H.el('th', { scope: 'row', colspan: '2' }, button));
    m.rows.set('row ' + keyOfPoint(place), tr);
    if (up) m.ups.set(button, up);
    return chosen ? [tr, about(m, place, false)] : [tr];
  }

  function link (m, place)
  {
    const x = { page: m.itemPage, param: m.itemParam, key: place.key, name: m.itemLink };
    return P.render.nodes([{ a: [{ href: 'page:{x.page}?{x.param}={x.key}' }, { class: 'promising-legend-link' }, { text: '{x.name}' }] }], { ...P.model, x });
  }

  // The keys in the legend: up and down from row to row, right (or Enter, space) marks the
  // row, left goes to the one above it; a row with the focus is lit up as when pointed at
  function keys (m, event)
  {
    const focused = document.activeElement;
    if (!m.table.contains(focused)) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') step(event, m.table, '.promising-legend-name, .promising-legend-point', m.showSearch ? m.search : null);
    else if (event.key === 'ArrowRight' && focused.matches('.promising-legend-name')) {
      event.preventDefault();
      focused.click();
    } else if (event.key === 'ArrowLeft') {
      const up = m.ups.get(focused.closest('tr')?.querySelector('.promising-legend-name, .promising-legend-point'));
      if (up) {
        event.preventDefault();
        m.anchor = { key: null };
        up();
      }
    }
  }

  // Up and down among the buttons of a list; above the first, back to the field
  function step (event, root, selector, before)
  {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const all = [...root.querySelectorAll(selector)];
    const i = all.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? all[i + 1] : i > 0 ? all[i - 1] : before;
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  // A row and its area, pointed at in either
  const elementOf = layer => layer?.getElement?.() ?? layer?._path ?? null;
  function hover (m, key, on)
  {
    m.rows.get(key)?.classList.toggle('promising-hover', on);
    for (const l of m.paths.get(key)?.layers || []) elementOf(l)?.classList.toggle('promising-hover', on);
  }

  // A point pointed at in the legend: a ring around it on the map
  function spot (m, place, on)
  {
    m.rows.get(keyOfPoint(place))?.classList.toggle('promising-hover', on);
    m.spot?.remove();
    m.spot = null;
    if (on && m.leaflet && m.showMap && place.located) {
      m.spot = new L.CircleMarker([place.lat, place.lon], { pane: 'promising-points', radius: 11, interactive: false,
        className: 'promising-spot' }).addTo(m.leaflet);
    }
  }


  // ── Leaflet ─────────────────────────────────────────────────────────────────

  // Panes, bottom up: points (under everything, seen through the clear parts and the veil),
  // shaded areas, the parts, the marked ones. A point is clicked and pointed at through the
  // areas over it: what is near the pointer (near).
  // The points of what is marked last (a valdistrikt's vallokal) and the one chosen lie on top
  // of everything, over the veil.
  const PANES = [['promising-points', 405], ['promising-shaded', 410], ['promising-areas', 420], ['promising-mine', 430], ['promising-top', 440]];

  function start (m)
  {
    const map = m.leaflet = new L.LeafletMap(m.frame, {
      zoomSnap: 0, zoomDelta: 0.5, scrollWheelZoom: false,
      // The size is told by a ResizeObserver, and only while the map is on the page: Leaflet's
      // own following of the window moved it while it was away (a scroll bar coming or going)
      trackResize: false,
      // Shift is for marking several, not for zooming to a box
      boxZoom: false,
    });
    wheel(map);
    map.zoomControl?.setPosition('bottomright');
    for (const [name, z] of PANES) map.createPane(name).style.zIndex = z;
    m.canvas = new L.Canvas({ pane: 'promising-points', padding: 0.2 });
    m.canvasTop = new L.Canvas({ pane: 'promising-top', padding: 0.2 });
    if (m.tiles && m.tiles !== 'none') {
      // Only the tiles of the one world: outside it there are none (the server answers 400)
      new L.TileLayer(m.tiles, { maxZoom: 19, noWrap: true, bounds: WORLD, attribution: plain(m.attribution) }).addTo(map);
    }
    map.setView([62, 16], 4);
    // Points grow, and become one or apart again, once one has stopped zooming
    let later = 0;
    map.on('zoomend', () => { clearTimeout(later); later = setTimeout(() => points(m, true), 120); });
    map.on('moveend', () => keepWorld(m));
    // Where the map is, to be there again when one comes back to the page
    map.on('moveend', () => { if (m.el.isConnected && m.frame.clientWidth) m.view = { center: map.getCenter(), zoom: map.getZoom() }; });
    // The points under the areas: a click near one goes to it, pointing at one names it
    map.on('click', event => { const t = near(m, event.containerPoint); if (t) act(m, t); });
    map.on('pointermove', event => pointAt(m, near(m, event.containerPoint)));
    m.frame.addEventListener('pointerleave', () => pointAt(m, null));
    // A new size (full screen, the panel, the legend opened or made wider) is told to Leaflet,
    // and what is marked is shown beside the legend again
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(() => { if (sized(m)) relayout(m); });
      observer.observe(m.frame);
      observer.observe(m.side);
    }
  }

  // Leaflet told the size, when there is one (not while the page is away), and how far out
  // one may zoom: until the world fills the frame
  function sized (m)
  {
    const map = m.leaflet;
    if (!map || !m.frame.clientWidth || !m.frame.clientHeight) return false;
    map.invalidateSize({ pan: false });
    // Out until one world fills the room beside the legend (a world is 256 pixels at zoom 0)
    const [left, width, height] = space(m);
    map.setMinZoom(Math.max(0, Math.log2(Math.max(1, Math.min(width - left, height) - 16) / 256)));
    return true;
  }

  // The room beside the legend: [its left edge, the frame's width, its height]
  const space = m => [m.side.hidden || !m.showLegend ? 0 : m.side.offsetLeft + m.side.offsetWidth, m.frame.clientWidth, m.frame.clientHeight];

  // Moved freely, also past the edge of the world, but the world always under the middle of
  // the room beside the legend, so it cannot be lost
  function keepWorld (m)
  {
    const map = m.leaflet;
    const [left, width, height] = space(m);
    if (!width || !height) return;
    const x = (left + width) / 2, y = height / 2;
    const nw = map.latLngToContainerPoint([WORLD[1][0], WORLD[0][1]]), se = map.latLngToContainerPoint([WORLD[0][0], WORLD[1][1]]);
    const dx = x < nw.x ? nw.x - x : x > se.x ? se.x - x : 0;
    const dy = y < nw.y ? nw.y - y : y > se.y ? se.y - y : 0;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) map.panBy([dx, dy]);
  }

  // The room beside the legend
  const room = m => [m.frame.clientWidth, m.frame.clientHeight, m.side.hidden ? 0 : m.side.offsetWidth].join();
  const padding = m => {
    const side = m.side.hidden ? 0 : m.side.offsetWidth + m.side.offsetLeft;
    return { paddingTopLeft: [side + 16, 16], paddingBottomRight: [16, 16], maxZoom: 17 };
  };

  // What was shown, shown again when the room for it has changed: the legend opened, closed
  // or made wider, full screen
  function relayout (m)
  {
    if (!m.leaflet || !m.target || !m.frame.clientWidth || m.away || room(m) === m.room) return;
    m.room = room(m);
    m.leaflet.fitBounds(bounds(m.target), { ...padding(m), animate: false });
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

  // Remember a path for its row: pointing at one lights up the other
  const keep = (m, key, layer, f, path) => {
    if (!m.paths.has(key)) m.paths.set(key, { layer, f, layers: [] });
    m.paths.get(key).layers.push(path);
    return key;
  };

  // Areas as one Leaflet layer, each feature with the layer (source) it belongs to. How they
  // look is in the css, by their classes, the same as the rows of the legend
  function areas (m, list, pane, state)
  {
    if (!list.length) return null;
    const layerOf = new Map(list);
    return new L.GeoJSON({ type: 'FeatureCollection', features: list.map(([f]) => f) }, {
      pane, smoothFactor: 1.5,
      style: () => ({ className: `promising-area promising-${state}`, fillOpacity: 0 }),
      onEachFeature: (f, path) => {
        const layer = layerOf.get(f);
        const key = keep(m, keyOfArea(layer, f), layer, f, path);
        path.bindTooltip(H.el('span', nameOf(layer, f)), { sticky: true });
        // A point under it is clicked instead (the map's click goes to it)
        path.on('click', event => {
          if (near(m, event.containerPoint)) return;
          m.scroll = true;
          choose(m, layer, f, event.originalEvent);
        });
        path.on('pointerover', () => hover(m, key, true));
        path.on('pointerout', () => hover(m, key, false));
      },
    });
  }

  // The parts' colours along the inside of their edges: each edge drawn twice as wide in its
  // colour, and only what is inside the area kept (an svg clipPath that uses the area's path)
  function bands (m, fills)
  {
    for (const c of m.clips) c.remove();
    m.clips = [];
    if (!fills) return null;
    const ids = new Map();
    let n = 0;
    fills.eachLayer(path => {
      const el = elementOf(path);
      if (!el) return;
      const id = `promising-${m.id}-part-${n++}`;
      el.setAttribute('id', id);
      ids.set(path.feature, id);
    });
    const list = m.parts.filter(p => ids.has(p.feature));
    if (!list.length) return null;
    const partOf = new Map(list.map(p => [p.feature, p]));
    const layer = new L.GeoJSON({ type: 'FeatureCollection', features: list.map(p => p.feature) }, {
      pane: 'promising-areas', interactive: false, smoothFactor: 1.5,
      style: () => ({ className: 'promising-band', fill: false }),
    });
    layer.addTo(m.leaflet);
    layer.eachLayer(path => {
      const el = elementOf(path);
      const id = ids.get(path.feature);
      const part = partOf.get(path.feature);
      if (!el || !id || !part) return;
      const svg = el.ownerSVGElement;
      let defs = [...svg.children].find(c => c.localName === 'defs');
      if (!defs) svg.prepend(defs = H.svg('defs'));
      const clip = H.svg('clipPath', { id: id + '-inside' }, H.svg('use', { href: '#' + id }));
      defs.append(clip);
      m.clips.push(clip);
      el.setAttribute('clip-path', `url(#${id}-inside)`);
      el.style.setProperty('--band', part.colour);
      keep(m, keyOfArea(part.layer, part.feature), part.layer, part.feature, path);
    });
    return layer;
  }

  // The marked edge as an outline outside the area, a gap away from it, so the parts' colours
  // along their edges are seen whole: drawn twice as wide, and kept only outside the area and
  // the gap (an svg mask: white everywhere, black the area and a stroke as wide as the gap
  // twice). Leaflet draws the path anew as one moves and zooms; the mask follows its d.
  function outside (m, pairs)
  {
    for (const o of m.outsides || []) o.disconnect();
    for (const c of m.outsideClips || []) c.remove();
    m.outsides = [];
    m.outsideClips = [];
    let n = 0;
    for (const [edge, halo] of pairs) {
      const edges = [], halos = [];
      edge.eachLayer(l => edges.push(elementOf(l)));
      halo.eachLayer(l => halos.push(elementOf(l)));
      edges.forEach((el, i) => {
        if (!el) return;
        const id = `promising-${m.id}-outside-${n++}`;
        const shape = H.svg('path', { class: 'promising-outside-shape', d: el.getAttribute('d') || '' });
        const clip = H.svg('mask', { id, maskUnits: 'userSpaceOnUse', x: '-1e6', y: '-1e6', width: '2e6', height: '2e6' },
          H.svg('rect', { x: '-1e6', y: '-1e6', width: '2e6', height: '2e6', fill: '#fff' }), shape);
        const svg = el.ownerSVGElement;
        let defs = [...svg.children].find(c => c.localName === 'defs');
        if (!defs) svg.prepend(defs = H.svg('defs'));
        defs.append(clip);
        m.outsideClips.push(clip);
        for (const e of [el, halos[i]]) e?.setAttribute('mask', `url(#${id})`);
        const follow = new MutationObserver(() => shape.setAttribute('d', el.getAttribute('d') || ''));
        follow.observe(el, { attributes: true, attributeFilter: ['d'] });
        m.outsides.push(follow);
      });
    }
  }

  // Searching: the parts that do not hold what was typed are dimmed
  function marks (m)
  {
    for (const { layer, f, layers } of m.paths.values()) {
      // The marked ones never
      const dim = !!m.find && !!layer && !hits(m, layer, f);
      for (const l of layers) elementOf(l)?.classList.toggle('promising-dim', dim);
    }
  }

  // The map down to the bottom of the window (height: fill)
  function fit (m)
  {
    if (!m.fill || !m.showMap || P.model.ui.fullscreen) return;
    const top = m.stage.getBoundingClientRect().top + window.scrollY;
    const height = Math.max(280, window.innerHeight - top - m.foot.offsetHeight - 16);
    m.el.style.setProperty('--promising-map-height', height + 'px');
  }

  // Marked anew: its box goes to the top of the legend, below the field, and its parts unfold.
  // From the legend, what was clicked starts where it was and glides up; from the map (always,
  // also when it was marked already) it is there at once. The marked row has the focus when
  // one marked it oneself.
  function reveal (m)
  {
    const wanted = m.focus;
    const anchor = m.anchor;
    const scroll = m.scroll;
    m.focus = false;
    m.anchor = null;
    m.scroll = false;
    const row = m.table.querySelector('[aria-current]');
    if (!row) return;
    if (wanted) row.querySelector('.promising-legend-name, .promising-legend-point')?.focus({ preventScroll: true });
    const marked = [...m.table.querySelectorAll('[aria-current]')].map(r => [...m.rows].find(([, x]) => x === r)?.[0]).join();
    const changed = marked !== m.revealed;
    m.revealed = marked;
    // To the top: from the legend, what was clicked starts where it was and glides up at once,
    // also while its parts are on their way (a kommun's valdistrikt file); from the map, there
    // at once. An empty space below the rows lets the last of them reach the top too.
    const shown = m.showMap && !m.side.hidden;
    if (shown && anchor?.key) {
      const el = m.rows.get(anchor.key);
      if (el) m.side.scrollTop += el.getBoundingClientRect().top - anchor.top;
    }
    if (shown && changed && anchor?.key) toTop(m, row, true);
    else if (shown && !anchor && (changed || scroll)) toTop(m, row, false);
    // Marked anew (also the first time the page is opened) while files are on their way: at
    // the top again when they have come, as the rows above and below it are drawn
    if (changed && !anchor) m.settle = marked;
    if (shown && !m.where?.loading && m.settle === marked && !changed) {
      m.settle = null;
      toTop(m, row, false);
    } else if (!m.where?.loading && m.settle === marked && changed) m.settle = null;
    // Its parts unfold when they are there: now, or when they have come. Drawn again while they
    // unfold, they go on from where they were (a negative delay), not from the start.
    if (changed && (anchor?.key || scroll)) m.opening = marked;
    if (!m.where?.loading && m.opening === marked) {
      m.opening = null;
      m.unfolding = { key: marked, start: performance.now() };
      if (shown && !changed) toTop(m, row, true);
    }
    const group = row.closest('.promising-legend-group');
    const since = m.unfolding?.key === marked ? performance.now() - m.unfolding.start : Infinity;
    if (group && since < 1500 && !still()) {
      group.style.setProperty('--promising-unfold-since', Math.round(since) + 'ms');
      group.classList.add('promising-legend-opening');
    }
  }

  // Leaflet gets what update worked out: only the parts that have changed are made anew
  function apply (m)
  {
    if (!m.el.isConnected) {
      m.away = true;
      return;
    }
    // The legend scrolled as it was: after the page was drawn again, and back on the page
    if (m.sideScroll && m.side.scrollTop !== m.sideScroll) m.side.scrollTop = m.sideScroll;
    // The map's height first (height: fill), so the legend is scrolled in its right size
    fit(m);
    reveal(m);
    if (!window.L || !m.showMap) {
      m.away = false;
      return;
    }
    if (!m.leaflet) start(m);
    // The size first: a map back on the page after another one still has the size of none
    if (!sized(m)) return;
    // Back on the page: where the map was (and again after the next frame, when the page has
    // settled: a scroll bar may have come or gone)
    if (m.away && m.view) {
      const { center, zoom } = m.view;
      m.leaflet.setView(center, zoom, { animate: false });
      m.room = room(m);
      requestAnimationFrame(() => {
        if (!sized(m)) return;
        m.leaflet.setView(center, zoom, { animate: false });
        m.room = room(m);
      });
    }
    m.away = false;
    const where = m.where;
    if (!where || where.loading) return;
    const trail = where.trail;
    const lit = deepest(m);

    const areasKey = JSON.stringify([trail.map(t => [t.layer.id, t.picked.map(f => f.id)]), m.parts.length, m.parts[0]?.feature.id, m.alone, m.top]);
    if (areasKey !== m.areasKey) {
      m.areasKey = areasKey;
      m.paths = new Map();
      // Next to the way in, shaded: one can go sideways; none where one's own area is alone
      swap(m, 'shaded', areas(m, trail.flatMap((t, i) => i <= m.alone ? [] : t.features.filter(f => !t.picked.includes(f)).map(f => [f, t.layer])), 'promising-shaded', 'shaded'));
      // The parts of the marked areas, and their colours along their edges
      const fills = areas(m, m.parts.map(p => [p.feature, p.layer]), 'promising-areas', 'part');
      swap(m, 'areas', fills);
      swap(m, 'bands', bands(m, fills));
      // The marked areas: a white edge on a dark one. Its row lights it up as well: the row
      // above for a level of one, the top's for the whole
      const mine = [];
      const pairs = [];
      const row = trail.filter((t, i) => !t.auto && i > m.top).at(-1);
      const insides = [];
      for (const k of m.marked) {
        const key = row && !k.whole ? keyOfArea(row.picked.length > 1 ? k.layer : row.layer, row.picked.length > 1 ? k.feature : row.feature)
          : m.top >= 0 ? keyOfArea(trail[m.top].layer, trail[m.top].feature) : 'top';
        const halo = new L.GeoJSON(k.feature, { pane: 'promising-mine', interactive: false, style: { className: 'promising-halo', fill: false } });
        const edge = new L.GeoJSON(k.feature, { pane: 'promising-mine', interactive: false,
          style: { className: 'promising-area promising-marked', fill: false },
          onEachFeature: (f, path) => keep(m, key, null, f, path) });
        mine.push(halo, edge);
        pairs.push([edge, halo]);
        // Its inside, to click, under its parts: with a point chosen in it (zoomed in on a
        // vallokal), back to the area; otherwise shown again
        if (!k.whole) insides.push(new L.GeoJSON(k.feature, { pane: 'promising-shaded', smoothFactor: 1.5,
          style: { className: 'promising-area promising-marked-inside', stroke: false, fillOpacity: 0 },
          onEachFeature: (f, path) => {
            path.bindTooltip(H.el('span', nameOf(k.layer, f)), { sticky: true });
            path.on('click', event => {
              if (near(m, event.containerPoint)) return;
              m.scroll = true;
              if (m.points.some(s => set(m.chosen[s.id])) || m.marked.length > 1) choose(m, k.layer, f, event.originalEvent);
              else again(m);
            });
            path.on('pointerover', () => hover(m, key, true));
            path.on('pointerout', () => hover(m, key, false));
          } }));
      }
      swap(m, 'mine', mine.length ? new L.LayerGroup(mine) : null);
      swap(m, 'inside', insides.length ? new L.LayerGroup(insides) : null);
      outside(m, pairs);
    }
    marks(m);
    points(m, false);
    info(m);

    // To what is marked, when it is another than before; what was moved by hand stays.
    // The last area with its points; a point clicked, close.
    const place = JSON.stringify([trail.map(t => [t.layer.id, t.picked.map(f => f.id)]), m.points.map(s => m.chosen[s.id] ?? null)]);
    if (place !== m.place) {
      let target = m.marked.length ? union(m.marked.map(k => view(k.feature))) : m.parts.length ? union(m.parts.map(p => view(p.feature))) : null;
      if (lit) {
        const mine = shownPlaces(m).flatMap(([, list]) => list.filter(p => p.located && belongs(p, lit.layer, lit.feature)));
        if (mine.length) target = union([target, ...mine.map(p => around(p, 0.0005))]);
      }
      if (m.close) target = around(m.close);
      m.close = null;
      if (target) {
        m.target = target;
        m.room = room(m);
        if (m.place === undefined) m.leaflet.fitBounds(bounds(target), { ...padding(m), animate: false });
        else m.leaflet.flyToBounds(bounds(target), { ...padding(m), duration: 0.6 });
      }
      m.place = place;
    } else relayout(m);
  }

  // The one area marked when it is of the last layer: it and its points are lit up
  const deepest = m => m.marked.length === 1 && !m.marked[0].whole && !m.parts.length && !m.where.loading ? m.marked[0] : null;

  // How the points look, from the css (--promising-point-…; the dots in the legend have the same)
  const pointStyle = m => ({
    red: css(m, '--promising-point', '#c0392b'),
    grey: css(m, '--promising-point-out', '#6b7280'),
    edge: css(m, '--promising-point-edge', '#fff'),
    opacity: cssNumber(m, '--promising-point-opacity', 0.95),
    outOpacity: cssNumber(m, '--promising-point-out-opacity', 0.55),
    min: cssNumber(m, '--promising-point-min', 2.5),
    max: cssNumber(m, '--promising-point-max', 11),
    growth: cssNumber(m, '--promising-point-growth', 1.1),
    chosen: cssNumber(m, '--promising-point-chosen', 3),
    outScale: cssNumber(m, '--promising-point-out-scale', 0.7),
    farMin: cssNumber(m, '--promising-point-far-min', 0.8),
    farMax: cssNumber(m, '--promising-point-far-max', 2.5),
    cell: Math.max(1, cssNumber(m, '--promising-point-cell', 26)),
  });

  // How big a point is, growing as one zooms in
  const radius = (look, zoom, state) => {
    const r = Math.max(look.min, Math.min(look.max, look.min + (zoom - 8) * look.growth));
    return state === 'chosen' ? r + look.chosen : state === 'out' ? r * look.outScale : r;
  };

  // The points: small far out, growing as one zooms in; bright in what is marked, shaded
  // outside it, those of the last area and the one chosen lit up, and those that would cover
  // each other as one, with how many they are. Searching, only those whose names hold what
  // was typed; with one's own area alone, only those in it.
  function points (m, zoomed)
  {
    const lit = deepest(m);
    const zoom = m.leaflet.getZoom();
    const close = zoom >= CLOSE || m.parts[0]?.layer === m.layers.at(-1) || !!lit;
    const lists = m.points.filter(s => !m.hidden[s.id]).map(s => [s, loaded(s.file)]);
    const inMarked = m.held.filter(k => !k.whole);
    const key = JSON.stringify([lists.map(([s, list]) => s.id + (list ? '' : '…')), inMarked.map(k => keyOfArea(k.layer, k.feature)),
      !!lit, m.points.map(s => m.chosen[s.id] ?? null), m.find, m.cluster, m.bound && keyOfArea(m.bound.layer, m.bound.feature)]);
    if (key === m.pointsKey && (!zoomed || zoom === m.pointsZoom)) return;
    m.pointsZoom = zoom;
    // Which are in what is marked: worked out when it changes, not when one zooms
    if (key !== m.pointsKey) {
      m.pointsKey = key;
      m.states = new Map();
      m.counts = {};
      for (const [s, list] of lists) {
        if (!Array.isArray(list)) continue;
        let n = 0;
        for (const place of places(s, list)) {
          if (!place.located || !pointHit(m, place) || !seen(m, place)) continue;
          const state = String(m.chosen[s.id] ?? '') === place.key ? 'chosen'
            : !inMarked.length ? 'in' : inMarked.some(k => belongs(place, k.layer, k.feature)) ? (lit ? 'chosen' : 'in') : 'out';
          if (state !== 'out') n++;
          m.states.set(place, state);
        }
        if (inMarked.length) m.counts[s.title ?? s.id] = n;
      }
    }
    const look = pointStyle(m);
    const { red, grey } = look;
    // The lit up and the chosen on top, the rest under the areas
    const layerOf = state => state === 'chosen' ? { renderer: m.canvasTop, pane: 'promising-top' } : { renderer: m.canvas, pane: 'promising-points' };

    const dots = [];
    // What can be clicked and pointed at: { lat, lon, r, places }
    m.targets = [];
    const named = places => H.el('span', { class: 'promising-map-names' }, places.slice(0, 6).map(p => H.el('span', p.name)),
      places.length > 6 ? H.el('span', `… ${places.length - 6} more`) : null);
    // Far out: small, not to click (only the chosen one); the areas are
    if (!close) {
      const small = Math.max(look.farMin, Math.min(look.farMax, look.farMin + (zoom - 4) * 0.3));
      for (const [place, state] of m.states) {
        dots.push(new L.CircleMarker([place.lat, place.lon], {
          ...layerOf(state), interactive: false,
          radius: state === 'chosen' ? 6 : small, stroke: state === 'chosen', color: look.edge, weight: 2,
          fillColor: state === 'out' ? grey : red, fillOpacity: state === 'out' ? look.outOpacity : look.opacity,
        }));
        if (state === 'chosen') m.targets.push({ lat: place.lat, lon: place.lon, r: 6, places: [place], names: named([place]), top: true });
      }
      return swap(m, 'points', dots.length ? new L.LayerGroup(dots) : null);
    }

    const cells = new Map();
    for (const [place, state] of m.states) {
      const p = m.leaflet.project([place.lat, place.lon], zoom);
      // Without cluster: each its own, also when on each other
      const cell = m.cluster ? `${state} ${Math.floor(p.x / look.cell)} ${Math.floor(p.y / look.cell)}` : place;
      if (!cells.has(cell)) cells.set(cell, { state, places: [] });
      cells.get(cell).places.push(place);
    }
    for (const { state, places } of cells.values()) {
      const names = named(places);
      if (places.length === 1) {
        const [place] = places;
        const r = radius(look, zoom, state);
        dots.push(new L.CircleMarker([place.lat, place.lon], {
          ...layerOf(state), radius: r, interactive: false,
          color: look.edge, weight: state === 'chosen' ? 3 : 1,
          fillColor: state === 'out' ? grey : red, fillOpacity: state === 'out' ? look.outOpacity : look.opacity,
        }));
        m.targets.push({ lat: place.lat, lon: place.lon, r, places, names, top: state === 'chosen' });
        continue;
      }
      // Several: one marker with how many; in at the same place, closer if they are apart
      const s = union(places.map(p => [p.lat, p.lon, p.lat, p.lon]));
      const same = s[2] - s[0] < 1e-4 && s[3] - s[1] < 1e-4;
      const size = Math.round(Math.max(18, radius(look, zoom, state) * 2 + 8) + 6 * Math.log10(places.length));
      const lat = (s[0] + s[2]) / 2, lon = (s[1] + s[3]) / 2;
      dots.push(new L.Marker([lat, lon], {
        pane: state === 'chosen' ? 'promising-top' : 'promising-points', interactive: false,
        icon: new L.DivIcon({
          className: `promising-map-cluster promising-map-${state}`, iconSize: [size, size],
          html: H.el('span', String(places.length)),
        }),
      }));
      m.targets.push({ lat, lon, r: size / 2, places, names, box: same ? null : s, top: state === 'chosen' });
    }
    swap(m, 'points', dots.length ? new L.LayerGroup(dots) : null);
  }

  // The point (or points as one) nearest a place on the map, within its size and a little more
  function near (m, at)
  {
    if (!m.leaflet || !at || !m.targets?.length) return null;
    let best = null, distance = Infinity;
    for (const t of m.targets) {
      const p = m.leaflet.latLngToContainerPoint([t.lat, t.lon]);
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      // Those on top win over those under them
      const score = d - (t.top ? 1000 : 0);
      if (d <= t.r + 3 && score < distance) { best = t; distance = score; }
    }
    return best;
  }

  // Clicked: a point goes to it, points as one zoom in, or go to them when they are at one place
  const act = (m, t) => {
    if (t.box) return m.leaflet.flyToBounds(bounds(t.box), { padding: [40, 40], maxZoom: 16, duration: 0.5 });
    m.scroll = true;
    pick(m, t.places[0]);
  };

  // Pointed at: its names, and its row in the legend lit up
  function pointAt (m, t)
  {
    if (t === m.pointed) return;
    if (m.pointed) for (const p of m.pointed.places) m.rows.get(keyOfPoint(p))?.classList.remove('promising-hover');
    m.tip?.remove();
    m.tip = null;
    m.pointed = t;
    m.frame.classList.toggle('promising-map-pointing', !!t);
    if (!t) return;
    for (const p of t.places) m.rows.get(keyOfPoint(p))?.classList.add('promising-hover');
    m.tip = new L.Tooltip({ direction: 'top', offset: [0, -t.r], className: 'promising-map-pointtip' }).setLatLng([t.lat, t.lon]).setContent(t.names).openOn(m.leaflet);
  }

  P.builtins.map = (vars, model) => {
    const id = String(vars.id || 'map');
    const m = maps[id] ||= create(id);
    update(m, vars, model);
    return m.el;
  };

  // After every draw: the maps on the page get what they should show
  P.drawn(() => {
    for (const m of Object.values(maps)) {
      if (!window.L && m.el.isConnected && m.showMap) m.info.textContent = 'Leaflet is not loaded (system/lib/leaflet).';
      apply(m);
    }
  });
  addEventListener('resize', () => { for (const m of Object.values(maps)) if (m.el.isConnected) fit(m); });

})();
