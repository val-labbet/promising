/*

The map: areas one goes into, a level at a time, and points on them, on a
background map, with a table of the same areas beside it, its legend. Leaflet
(system/lib/leaflet) draws the map; the areas and points are sources in
meta/data.yaml (docs/data.md, docs/map.md).

  - map:
    - id: karta                   needed only with more than one map on a page
    - at: asked.karta             where what is marked is kept: { län: '10', kommuner: '1080,1082' }
    - layers: rike, län, kommuner, valdistrikt
                                  sources with area: true, the outermost first
    - points: vallokaler          sources with point:, the layer at the bottom
    - by: LAND                    instead of layers: an area for each value of the fields of
                                  the first point source (no outline; the map shows the box
                                  around its points), a level for each field
    - by-title: Länder            what each such level is called
    - all: Hela landet            the name of the top, in the legend and the trail (All)

  What is seen
    - legend: true                the table of the areas, on the map at the left
    - legend-if: asked.visa in (tabell)     whether the legend, the map and the field are
    - map-if: asked.visa in (karta)         shown (yes without them), as an if: says it
    - search-if: asked.visa in (sök)
    - fullscreen: true            a button for the browser's full screen
    - height: 70vh                (60vh); fill: down to the bottom of the window
    - trail: false                no trail above the map (none either with the legend)
    - tiles: https://tile.openstreetmap.org/{z}/{x}/{y}.png     the background (this one
                                  without it); none: no background
    - attribution: © OpenStreetMap    who made the background, shown in a corner

  The layers switched on and off
    - switch: asked.lager         a switch for each layer and point source, under the map;
                                  those on are kept there (comma separated)
    - at-first: län, kommuner, vallokaler    those on at first (all without it)
    - fixed: rike                 layers always on, not to switch
    - switch-title: Lager         what the switches are called (Layers); they are folded
                                  away under it, how many are on beside it
    - tiles-id: bakgrund          the background's switch, kept with the others (tiles) …
    - tiles-title: Bakgrundskarta … and its name (Background)

  The points
    - cluster: false              points close to each other lie on each other (true: as one,
                                  with how many they are)
    - point-rows: true            in the legend, the points of a marked area of the last layer
                                  as rows of their own, a level below it (not in its row)
    - item-page: vallokal         a point's page, linked from its row in the legend …
    - item-param: valdistrikt     … with its key (its source's key: joined by /)
    - item-info: [ - ADRESS2: Adress, - ÖPPETTID: Öppet ]     what a point's row tells
    - item-link: Mer om vallokalen                            the link's text

  The search
    - search: asked.sök           a field whose text filters the legend and the map, kept there
    - placeholder: Sök område     the field's text while it is empty
    - search-min: 3               the letters before it searches (1); Enter searches anyway
    - search-hint: '{n} more…'    what it says until then
    - search-outside: asked.filter.sökning
                                  what does not hold what was typed: solo (left out), spotlight
                                  (behind a row of how many, to open), beacon (grey; without it)
    - search-more: '{n} more'     the text of that row

  One's own area
    - home: [ - län: asked.filter.län, - kommuner: asked.filter.kommun ]
                                  one's own area of a layer: where it is in the model
    - home-until: asked.filter.fokus        down to this layer (its id); none when it is no
                                  layer's (av)
    - around: asked.filter.utanför          how much is seen around the innermost of them:
                                  solo (only it), spotlight (it and the way to it), beacon
                                  (everything, it marked)

What is marked: the whole of the top at first, then the area clicked, or several
of one level with shift (or ctrl, cmd) held. Each marked area has its parts, the
areas of the next layer in it, each with a colour unlike its neighbours' along the
inside of its edge. The areas next to the way in are shaded, so one can go sideways.
The legend shows the same: each level on the way in, and each marked row with its
parts in a box of its own. Rows and areas have the same classes (promising-marked,
-part, -shaded, -hover, -dim), and each row a small picture of its area.

The layers lie in each other by the codes ../valgeografi gives every area: those of
all the others it holds or lies in (a list when there are several). A layer's areas
in the way in are those that have the code of at least one area gone into, and of
each they have, its id: under a riksdagsvalkrets and a regionvalkrets, the kommuner
in both. A level the area is not divided into is passed over, and so is a level of
one area (rike, Gotland's one kommun). A file named with {…} is filled from the area
above it: geo/valdistrikt/{Kommunkod}.geojson.

The points are always on the map, growing as one zooms in. Which areas a point is
in: those its source's areas: in data.yaml names, and those these know (a vallokal's
kommun its riksdagsvalkrets); a source that names none, by the outline it is inside.

Searching looks in what was marked when one began: with the legend it keeps the
rows that hold what was typed, without it a list of what was found; on the map the
parts and points that hold it.

The map keeps its element, and Leaflet's map in it, from one draw to the next, so
moving it and typing in its search do not draw the page again. Leaflet is given
the map once the page is drawn (Promising.drawn), when the element has a size.

*/

