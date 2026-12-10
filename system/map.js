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
    - height: 70vh                (60vh)
    - tiles: https://tile.openstreetmap.org/{z}/{x}/{y}.png     the background (this one
                                  without it); none: no background
    - attribution: © OpenStreetMap    who made the background, shown in a corner
    - id: karta                   needed only with more than one map on a page

Clicking an area goes into it: the map flies there and shows the areas of the next
layer that lie in it. A level the area is not divided into is passed over (a
kommun without kommunvalkretsar goes straight to its valdistrikt). The next layer
belongs to the chosen area when its features have the chosen layer's key with the
same value (a kommun's Länskod), and a file named with {…} is filled from the
chosen area: geo/valdistrikt/{Kommunkod}.geojson.

The areas next to the way in stay, shaded, so one can go sideways: in a kommun the
other kommuner of its län and the other län. The area one is in has a white edge.

The points are always there. Those in the area one is in are bright, the others
shaded. Clicking one goes into the areas it lies in, all the way down, and marks
it. Points that would cover each other become one, with how many they are.

With at: in asked, and declared with asked: in the structure, a link goes to a
place on the map and the back button goes back out.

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
  // Points closer than this many pixels become one
  const CELL = 26;
  const HITS = 12;

  const words = v => [].concat(v ?? []).flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
  const number = v => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  // geo/valdistrikt/{Kommunkod}.geojson, filled from the chosen area
  const fill = (file, properties) => String(file).replace(/\{([^{}]+)\}/g, (_, k) => properties?.[k] ?? '');
  const nameOf = (source, f) => String((source.name && f.properties?.[source.name]) ?? f.id ?? '');
  // Leaflet puts the attribution in as html; what the yaml says is text
  const plain = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const set = value => value !== undefined && value !== null;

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
    const keys = words(source.key);
    found = [];
    list.forEach((item, i) => {
      const lat = number(item[latField]), lon = number(item[lonField]);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return;
      found.push({
        source, lat, lon,
        name: String((source.name && item[source.name]) ?? ''),
        key: keys.length ? keys.map(k => item[k] ?? '').join('-') : String(i),
      });
    });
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
  async function locate (m, lat, lon)
  {
    const chosen = {};
    let above = null;
    for (const layer of m.layers) {
      if (layer.file.includes('{') && !above) continue;
      const features = below(await P.json(fill(layer.file, above?.feature.properties)), above);
      if (!features.length) continue;
      const f = features.find(f => inside(f, lat, lon));
      if (!f) break;
      chosen[layer.id] = f.id;
      above = { layer, feature: f };
    }
    return chosen;
  }


  // ── One map ─────────────────────────────────────────────────────────────────

  function create (id)
  {
    const m = { id, hidden: {}, term: '', leaflet: null, drawn: {} };
    m.frame = H.el('div', { class: 'promising-map-frame' });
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
    m.el = H.el('div', { class: 'promising-map', id: 'map-' + id },
      H.el('div', { class: 'promising-map-top' },
        H.el('div', { class: 'promising-map-bar' }, m.trail, m.search, m.full),
        m.found),
      m.frame,
      H.el('div', { class: 'promising-map-foot' }, m.info, m.toggles));
    return m;
  }

  // What the map should show, worked out while the page is drawn; Leaflet gets it afterwards
  function update (m, vars, model)
  {
    m.layers = words(vars.layers).map(P.source).filter(s => s?.area && s.file);
    m.points = words(vars.points).map(P.source).filter(s => s?.point && s.file);
    m.at = String(vars.at || `ui.map.${m.id}`);
    m.tiles = set(vars.tiles) ? String(vars.tiles) : TILES;
    m.attribution = vars.attribution === undefined ? (vars.tiles ? '' : ATTRIBUTION) : String(vars.attribution);
    const chosen = H.get(model, m.at);
    m.chosen = chosen && typeof chosen === 'object' ? chosen : {};
    m.el.style.setProperty('--promising-map-height', vars.height ? String(vars.height) : '60vh');
    m.search.hidden = !vars.search;
    m.search.placeholder = vars.search ? String(vars.search) : '';
    m.full.hidden = !vars.fullscreen;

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

  // A point: the areas it lies in, and the point itself marked
  async function pick (m, place)
  {
    const chosen = await locate(m, place.lat, place.lon);
    chosen[place.source.id] = place.key;
    go(m, chosen);
  }

  function go (m, chosen)
  {
    m.term = '';
    m.search.value = '';
    H.mount(m.found);
    P.set(m.at, chosen);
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
        const within = !last || inside(last.feature, place.lat, place.lon);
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
    const map = m.leaflet = new L.LeafletMap(m.frame, { zoomSnap: 0, zoomDelta: 0.5, scrollWheelZoom: false });
    wheel(map);
    map.zoomControl?.setPosition('bottomright');
    for (const [name, z] of PANES) map.createPane(name).style.zIndex = z;
    m.canvas = new L.Canvas({ pane: 'promising-points', padding: 0.2 });
    if (m.tiles && m.tiles !== 'none') {
      new L.TileLayer(m.tiles, { maxZoom: 19, attribution: plain(m.attribution) }).addTo(map);
    }
    map.setView([62, 16], 4);
    // Points become one, or apart again, once one has stopped zooming
    let later = 0;
    map.on('zoomend', () => { clearTimeout(later); later = setTimeout(() => points(m, true), 120); });
    // A new size (full screen, the panel opening) is told to Leaflet
    if (window.ResizeObserver) new ResizeObserver(() => map.invalidateSize()).observe(m.frame);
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

  // Leaflet gets what update worked out: only the parts that have changed are made anew
  function apply (m)
  {
    if (!window.L || !m.el.isConnected) return;
    if (!m.leaflet) start(m);
    const where = m.where;
    if (!where || where.loading) return;
    const { trail, shown } = where;
    const last = trail.at(-1);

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
          style: { className: 'promising-map-mine', color: '#fff', weight: 3, fill: last.feature === shown?.picked, fillColor: '#fff', fillOpacity: 0.12 } }),
      ]) : null);
    }

    points(m, false);
    info(m);

    // To the area chosen, when it is another than before; what was moved by hand stays
    const place = JSON.stringify(trail.map(t => [t.layer.id, t.feature.id]));
    if (place !== m.place) {
      const target = last ? box(last.feature) : shown ? union(shown.features.map(box)) : null;
      if (target) {
        if (m.place === undefined) m.leaflet.fitBounds(bounds(target), { padding: [16, 16], animate: false });
        else m.leaflet.flyToBounds(bounds(target), { padding: [16, 16], duration: 0.6 });
      }
      m.place = place;
    }
  }

  // The points: bright in the area one is in, shaded outside it, the one chosen marked;
  // those that would cover each other as one, with how many they are
  function points (m, zoomed)
  {
    const last = m.where?.trail.at(-1);
    const lists = m.points.filter(s => !m.hidden[s.id]).map(s => [s, loaded(s.file)]);
    const key = JSON.stringify([lists.map(([s, list]) => s.id + (list ? '' : '…')), last && [last.layer.id, last.feature.id],
      m.points.map(s => m.chosen[s.id] ?? null)]);
    const zoom = m.leaflet.getZoom();
    if (key === m.pointsKey && (!zoomed || zoom === m.pointsZoom)) return;
    m.pointsZoom = zoom;
    // Which are in the area: worked out when it changes, not when one zooms
    if (key !== m.pointsKey) {
      m.pointsKey = key;
      m.states = new Map();
      m.counts = {};
      for (const [s, list] of lists) {
        if (!Array.isArray(list)) continue;
        let n = 0;
        for (const place of places(s, list)) {
          const state = String(m.chosen[s.id]) === place.key ? 'chosen'
            : !last || inside(last.feature, place.lat, place.lon) ? 'in' : 'out';
          if (state !== 'out') n++;
          m.states.set(place, state);
        }
        if (last) m.counts[s.title ?? s.id] = n;
      }
    }

    const cells = new Map();
    for (const [s, list] of lists) {
      if (!Array.isArray(list)) continue;
      for (const place of places(s, list)) {
        const state = m.states.get(place);
        const p = m.leaflet.project([place.lat, place.lon], zoom);
        const cell = state === 'chosen' ? 'chosen' : `${state} ${Math.floor(p.x / CELL)} ${Math.floor(p.y / CELL)}`;
        if (!cells.has(cell)) cells.set(cell, { state, places: [] });
        cells.get(cell).places.push(place);
      }
    }

    const dots = [];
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

  P.builtins.map = (vars, model) => {
    const id = String(vars.id || 'map');
    const m = maps[id] ||= create(id);
    update(m, vars, model);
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

})();
