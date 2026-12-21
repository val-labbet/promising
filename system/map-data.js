/*

The map's data (system/map.js): where one is, and what is in what. The layers on the way in
(walk), the parts of an area (partsOf), the areas a point is in (areaIn, placesIn), what is
marked and its parts (understand), and marking (choose, pick, go). Shared with map-legend.js
and map.js in Promising.map; see map.js for the map as a whole.

*/

window.Promising ||= {};
Promising.builtins ||= {};

(() => {

  'use strict';

  const P = Promising;
  // What the map's files share: map-data.js, map-legend.js and map.js, loaded in that order
  const K = P.map ||= {};

  // How far around a point clicked the map shows, in degrees (a few hundred metres)
  const AROUND = 0.003;
  const words = v => [].concat(v ?? []).flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
  const number = v => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));

  // geo/valdistrikt/{Kommunkod}.geojson, filled from the area above: the fields it is named by,
  // and whether an area has them, one value each (not a list: a län holds many kommuner)
  const fill = (file, properties) => String(file).replace(/\{([^{}]+)\}/g, (_, k) => properties?.[k] ?? '');
  const fieldsIn = file => [...String(file).matchAll(/\{([^{}]+)\}/g)].map(x => x[1]);
  const fillable = (file, properties) => fieldsIn(file).every(k => set(properties?.[k]) && !Array.isArray(properties[k]));

  // Points by name
  const byName = list => [...list].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  const nameOf = (source, f) => String((source.name && f.properties?.[source.name]) ?? f.id ?? '');
  const lower = s => String(s).toLowerCase();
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

  // What the map shows of an area in a map: its outline's box, or, a layer made from fields with
  // no outline, the box around its points (null when none has a place)
  const extent = (m, layer, f) => {
    if (f.geometry) return view(f);
    const located = placesIn(m, layer, f).filter(p => p.located);
    return located.length ? union(located.map(p => around(p, 0.02))) : null;
  };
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

  // A point in an area: by the areas its source names (or they know), or else by the outline
  const belongs = (m, place, layer, f) => {
    const id = areaIn(m, place, layer);
    return id === undefined ? inside(f, place.lat, place.lon) : set(id) && matches(id, f.id);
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

  // A code of an area, or a list of them (a kommun in several regionvalkretsar), has the id
  const matches = (value, id) => Array.isArray(value) ? value.some(v => String(v) === String(id)) : String(value) === String(id);

  // The features of a layer in the areas on the way in (path: [{ layer, feature }], the
  // whole at the top left out; all of them at the top): those that have the key of at least
  // one of them, and of each they have, its id. So a layer lies in any other whose codes
  // ../valgeografi gives it, and deeper in, in all of those gone into: a kommun's valdistrikt
  // under a regionvalkrets are those of that regionvalkrets.
  const below = (data, path = []) => (data?.features || []).filter(f => {
    if (!path.length) return true;
    let any = false;
    for (const a of path) {
      const v = f.properties?.[a.layer.key];
      if (!set(v)) continue;
      if (!matches(v, a.feature.id)) return false;
      any = true;
    }
    return any;
  });

  const stepsOf = trail => trail.filter(t => !t.whole).map(t => ({ layer: t.layer, feature: t.feature }));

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

  // Layers made from the fields of a point source (- by: LAND): an area for each value, with
  // no outline; its points are those with that value, and the map shows the box around them.
  // A level deeper (- by: VÄRLDSDEL, LAND), each value within the one above it: the id is the
  // values joined by /, and an area has the ids of those above it under their key (@LAND).
  const groupsMade = new WeakMap();
  function groups (source, list, fields, titles = [])
  {
    let made = groupsMade.get(list);
    const signature = fields.join();
    if (made?.signature === signature) return made.layers;
    const layers = fields.map((field, i) => ({
      id: field, title: titles[i] ?? field, key: '@' + field, name: field, area: true,
      file: `@groups/${source.id}/${field}`, source: source.id, fields: fields.slice(0, i + 1),
    }));
    for (const layer of layers) {
      const features = new Map();
      for (const item of list) {
        const id = groupOf(layer, item);
        if (id === null || features.has(id)) continue;
        const properties = { [layer.name]: String(item[layer.name]) };
        for (const up of layers.slice(0, layers.indexOf(layer) + 1)) properties[up.key] = groupOf(up, item);
        features.set(id, { type: 'Feature', id, properties, geometry: null });
      }
      P.json.loaded[layer.file] = { type: 'FeatureCollection', features: [...features.values()] };
    }
    groupsMade.set(list, { signature, layers });
    return layers;
  }
  // The group of a layer made from fields an item is in: its values joined, or none when one is empty
  const groupOf = (layer, item) => {
    const values = layer.fields.map(f => item[f]);
    return values.every(set) ? values.map(String).join('/') : null;
  };

  // A point source's places by the area of a layer they are in, by its areas: (or the fields
  // of a layer made from them), worked out once
  const indexes = new WeakMap();

  function indexOf (source, list, layer)
  {
    let all = indexes.get(list);
    if (!all) indexes.set(list, all = new Map());
    let index = all.get(layer.id);
    if (index) return index;
    index = new Map();
    for (const place of places(source, list)) {
      const id = layer.fields ? groupOf(layer, place.item) : areaOf(source, place.item, layer);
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
      if (layer.file.includes('{') && !fillable(layer.file, above?.feature.properties)) continue;
      const data = loaded(fill(layer.file, above?.feature.properties));
      if (!data) return { trail, loading: true };
      const features = below(data, stepsOf(trail));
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
    const path = [];
    for (const layer of m.layers) {
      if (layer.file.includes('{') && !fillable(layer.file, above?.feature.properties)) continue;
      const features = below(await P.json(fill(layer.file, above?.feature.properties)), path);
      if (!features.length) continue;
      const id = areaIn(m, place, layer);
      const f = features.length === 1 ? features[0]
        : (set(id) && features.find(f => matches(id, f.id))) || (id === undefined && features.find(f => inside(f, place.lat, place.lon)));
      if (!f) break;
      // A level of one is gone into by itself; the whole at the top holds all of the next
      if (features.length > 1) chosen[layer.id] = f.id;
      if (features.length > 1 || above) {
        above = { layer, feature: f };
        path.push(above);
      }
    }
    return chosen;
  }

  // The areas of the next layers in the last area of a path (after the layer from, the whole's
  // at the top): { layer, features, path }, null when there are none, undefined while a file is
  // on its way. fetch() says whether to fetch one that has not come. A part's own path is
  // [...path, { layer, feature }].
  function partsOf (m, path, fetch, from)
  {
    const last = path.at(-1);
    for (const l of m.layers.slice(m.layers.indexOf(from) + 1)) {
      if (l.file.includes('{') && !fillable(l.file, last?.feature.properties)) continue;
      const file = fill(l.file, last?.feature.properties);
      const data = P.json.loaded[file];
      if (!data) {
        if (!m.asked.has(file) && fetch?.()) {
          m.asked.add(file);
          P.json(file).then(redraw);
        }
        return undefined;
      }
      const features = below(data, path);
      if (!features.length) continue;
      // One area: what is in it
      if (features.length === 1) {
        const deeper = partsOf(m, [...path, { layer: l, feature: features[0] }], fetch, l);
        // (still on its way: so is this)
        return deeper === undefined && fetch ? undefined : deeper ?? { layer: l, features, path };
      }
      return { layer: l, features, path };
    }
    return null;
  }

  // The places of the points one sees, by source
  const shownPlaces = m => m.points.filter(s => !m.hidden[s.id]).map(s => [s, P.json.loaded[s.file]])
    .filter(([, list]) => Array.isArray(list)).map(([s, list]) => [s, places(s, list), list]);

  // Which area of a layer a place is in: by its source's areas: for the layer, or by those of
  // an area it names that knows (a vallokal's kommun knows its riksdagsvalkrets, its valdistrikt
  // its regionvalkrets, once that file has come). undefined: its source names no areas, so by
  // the outline; null: it names some, and none of them knows (a röstningslokal and the
  // valdistrikt: they have nothing to do with each other).
  function areaIn (m, place, layer)
  {
    const s = place.source;
    // A layer made from fields: those of its own source, not of another
    if (layer.fields) return layer.source === s.id ? groupOf(layer, place.item) : null;
    const named = areasOf(s);
    if (!Object.keys(named).length) return undefined;
    if (named[layer.id]?.length) return areaOf(s, place.item, layer);
    for (const id of Object.keys(named).reverse()) {
      const d = m.allLayers?.find(l => l.id === id) ?? P.source(id);
      if (!d?.file) continue;
      let file = d.file;
      // A file per area: named by a field of another area it is in (a valdistrikt's kommun)
      if (file.includes('{')) {
        const upFeature = Object.keys(named).map(u => m.allLayers?.find(l => l.id === u) ?? P.source(u))
          .filter(u => u?.file && !u.file.includes('{')).map(u => featureOf(u.file, areaOf(s, place.item, u)))
          .find(f => f && fillable(file, f.properties));
        if (!upFeature) continue;
        file = fill(file, upFeature.properties);
      }
      const f = featureOf(file, areaOf(s, place.item, d));
      const v = f?.properties?.[layer.key];
      if (set(v) && !Array.isArray(v)) return String(v);
    }
    return null;
  }

  // A feature of a file that has come, by its id
  const featureIndexes = new WeakMap();

  function featureOf (file, id)
  {
    const data = P.json.loaded[file];
    if (!data?.features || !set(id)) return null;
    let index = featureIndexes.get(data);
    if (!index) featureIndexes.set(data, index = new Map(data.features.map(f => [String(f.id), f])));
    return index.get(String(id)) ?? null;
  }

  // The places in an area: by the areas their source names (or those areas know), or by the
  // outline when it names none
  function placesIn (m, layer, f)
  {
    const key = keyOfArea(layer, f);
    let found = m.within.get(key);
    if (found) return found;
    found = [];
    for (const [s, list, raw] of shownPlaces(m)) {
      if (layer.fields) { if (layer.source === s.id) found.push(...(indexOf(s, raw, layer).get(String(f.id)) || [])); }
      else if (areasOf(s)[layer.id]?.length) found.push(...(indexOf(s, raw, layer).get(String(f.id)) || []));
      else if (!Object.keys(areasOf(s)).length) { for (const place of list) if (inside(f, place.lat, place.lon)) found.push(place); }
      else {
        // Worked out once for the whole list, until more files have come
        const cache = 'derived ' + s.id + ' ' + layer.id;
        let index = m.within.get(cache);
        if (!index) {
          index = new Map();
          for (const place of list) {
            const id = areaIn(m, place, layer);
            if (!set(id)) continue;
            if (!index.has(id)) index.set(id, []);
            index.get(id).push(place);
          }
          m.within.set(cache, index);
        }
        found.push(...(index.get(String(f.id)) || []));
      }
    }
    m.within.set(key, found);
    return found;
  }

  // The places in the last area of a path that are in all the others on the way too (a
  // regionvalkrets's under a riksdagsvalkrets: those in both)
  const placesOn = (m, path) => {
    const { layer, feature } = path.at(-1);
    const list = placesIn(m, layer, feature);
    const above = path.slice(0, -1);
    return above.length ? list.filter(p => above.every(a => belongs(m, p, a.layer, a.feature))) : list;
  };

  // Whether a place is in the world one sees (one's own area, when it is alone)
  const seen = (m, place) => !m.bound || belongs(m, place, m.bound.layer, m.bound.feature);

  // The places in what is marked (all one sees at the top)
  const markedPlaces = m => m.held.some(k => !k.whole) ? m.held.flatMap(k => placesIn(m, k.layer, k.feature))
    : shownPlaces(m).flatMap(([, list]) => list).filter(p => seen(m, p));

  // What was typed is in a place's name
  const pointHit = (m, place) => !m.find || lower(place.name).includes(m.find);

  // What was typed is in an area's name, or in the name of a point or an area in it (of the
  // files that have come)
  // (path: the areas on the way in to it, it last)
  function hits (m, path)
  {
    if (!m.find) return true;
    const { layer, feature: f } = path.at(-1);
    const key = path.map(a => keyOfArea(a.layer, a.feature)).join('>');
    let hit = m.hits.get(key);
    if (hit !== undefined) return hit;
    hit = lower(nameOf(layer, f)).includes(m.find) || placesIn(m, layer, f).some(p => pointHit(m, p));
    if (!hit) {
      const parts = partsOf(m, path, null, layer);
      hit = !!parts?.features.some(c => hits(m, [...parts.path, { layer: parts.layer, feature: c }]));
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
    // (each with its path: the areas on the way in to it)
    const listed = (layer, features, path) => sorted(layer, features).map(f => ({ layer, feature: f, colour: null, path: [...path, { layer, feature: f }] }));
    const before = stepsOf(trail.slice(0, -1));
    m.parts = [];
    for (const k of m.marked) {
      k.path = k.whole ? [] : [...before, { layer: k.layer, feature: k.feature }];
      // The files per area it names (a kommun's, a regionvalkrets's valdistrikt): what the
      // points in it know of the areas between (kommunvalkrets, regionvalkrets) is there
      if (!k.whole) for (const l of m.allLayers) if (l.file.includes('{') && fillable(l.file, k.feature.properties)) loaded(fill(l.file, k.feature.properties));
      const parts = partsOf(m, k.path, () => true, k.layer);
      if (parts === undefined) m.where.loading = true;
      k.parts = parts ? listed(parts.layer, parts.features, parts.path) : [];
      m.parts.push(...k.parts);
    }
    if (!last && !m.where.loading) {
      const first = m.layers.find(l => !l.file.includes('{'));
      const data = first && loaded(first.file);
      if (data) m.parts = listed(first, below(data, []), []);
    }
    const colour = colouring(m, m.parts.map(p => p.feature));
    for (const p of m.parts) p.colour = colour.get(p.feature);
  }

  // One's own area at a level: marked in the legend
  const own = (m, layer, f) => String(m.home[layer.id] ?? '') === String(f.id);


  // ── One map ─────────────────────────────────────────────────────────────────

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
      // Its code of the area above, or, when it lies in several (a kommun in several
      // regionvalkretsar), the one gone into
      const value = feature.properties?.[l.key];
      if (Array.isArray(value)) {
        const now = words(m.chosen[l.id]).find(id => value.map(String).includes(id));
        if (now) chosen[l.id] = now;
      } else if (set(value)) chosen[l.id] = value;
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

  const isChosen = (m, place) => String(m.chosen[place.source.id] ?? '') === place.key;

  Object.assign(K, {
    AROUND, groups, groupOf, extent, words, number, fill, fieldsIn, fillable, byName, nameOf, lower, set, no, sorted,
    keyOfArea, keyOfPoint, css, cssNumber, neighbours, colouring, keyOf, areasOf, areaOf,
    polygonsOf, box, view, union, bounds, around, inside, belongs, redraw, loaded, matches, below,
    stepsOf, places, indexOf, walk, locate, partsOf, shownPlaces, areaIn, featureOf, placesIn,
    placesOn, seen, markedPlaces, pointHit, hits, understand, own, busy, several, choose, pick, go,
    isChosen
  });

})();
