/*

The map's legend (system/map.js): the table of the areas beside the map, its search, its keys,
and how it scrolls to what is marked. Shared with map-data.js and map.js in Promising.map;
again() and refresh(), in map.js, are looked up there when they are called.

*/

window.Promising ||= {};
Promising.builtins ||= {};

(() => {

  'use strict';

  const P = Promising;
  // What the map's files share: map-data.js, map-legend.js and map.js, loaded in that order
  const K = P.map ||= {};

  const {
    byName, nameOf, lower, set, sorted, keyOfArea, keyOfPoint, box, inside, matches, below,
    stepsOf, partsOf, shownPlaces, placesIn, placesOn, markedPlaces, pointHit, hits, own, several,
    choose, pick, go, isChosen
  } = K;

  // Rows in the legend at most, hits in the list, and files fetched at most for one search
  const ROWS = 400;
  const HITS = 12;
  const FETCH = 8;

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
  function hitList (m)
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
        if (marked.length && !marked.some(k => matches(f.properties?.[k.layer.key], k.feature.id))) continue;
        if (m.bound && !matches(f.properties?.[m.bound.layer.key], m.bound.feature.id)) continue;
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
    // (and when more files have come: what a point's areas know may be in them)
    const signature = m.points.map(s => (m.hidden[s.id] ? '-' : '') + (P.json.loaded[s.file] ? s.id : '')).join() + ' ' + Object.keys(P.json.loaded).length;
    if (signature !== m.signature) {
      m.signature = signature;
      m.within = new Map();
    }
    m.hits = new Map();
    m.rows = new Map();
    m.rowAreas = new Map();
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
    // (path: the areas on the way in to it, it last)
    const found = (path, depth, into) => {
      const { layer, feature: f } = path.at(-1);
      const parts = partsOf(m, path, fetch, layer);
      if (parts) {
        for (const c of sorted(parts.layer, parts.features)) {
          if (full()) return;
          const sub = [...parts.path, { layer: parts.layer, feature: c }];
          if (!hits(m, sub)) continue;
          into.push(areaRow(m, parts.layer, c, 'found', depth, { way: sub }));
          count++;
          found(sub, depth + 1, into);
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
        (into ?? plain).push(H.el('tr', { class: 'promising-map-legend-hidden', style: { '--depth': depth },
          onclick: () => { m.opened.add(key); K.refresh(m); } },
        H.el('td', { colspan: '2' }, H.el('button', { type: 'button' }, m.more.replace('{n}', String(missed.length))))));
        count++;
      }
    };

    // point-rows: the points of an area as rows a level below it; the one chosen, and what is
    // told about it, marked in a box of their own
    const items = (k, depth, up) => {
      sift('items ' + keyOfArea(k.layer, k.feature), byName(placesIn(m, k.layer, k.feature)).map(place => ({ place, hit: pointHit(m, place) })), null, depth,
        ({ place }) => {
          if (!isChosen(m, place)) return add(...itemRows(m, place, depth));
          if (plain.length) blocks.push(H.el('tbody', plain));
          plain = [];
          blocks.push(H.el('tbody', { class: 'promising-map-legend-group' }, itemRows(m, place, depth, up)));
          count++;
        });
    };

    // A marked row and its parts, in a box of their own
    // (A row whose one area of the next layer was gone into by itself, Sorsele's one valdistrikt:
    // that area is its part, and the points of the row's area in none of it are shown too.)
    const group = (row, k, area = null) => {
      if (plain.length) blocks.push(H.el('tbody', plain));
      plain = [];
      // The marked box starts at no indent, whatever level it is at; its parts one in
      const depth = 0;
      row.style.setProperty('--depth', 0);
      const alone = k && area && k.feature !== area.feature && !k.whole && !k.parts.length;
      const parts = alone ? [{ layer: k.layer, feature: k.feature, colour: null, path: k.path }] : k && !k.whole ? k.parts : m.parts;
      const inside = [row];
      if (k && !alone && !parts.length && m.pointRows) {
        sift('items ' + keyOfArea(k.layer, k.feature), byName(placesIn(m, k.layer, k.feature)).map(place => ({ place, hit: pointHit(m, place) })), inside, depth + 1,
        ({ place }, into) => { into.push(...itemRows(m, place, depth + 1)); count++; });
      } else if (k && !alone && !parts.length) inside.push(...pointInfo(m, k.layer, k.feature));
      const back = () => row.querySelector('.promising-map-legend-name')?.focus();
      const searching = parts.length && searched(parts[0].layer);
      sift('parts ' + (k ? keyOfArea(k.layer, k.feature) : 'top'),
        parts.map(p => ({ p, hit: !searching || hits(m, p.path) })), inside, depth + 1, ({ p }, into, miss) => {
          into.push(areaRow(m, p.layer, p.feature, 'part', depth + 1, { colour: p.colour, up: back, miss, way: p.path }));
          count++;
          into.push(...pointInfo(m, p.layer, p.feature));
          if (m.find && !miss) found(p.path, depth + 2, into);
        });
      // The points in the marked area in none of its parts: a vallokal of a valdistrikt there
      // is no more, a röstningslokal among valdistrikt it has nothing to do with
      if (parts.length) {
        const inParts = new Set(parts.flatMap(p => placesIn(m, p.layer, p.feature)));
        // (A row of one area gone into by itself: those of the row's area, the way in up to it)
        const strays = (alone ? placesOn(m, k.path.slice(0, -1)) : k && !k.whole && k.path?.length ? placesOn(m, k.path) : markedPlaces(m))
          .filter(place => !inParts.has(place));
        sift('strays ' + (k ? keyOfArea(k.layer, k.feature) : 'top'), strays.map(place => ({ place, hit: pointHit(m, place) })), inside, depth + 1,
          ({ place }, into) => into.push(pointRow(m, place, depth + 1)));
      }
      blocks.push(H.el('tbody', { class: 'promising-map-legend-group' }, inside));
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
    if (topMarked) group(topRow, m.marked.at(-1) ?? null);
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
      const pathTo = f => [...stepsOf(trail.slice(0, t.i)), { layer: t.layer, feature: f }];
      sift('level ' + t.layer.id + ' ' + t.picked.map(f => f.id).join(), sorted(t.layer, list).map(f => ({ f, hit: t.picked.includes(f) || !searching || hits(m, pathTo(f)) })),
        null, depth, ({ f }, into, miss) => {
          const picked = t.picked.includes(f);
          // point-rows with a point of it chosen: the area is on the way in, the point is marked
          const k = picked && last ? m.marked.find(x => x.feature === f) ?? (m.marked.length === 1 ? m.marked[0] : null) : null;
          const pointMarked = !!k && m.pointRows && !k.parts.length && placesIn(m, k.layer, k.feature).some(p => isChosen(m, p));
          const r = areaRow(m, t.layer, f, picked ? (last && !pointMarked ? 'marked' : 'path') : 'shaded', depth, { up, miss, way: pathTo(f) });
          if (pointMarked) {
            add(r);
            items(k, depth + 1, r.go);
          } else if (picked && last) group(r, k, { layer: t.layer, feature: f });
          else add(r);
          if (picked && !last) level(j + 1, depth + 1, r.go);
          else if (!picked && searching && !miss) found(pathTo(f), depth + 1, plain);
        });
    };
    level(0, 1, topRow.go);
    if (plain.length) blocks.push(H.el('tbody', plain));
    if (full()) blocks.push(H.el('tbody', H.el('tr', { class: 'promising-map-legend-more' }, H.el('td', '…'))));
    H.mount(m.table, blocks);
  }

  // (way: the areas on the way in to it, it last: its points those in all of them)
  function areaRow (m, layer, f, state, depth, { colour = null, up = null, miss = false, way = null } = {})
  {
    const end = layer === m.layers.at(-1);
    const list = shownPlaces(m).length ? (way?.length > 1 ? placesOn(m, way) : placesIn(m, layer, f)) : null;
    return row(m, {
      key: keyOfArea(layer, f), name: nameOf(layer, f), state, depth, colour, up, home: own(m, layer, f), miss, area: { layer, feature: f },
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
    const name = H.el('button', { type: 'button', class: 'promising-map-legend-name',
      onfocus: () => hover(m, r.key, true), onblur: () => hover(m, r.key, false) },
    H.el('span', { class: ['promising-swatch', 'promising-' + r.state], 'aria-hidden': 'true' }),
    H.el('span', highlight(m, r.name)));
    const tr = H.el('tr', {
      class: ['promising-area', 'promising-' + r.state, r.points && 'promising-map-legend-end', r.home && 'promising-home',
        open && 'promising-map-legend-point-open', r.miss && 'promising-miss'],
      style: { '--depth': r.depth, '--band': r.colour },
      'aria-current': marked ? 'true' : null,
      // A point in the row goes to the point, not into the row
      onclick: event => {
        if (event.target.closest('.promising-map-legend-point, a')) return;
        if (!marked || several(event) || open) {
          hold(m, tr, r.key);
          r.go(event);
        } else K.again(m);
      },
      onmouseenter: () => hover(m, r.key, true),
      onmouseleave: () => hover(m, r.key, false),
    },
    H.el('th', { scope: 'row' }, name),
    H.el('td', r.points ? r.points.map(p => point(m, p)) : r.count ?? ''));
    m.rows.set(r.key, tr);
    if (r.area) m.rowAreas.set(r.key, r.area);
    if (r.up) m.ups.set(name, r.up);
    tr.go = r.go;
    return tr;
  }

  // Clicked in the legend: what was clicked starts where it was, and glides to the top
  const hold = (m, el, key) => { m.anchor = { key, top: el.getBoundingClientRect().top }; };

  // Without motion when the viewer asks for less of it
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // The marked box (or row) at the top of the legend, below the field; gliding there
  function toTop (m, row, smooth)
  {
    if (!m.showMap || m.side.hidden) return;
    const box = (row.closest('.promising-map-legend-group') ?? row).getBoundingClientRect();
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
      class: ['promising-map-legend-point', chosen && 'promising-chosen', !pointHit(m, place) && 'promising-dim'],
      'aria-expanded': String(chosen),
      onclick: () => {
        if (chosen) return K.again(m);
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
    return H.el('tr', { class: 'promising-map-legend-points promising-map-legend-end', style: { '--depth': depth } },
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

  // What item-info tells about a point, and a link to its page; with its name when it is not
  // right above it (a tab beside an area's name)
  function about (m, place, named)
  {
    const facts = m.itemInfo.map(([field, label]) => set(place.item[field])
      ? H.el('div', H.el('dt', label), H.el('dd', String(place.item[field]))) : null);
    return H.el('tr', { class: ['promising-map-legend-info', !named && 'promising-map-legend-info-below'], style: { '--depth': 0 } },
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
    const tr = H.el('tr', { class: ['promising-map-legend-points', 'promising-map-legend-item', chosen && 'promising-map-legend-item-open'], style: { '--depth': depth },
      'aria-current': chosen ? 'true' : null },
    H.el('th', { scope: 'row', colspan: '2' }, button));
    m.rows.set('row ' + keyOfPoint(place), tr);
    if (up) m.ups.set(button, up);
    return chosen ? [tr, about(m, place, false)] : [tr];
  }

  function link (m, place)
  {
    const x = { page: m.itemPage, param: m.itemParam, key: place.key, name: m.itemLink };
    return P.render.nodes([{ a: [{ href: 'page:{x.page}?{x.param}={x.key}' }, { class: 'promising-map-legend-link' }, { text: '{x.name}' }] }], { ...P.model, x });
  }

  // The keys in the legend: up and down from row to row, right (or Enter, space) marks the
  // row, left goes to the one above it; a row with the focus is lit up as when pointed at
  function keys (m, event)
  {
    const focused = document.activeElement;
    if (!m.table.contains(focused)) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') step(event, m.table, '.promising-map-legend-name, .promising-map-legend-point', m.showSearch ? m.search : null);
    else if (event.key === 'ArrowRight' && focused.matches('.promising-map-legend-name')) {
      event.preventDefault();
      focused.click();
    } else if (event.key === 'ArrowLeft') {
      const up = m.ups.get(focused.closest('tr')?.querySelector('.promising-map-legend-name, .promising-map-legend-point'));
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

  // (An area with no outline, made from fields: its points gathered on the map, K.gather in map.js)
  function hover (m, key, on)
  {
    m.rows.get(key)?.classList.toggle('promising-hover', on);
    for (const l of m.paths.get(key)?.layers || []) elementOf(l)?.classList.toggle('promising-hover', on);
    const area = m.rowAreas?.get(key);
    if (area && !area.feature.geometry) K.gather(m, area, on);
  }

  // A point pointed at in the legend: a ring around it on the map, on top of everything
  function spot (m, place, on)
  {
    m.rows.get(keyOfPoint(place))?.classList.toggle('promising-hover', on);
    m.spot?.remove();
    m.spot = null;
    if (on && m.leaflet && m.showMap && place.located) {
      m.spot = new L.CircleMarker([place.lat, place.lon], { pane: 'promising-top', radius: 11, interactive: false,
        className: 'promising-spot' }).addTo(m.leaflet);
    }
  }


  // ── Leaflet ─────────────────────────────────────────────────────────────────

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
    if (wanted) row.querySelector('.promising-map-legend-name, .promising-map-legend-point')?.focus({ preventScroll: true });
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
    const group = row.closest('.promising-map-legend-group');
    const since = m.unfolding?.key === marked ? performance.now() - m.unfolding.start : Infinity;
    if (group && since < 1500 && !still()) {
      group.style.setProperty('--promising-unfold-since', Math.round(since) + 'ms');
      group.classList.add('promising-map-legend-opening');
    }
  }

  Object.assign(K, {
    ROWS, HITS, FETCH, term, hitList, filesOf, rows, areaRow, highlight, row, hold, still, toTop,
    point, pointRow, pointInfo, about, itemRows, link, keys, step, elementOf, hover, spot, reveal
  });

})();