window.Promising ||= {};
Promising.builtins ||= {};

(() => {

  'use strict';

  const P = Promising;
  // What the map's files share: map-data.js, map-legend.js and map.js, loaded in that order
  const K = P.map ||= {};

  const {
    groups, extent, polygonsOf, placesIn, words, fill, nameOf, set, no, keyOfArea, keyOfPoint, css,
    cssNumber, view, union, bounds, around, inside, belongs, loaded, stepsOf, places, shownPlaces,
    seen, pointHit, hits, understand, busy, choose, pick, go, term, hitList, rows, row, toTop,
    point, link, keys, step, elementOf, hover, reveal
  } = K;

  const maps = {};
  const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const ATTRIBUTION = '© OpenStreetMap';
  const WORLD = [[-85.05, -180], [85.05, 180]];

  // Points to click from this zoom, or those of the area marked
  const CLOSE = 11;

  // How long typing waits before it filters, and before what is typed goes into the model
  const FILTERING = 150;
  const TYPING = 700;

  // The legend's width: at least, and remembered for the viewer
  const NARROWEST = 200;
  const WIDTH_KEY = 'promising-legend-width';

  // Leaflet puts the attribution in as html; what the yaml says is text
  const plain = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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
          (m.showLegend ? m.table.querySelector('.promising-map-legend-name') : m.found.querySelector('button'))?.focus();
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
    m.points = words(vars.points).map(P.source).filter(s => s?.point && s.file);
    // The layers: sources with outlines, or made from the fields of the first point source
    // (- by: LAND), once its list has come
    m.by = words(vars.by);
    if (m.by.length && m.points.length) {
      const list = loaded(m.points[0].file);
      m.allLayers = Array.isArray(list) ? groups(m.points[0], list, m.by, words(vars['by-title'])) : [];
    } else m.allLayers = words(vars.layers).map(P.source).filter(s => s?.area && s.file);
    // Switched on and off: the layers gone into, those drawn as borders on top, the points shown
    m.switchAt = set(vars.switch) ? String(vars.switch) : null;
    m.fixed = new Set(words(vars.fixed));
    if (m.switchAt) {
      const stored = H.get(model, m.switchAt);
      m.tilesId = String(vars['tiles-id'] ?? 'tiles');
      m.on = new Set(set(stored) ? words(stored) : set(vars['at-first']) ? words(vars['at-first'])
        : [...m.allLayers, ...m.points].map(s => s.id).concat(m.tilesId));
      for (const s of m.points) m.hidden[s.id] = !m.on.has(s.id);
      m.layers = m.allLayers.filter(l => m.fixed.has(l.id) || m.on.has(l.id));
    } else m.layers = m.allLayers;
    m.at = String(vars.at || `ui.map.${m.id}`);
    m.all = String(vars.all ?? 'All');
    m.tiles = set(vars.tiles) ? String(vars.tiles) : TILES;
    m.tilesTitle = String(vars['tiles-title'] ?? 'Background');
    m.switchTitle = String(vars['switch-title'] ?? 'Layers');
    // The background, unless switched off
    m.showTiles = m.tiles !== 'none' && (!m.switchAt || m.on.has(m.tilesId));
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
    m.home = read(vars.home, model);
    if (vars['home-until'] !== undefined) {
      const until = m.layers.findIndex(l => l.id === String(H.get(model, String(vars['home-until'])) ?? ''));
      m.home = Object.fromEntries(Object.entries(m.home).filter(([id]) => {
        const i = m.layers.findIndex(l => l.id === id);
        return until >= 0 && i >= 0 && i <= until;
      }));
    }
    // How much is seen around the innermost of one's own areas
    const around = set(vars.around) ? H.get(model, String(vars.around)) : null;
    const inner = m.layers.filter(l => set(m.home[l.id])).at(-1);
    m.around = inner && set(around) ? { [inner.id]: String(around) } : {};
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
      H.mount(m.table);
      // The points on their way, to make the layers of by: from them
      m.info.textContent = m.by.length ? 'Loading…' : 'No layers: name sources with area: true in data.yaml, - layers: län, kommuner';
      return;
    }
    // The points, for the legend too when there is no map
    for (const source of m.points) if (!m.hidden[source.id]) loaded(source.file);
    understand(m);
    trail(m);
    toggles(m);
    rows(m);
    hitList(m);
    info(m);
  }

  // The switches under the map: each layer and point source, on or off
  function toggles (m)
  {
    if (!m.switchAt) {
      return H.mount(m.toggles, m.points.map(s => H.el('label',
        H.el('input', { type: 'checkbox', checked: !m.hidden[s.id], onchange: event => { m.hidden[s.id] = !event.target.checked; refresh(m); } }),
        ' ', s.title ?? s.id)));
    }
    const all = [...m.allLayers.filter(l => !m.fixed.has(l.id)), ...m.points].map(s => s.id)
      .concat(m.tiles !== 'none' ? [m.tilesId] : []);
    const flip = (id, on) => {
      const next = new Set(m.on);
      if (on) next.add(id); else next.delete(id);
      P.set(m.switchAt, all.filter(x => next.has(x)).join(',') || '-');
    };
    const item = (id, title) => H.el('label', { class: 'promising-map-switch' },
      H.el('input', { type: 'checkbox', checked: m.on.has(id), onchange: event => flip(id, event.target.checked) }),
      ' ', title);
    const group = items => items.length ? H.el('div', { class: 'promising-map-switch-group' }, items) : null;
    // Folded away under their name, how many are on beside it; open as one left it
    H.mount(m.toggles, H.el('details', { class: 'promising-map-switches', open: m.switchesOpen || null,
      ontoggle: event => { m.switchesOpen = event.target.open; } },
    H.el('summary', `${m.switchTitle} · ${all.filter(id => m.on.has(id)).length}/${all.length}`),
    H.el('div', { class: 'promising-map-switch-list' },
      group(m.allLayers.filter(l => !m.fixed.has(l.id)).map(l => item(l.id, l.title ?? l.id))),
      group(m.points.map(s => item(s.id, s.title ?? s.id))),
      group(m.tiles !== 'none' ? [item(m.tilesId, m.tilesTitle)] : []))));
  }

  // The legend and the map anew, without drawing the page: what was typed, a source switched off
  function refresh (m)
  {
    rows(m);
    hitList(m);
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

  // The marked row clicked again: the map shows it again, and the legend has it at the top
  function again (m)
  {
    if (m.leaflet && m.showMap && m.target) m.leaflet.flyToBounds(bounds(m.target), { ...padding(m), duration: 0.6 });
    const row = m.table.querySelector('[aria-current]');
    if (row) toTop(m, row, true);
  }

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
      m.tileLayer = new L.TileLayer(m.tiles, { maxZoom: 19, noWrap: true, bounds: WORLD, attribution: plain(m.attribution) });
    }
    map.setView([62, 16], 4);
    // Points grow, and become one or apart again, once one has stopped zooming
    let later = 0;
    map.on('zoomend', () => { clearTimeout(later); later = setTimeout(() => points(m, true), 120); });
    map.on('moveend', () => keepWorld(m));
    // Where the map is, to be there again when one comes back to the page
    map.on('moveend', () => { if (m.el.isConnected && m.frame.clientWidth) m.view = { center: map.getCenter(), zoom: map.getZoom() }; });
    // The points under the areas: a click near one goes to it (where there is no area; over one,
    // the area hands the click on), pointing at one names it
    // (Leaflet tells the map of a click on an area as well, after the area: one the area has
    // handled is not handled again, else, the area marked and its points to click, it would go on
    // to a point near where it was)
    map.on('click', event => {
      if (event.originalEvent && event.originalEvent === m.handled) return;
      const t = clicked(m, event);
      if (t) act(m, t);
    });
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

  // How much of the map the legend covers from the left (none when it is not shown), and the
  // room beside it: [its left edge, the frame's width, its height]; as a text, to see a change
  const beside = m => m.side.hidden || !m.showLegend ? 0 : m.side.offsetLeft + m.side.offsetWidth;
  const space = m => [beside(m), m.frame.clientWidth, m.frame.clientHeight];
  const room = m => space(m).join();
  // The room left around what the map goes to, inside the frame and beside the legend
  // (--promising-map-padding), so its edge and its points are not at the edge of the map
  const padding = m => {
    const pad = cssNumber(m, '--promising-map-padding', 48);
    return { paddingTopLeft: [beside(m) + pad, pad], paddingBottomRight: [pad, pad], maxZoom: 17 };
  };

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
  // (way: the areas on the way in to it, for the search)
  const keep = (m, key, layer, f, path, way = null) => {
    if (!m.paths.has(key)) m.paths.set(key, { layer, f, way, layers: [] });
    m.paths.get(key).layers.push(path);
    return key;
  };

  // An area with another inside it taken out, as holes (Leaflet fills by the even-odd rule):
  // each of the inner one's parts a hole in the part of the outer whose box holds it
  function holed (f, inner)
  {
    if (!f.geometry || !inner?.geometry) return f;
    const contains = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
    const ringBox = ring => ring.reduce((b, [x, y]) => [Math.min(b[0], y), Math.min(b[1], x), Math.max(b[2], y), Math.max(b[3], x)], [90, 180, -90, -180]);
    const outer = polygonsOf(f).map(polygon => [...polygon]);
    const boxes = outer.map(polygon => ringBox(polygon[0]));
    for (const polygon of polygonsOf(inner)) {
      const b = ringBox(polygon[0]);
      const host = outer.find((_, i) => contains(boxes[i], b));
      if (host) host.push(polygon[0]);
    }
    return { type: 'Feature', id: f.id, properties: f.properties, geometry: { type: 'MultiPolygon', coordinates: outer } };
  }

  // Areas as one Leaflet layer, each feature with the layer (source) it belongs to. How they
  // look is in the css, by their classes, the same as the rows of the legend
  function areas (m, list, pane, state)
  {
    // Areas with no outline (made from fields: by:) are not drawn, only their points
    list = list.filter(([f]) => f.geometry);
    if (!list.length) return null;
    const layerOf = new Map(list.map(([f, layer]) => [f, layer]));
    const wayOf = new Map(list.map(([f, , way]) => [f, way]));
    // The whole at the top (rike), as the legend's top row: all
    const wholes = new Set(list.filter(([, , , whole]) => whole).map(([f]) => f));
    return new L.GeoJSON({ type: 'FeatureCollection', features: list.map(([f]) => f) }, {
      pane, smoothFactor: 1.5,
      style: () => ({ className: `promising-area promising-${state}`, fillOpacity: 0 }),
      onEachFeature: (f, path) => {
        const layer = layerOf.get(f);
        const whole = wholes.has(f);
        const key = keep(m, whole ? 'top' : keyOfArea(layer, f), layer, f, path, wayOf.get(f));
        path.bindTooltip(H.el('span', whole ? m.all : nameOf(layer, f)), { sticky: true });
        // A point under it is clicked instead: Leaflet tells the map of a click only when no
        // area under it listens, so the area hands it on
        path.on('click', event => {
          handled(m, event);
          const t = clicked(m, event);
          if (t) return act(m, t);
          m.scroll = true;
          if (whole) go(m, {});
          else choose(m, layer, f, event.originalEvent);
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
      keep(m, keyOfArea(part.layer, part.feature), part.layer, part.feature, path, part.path);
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
    for (const { layer, way, layers } of m.paths.values()) {
      // The marked ones never
      const dim = !!m.find && !!layer && !!way && !hits(m, way);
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
    // The background, as switched
    if (m.tileLayer && m.showTiles !== m.tilesShown) {
      if (m.showTiles) m.tileLayer.addTo(m.leaflet);
      else m.tileLayer.remove();
      m.tilesShown = m.showTiles;
    }
    const where = m.where;
    if (!where || where.loading) return;
    const trail = where.trail;
    const lit = deepest(m);

    const areasKey = JSON.stringify([trail.map(t => [t.layer.id, t.picked.map(f => f.id)]), m.parts.length, m.parts[0]?.feature.id, m.alone, m.top]);
    if (areasKey !== m.areasKey) {
      m.areasKey = areasKey;
      m.paths = new Map();
      // Next to the way in, shaded: one can go sideways; none where one's own area is alone
      // Undanstoppat (spotlight): nothing beside the way in down to one's own level, but the
      // areas on the way in above what is marked, as the legend has them (Hela landet, the län):
      // shaded, to click, the outer under the inner
      // Each with a hole where the area inside it on the way in is, so the shade is the same
      // all around what is marked, and what is marked is light
      const markedAt = trail.findLastIndex(t => !t.auto);
      const above = trail.flatMap((t, i) => i > m.top && i <= m.alone && i < markedAt && (t.whole || !t.auto) && t.picked.length === 1
        ? [[holed(t.feature, trail[i + 1].feature), t.layer, null, t.whole]] : []);
      const beside = trail.flatMap((t, i) => i <= m.alone ? [] : t.features.filter(f => !t.picked.includes(f))
        .map(f => [f, t.layer, [...stepsOf(trail.slice(0, i)), { layer: t.layer, feature: f }]]));
      swap(m, 'shaded', areas(m, [...above, ...beside], 'promising-shaded', 'shaded'));
      // The parts of the marked areas, and their colours along their edges
      const fills = areas(m, m.parts.map(p => [p.feature, p.layer, p.path]), 'promising-areas', 'part');
      swap(m, 'areas', fills);
      swap(m, 'bands', bands(m, fills));
      // The marked areas: a white edge on a dark one. Its row lights it up as well: the row
      // above for a level of one, the top's for the whole
      const mine = [];
      const pairs = [];
      const row = trail.filter((t, i) => !t.auto && i > m.top).at(-1);
      const insides = [];
      for (const k of m.marked.filter(k => k.feature.geometry)) {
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
              handled(m, event);
              const t = clicked(m, event);
              if (t) return act(m, t);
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
      // The box of what is marked, or of its parts at the top: outlines', or the points' of areas
      // with none
      const boxes = (m.marked.length ? m.marked.map(k => extent(m, k.layer, k.feature)) : m.parts.map(p => extent(m, p.layer, p.feature))).filter(Boolean);
      let target = boxes.length ? union(boxes) : null;
      if (lit) {
        const mine = shownPlaces(m).flatMap(([, list]) => list.filter(p => p.located && belongs(m, p, lit.layer, lit.feature)));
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
    // To click: the points of the area marked (a kommun's röstningslokaler, a valdistrikt's
    // vallokal), or all when one is close; not those of an area's parts (a län's röstningslokaler
    // lie among its kommuner, which one goes into first)
    const close = zoom >= CLOSE || !!lit;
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
            : !inMarked.length ? 'in' : inMarked.some(k => belongs(m, place, k.layer, k.feature)) ? (lit ? 'chosen' : 'in') : 'out';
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

  // What a click goes to: the point whose name is shown (pointed at), so the click does what the
  // tooltip says; without a pointer (a touch), the point near where it was
  const clicked = (m, event) => m.pointed ?? near(m, event.containerPoint);

  // An area with no outline pointed at in the legend (a land, by: LAND): its points gathered as
  // one, with how many they are, when they lie close on the map; spread out, a ring around each
  const GATHER = 80;
  function gather (m, { layer, feature }, on)
  {
    m.gathered?.remove();
    m.gathered = null;
    if (!on || !m.leaflet || !m.showMap) return;
    const list = placesIn(m, layer, feature).filter(p => p.located);
    if (!list.length) return;
    const at = list.map(p => m.leaflet.latLngToContainerPoint([p.lat, p.lon]));
    const xs = at.map(p => p.x), ys = at.map(p => p.y);
    const spread = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (spread <= GATHER) {
      const lat = list.reduce((n, p) => n + p.lat, 0) / list.length, lon = list.reduce((n, p) => n + p.lon, 0) / list.length;
      const size = Math.round(Math.max(26, spread + 18) + 6 * Math.log10(list.length));
      m.gathered = new L.Marker([lat, lon], { pane: 'promising-top', interactive: false,
        icon: new L.DivIcon({ className: 'promising-map-cluster promising-map-gathered', iconSize: [size, size], html: H.el('span', String(list.length)) }) });
    } else {
      m.gathered = new L.LayerGroup(list.map(p => new L.CircleMarker([p.lat, p.lon], { pane: 'promising-top', radius: 9, interactive: false, className: 'promising-spot' })));
    }
    m.gathered.addTo(m.leaflet);
  }

  // A click an area has handled, not to be handled by the map after it
  const handled = (m, event) => { m.handled = event.originalEvent ?? null; };

  // Clicked: a point goes to it, points as one zoom in, or go to them when they are at one place
  const act = (m, t) => {
    pointAt(m, null);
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
    // Another drawing of the page than its own (the panel draws it for each test person, to
    // compare): a stand-in, so the map's one element stays on the page, as it was
    if (!P.drawing) return H.el('div', { class: 'promising-map promising-map-elsewhere' });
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

  // (maps: the maps made, by id, for the tests)
  Object.assign(K, {
    maps, holed, clicked, handled, gather, TILES, ATTRIBUTION, WORLD, CLOSE, FILTERING, TYPING, NARROWEST, WIDTH_KEY, plain, pairs,
    storage, create, edge, when, read, update, toggles, refresh, typed, trail, info, again, PANES,
    start, sized, beside, space, room, padding, keepWorld, relayout, wheel, swap, keep, areas,
    bands, outside, marks, fit, apply, deepest, pointStyle, radius, points, near, act, pointAt
  });

})();
