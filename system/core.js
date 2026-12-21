/*

Core: loads a site, keeps the model and draws it.

  Promising.derive(model => …)      add values computed before every render
  Promising.drawn(() => …)          run after every draw (the dev dimensions use it)
  Promising.start({ site, root, backend, every })   load meta/ and pages/, read the address, draw;
                                    backend: the address of api.php, polled every ms
  Promising.set(path, value)        the one way to change the model, then draw again
  Promising.draw()                  draw the model into root
  Promising.act({ to, value, toggle, go })
  Promising.go(page)
  Promising.state()                 where the site is now: { page, user, structure, time, dim }
  Promising.visit(state)            go there, as a saved link does
  Promising.submit({ to, go, store, call, data })   what a form does when sent

  Promising.files                   every loaded file, by its path in the site: 'meta/axioms.yaml',
                                    'pages/start.yaml', 'data/incidenter.yaml'
  Promising.page(name)              the nodes of a page
  Promising.local(name)             what a page defines for itself: { components, axioms, content }
  Promising.draw_page(name, model)  a page's content as dom, with its own components
  Promising.file(page)              the file behind it: 'pages/start.yaml', 'meta/axioms.yaml' for meta/axioms
  Promising.meta(name)              a meta file's path: 'meta/axioms.yaml'
  Promising.replace(path, data)     use new contents for a file, e.g. from the code editor
  Promising.revert(paths)           load files again, forgetting the changes
  Promising.changed()               the files that differ from what was loaded
  Promising.read                    the model paths the conditions read in the last draw

The model is a plain object in five parts (docs/site.md):

  asked      what the user asked for: exactly what the address holds
               page, user, structure, time (null: now), dimension (switched on by hand),
               filter (what one wants to see, on every page: - filter: on a page, docs/filter.md),
               and the parameters a part of the structure declares (asked: [ - valdistrikt ])
  config     model.yaml, fixed while the site runs
               site_name, login_page, filter_page, time_min, time_max, panel …
  provided   worked out by the system before every draw; never set by hand
               user, persons, time, axiom, dimension, start_page, parent_page,
               return_page, previous_page, previous_address, shared, backend, and what site.js derives
  ui         how the screen is now, never shared
               menu_open, panel_open, fullscreen, menu_hidden, slow, group
  site       everything else: what forms send, and so on

*/

window.Promising ||= {};

(() => {

  'use strict';

  const P = Promising;
  const META = ['model', 'structures', 'components', 'persons', 'axioms', 'dimensions', 'links', 'data'];
  const derivers = [];
  const drawers = [];
  const loaded = {};
  let root = null;
  // The parts of the model, and the parameters in asked that every page keeps
  const PARTS = ['asked', 'config', 'provided', 'ui', 'site'];
  const GLOBAL = ['page', 'user', 'structure', 'time', 'dimension', 'filter'];
  // What the address one arrived at gave, for the page it goes to
  let given = H.params();

  P.model = {};
  P.files = {};
  P.structures = {};
  P.persons = [];

  P.derive = fn => derivers.push(fn);
  P.drawn = fn => drawers.push(fn);


  // ── Loading ─────────────────────────────────────────────────────────────────

  // A file of the site, parsed: meta/ the meta files, pages/ the pages, data/ the data.
  // What was loaded is remembered so changes can be found.
  P.load = async path => {
    try {
      P.files[path] = await H.request(P.site + path, { bust: true });
      // At the start the first page waits once for everything (prepare)
      if (P.model?.asked?.page) await P.lag('fresh');
    } catch (error) {
      console.warn('[promising] could not load', path, error.message);
      P.files[path] = null;
    }
    loaded[path] = text(P.files[path]);
    return P.files[path];
  };

  const text = data => data === null || data === undefined ? null : P.yaml.dump(data);
  P.META = META;
  P.meta = name => `meta/${name}.yaml`;
  // The file behind a page. meta/<name> is the meta file itself, drawn as a page.
  P.file = page => {
    const meta = String(page).match(/^meta\/(.+)$/);
    return meta && META.includes(meta[1]) ? P.meta(meta[1]) : `pages/${page}.yaml`;
  };
  // A data file: data/vallokaler.json
  P.data_file = name => 'data/' + name;

  // The sources of data in meta/data.yaml, by id: files in data/, shared files, services
  P.sources = {};
  P.source = id => P.sources[String(id ?? '')] ?? null;
  // The json file behind in: a file named as it is (vallokaler.json, geo/län.geojson) or a source's id
  const JSON_FILE = /\.(geo)?json$/;
  P.json_of = where => {
    where = String(where ?? '');
    if (JSON_FILE.test(where)) return where;
    const file = P.source(where)?.file;
    return typeof file === 'string' && JSON_FILE.test(file) ? file : null;
  };
  // A source's areas: which area of each map layer an item is in, by its fields:
  // { län: ['LÄNSKOD'], kommuner: ['LÄNSKOD', 'KOMMUNKOD'] }
  const fieldsOf = v => [].concat(v ?? []).flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
  P.areas_of = source => {
    const given = source?.areas;
    const pairs = Array.isArray(given) ? given.flatMap(e => e && typeof e === 'object' ? Object.entries(e) : [])
      : given && typeof given === 'object' ? Object.entries(given) : [];
    return Object.fromEntries(pairs.map(([layer, fields]) => [layer, fieldsOf(fields)]));
  };
  // The id of the area of a layer (a source with area: true, or its id) an item is in: its
  // fields' values joined (1082); null when the source does not say
  P.area_of = (source, item, layer) => {
    const fields = P.areas_of(source)[layer?.id ?? layer];
    return fields?.length ? fields.map(k => item?.[k] ?? '').join('') : null;
  };
  // The sources everyone adds entries to (shared: true), and the file of one: data/incidenter.yaml
  P.shared_sources = () => Object.values(P.sources).filter(s => s.shared && s.file);
  P.shared_file = name => P.data_file(P.source(name)?.file ?? (String(name).endsWith('.yaml') ? name : name + '.yaml'));

  // Pages made by the system, e.g. meta/pages
  P.system_pages = {};

  P.page = name => P.system_pages[name] || P.files[P.file(name)];

  const loadPage = page => P.page(page) !== undefined ? P.page(page) : P.load(P.file(page));

  P.changed = () => Object.keys(P.files).filter(path => text(P.files[path]) !== loaded[path]);

  // What is here now is what the backend has, e.g. after saving
  P.saved = path => { loaded[path] = text(P.files[path]); };

  P.replace = (path, data) => {
    P.files[path] = data;
    if (path === P.meta('model')) fromFile();
    if (META.some(name => path === P.meta(name))) apply();
    P.draw();
  };

  // Load files again as they are on the server, forgetting changes made here
  P.revert = async paths => {
    await Promise.all(paths.map(P.load));
    if (paths.includes(P.meta('model'))) fromFile();
    apply();
    P.draw();
  };

  const modelFile = () => P.records.all(P.files[P.meta('model')], 'model')[0] || {};

  // What asked is before the address says anything: model.yaml's asked, and the filter's
  // values from the - filter: entries of the pages
  const startAsked = () => ({ page: null, user: null, structure: 'default', time: null, dimension: {},
    ...JSON.parse(JSON.stringify(modelFile().asked || {})), filter: P.filter_start() });

  // The - filter: entries of the pages loaded (not those with to:, which change a page's own
  // parameter), and the value each starts with
  // (also inside other elements, e.g. a div that puts two side by side)
  const deep = (nodes, kind) => !Array.isArray(nodes) ? [] : [...P.records.all(nodes, kind),
    ...nodes.flatMap(n => n && typeof n === 'object' && !Array.isArray(n) ? Object.entries(n).filter(([k]) => k !== kind).flatMap(([, v]) => deep(v, kind)) : [])];
  P.filters = () => Object.entries(P.files).filter(([file]) => file.startsWith('pages/'))
    .flatMap(([, content]) => deep(content, 'filter'))
    .filter(f => f.name !== undefined && f.name !== null && (f.to === undefined || f.to === null));
  // A filter with from: starts with what the person logged in has there (- from: user.röstlängdsnr.län)
  P.filter_start = () => {
    const user = P.persons?.find(person => String(person.id) === String(P.model?.asked?.user));
    return Object.fromEntries(P.filters().map(f => {
      const own = f.from !== undefined && f.from !== null && user ? H.get({ user }, String(f.from).replace(/^provided\./, '')) : undefined;
      const value = own !== undefined && own !== null && own !== '' ? own : f.value;
      return [String(f.name), value === undefined || value === null ? '' : String(value)];
    }));
  };
  // Who the filter was last started for: another one logged in, and it starts anew from them
  let filterUser;

  // config, ui and site from model.yaml again, e.g. after it was edited
  function fromFile ()
  {
    const file = modelFile();
    P.model.config = { login_page: 'login', site_name: 'promising', ...file.config };
    P.model.ui = { ...P.model.ui, ...file.ui };
    P.model.site = { ...P.model.site, ...file.site };
  }

  // A structure can use another, as components use components: an entry named after it
  // (- lokaler: []) is replaced by its pages, where it stands. At the top of a structure they
  // are its pages, inside a page they are the pages below it. The keys of a page cannot be
  // the name of a structure.
  const NODE_KEYS = ['id', 'href', 'title', 'icon', 'color', 'structure', 'requires', 'asked', 'open'];
  P.NODE_KEYS = NODE_KEYS;

  function included (file)
  {
    const list = Array.isArray(file) ? file : [];
    const entries = Object.fromEntries(list
      .filter(e => P.records.isEntries(e?.structure))
      .map(e => [String(e.structure.find(x => 'id' in x)?.id), e.structure]));
    for (const id of Object.keys(entries)) {
      if (NODE_KEYS.includes(id)) console.warn(`[promising] a structure cannot be called ${id}: it is a key of a page`);
    }
    const expand = (items, trail) => items.flatMap(entry => {
      const [key, value] = Object.entries(entry ?? {})[0] ?? [];
      if (key === 'structure' && P.records.isEntries(value)) return [{ structure: expand(value, trail) }];
      if (NODE_KEYS.includes(key) || !(key in entries)) return [entry];
      if (trail.includes(key)) {
        console.warn(`[promising] structures use each other in a circle: ${[...trail, key].join(' → ')}`);
        return [];
      }
      return expand(entries[key].filter(e => !('id' in e)), [...trail, key]);
    });
    return list.map(e => P.records.isEntries(e?.structure)
      ? { structure: expand(e.structure, [String(e.structure.find(x => 'id' in x)?.id)]) }
      : e);
  }

  // Make the meta files into the objects the system works with
  function apply ()
  {
    const file = name => P.files[P.meta(name)];
    P.structures = Object.fromEntries(P.records.all(included(file('structures')), 'structure', ['structure']).map(s => [s.id, s.structure || []]));
    P.persons = P.records.all(file('persons'), 'person');
    P.components = {};
    for (const entry of file('components') || []) {
      const definition = entry && entry.component;
      const id = Array.isArray(definition) && definition.find(e => e && 'id' in e)?.id;
      if (id) P.components[id] = definition.filter(e => !(e && 'id' in e));
    }
    P.sources = Object.fromEntries(P.records.all(file('data'), 'source').map(s => [String(s.id), s]));
    P.axioms.read(file('axioms'));
    P.dimensions.read(file('dimensions'));
  }

  // site: the folder with meta/, pages/ and data/, from the page (index.html)
  P.start = async ({ site = '', root: target = '#app', backend = null, every = 5000 } = {}) => {
    P.site = site && !site.endsWith('/') ? site + '/' : site;
    P.root = root = target;
    // Until the first page is ready
    H.mount(root, H.el('div', { class: 'promising-progress promising-starting', role: 'progressbar', 'aria-label': 'Loading' }));
    document.addEventListener('click', clicked, true);

    await Promise.all(META.map(name => P.load(P.meta(name))));
    P.model = { asked: startAsked(), config: {}, provided: {}, ui: { menu_open: false, panel_open: false }, site: {} };
    fromFile();
    apply();
    readAddress();

    // Files with entries everyone adds to, e.g. from forms with store: (shared: true in data.yaml)
    await Promise.all(P.shared_sources().map(s => P.load(P.shared_file(s.id))));

    // Load every page in the structure now, so search has something to search
    // and the page with the filter's entries (config.filter_page), whatever the structure
    await Promise.all(P.pages_in(P.structure()).concat(P.model.config.login_page, P.model.config.filter_page ?? []).map(loadPage));
    // The filter starts with what its - filter: entries say, the address over it
    P.model.asked.filter = { ...P.filter_start(), ...P.model.asked.filter };
    filterUser = P.model.asked.user ?? null;

    P.router = H.router({
      param: 'page',
      start: P.structure()[0]?.href || 'start',
      params: page => address(page),
      // A link or the back button: asked is what its address says, and nothing else
      arrive: values => {
        given = values;
        P.model.asked = { ...startAsked(), page: P.model.asked.page };
        readAddress(values);
        derive();
      },
      render: async page => {
        await prepare(page);
        await endProgress();
        const a = P.model.asked;
        if (page !== a.page) {
          P.model.provided.previous_page = a.page;
          P.model.provided.previous_address = a.page ? drawnAddress : null;
          if (a.page) scrolls.set(drawnAddress, window.scrollY);
        }
        const from = a.page;
        prune(a, from, page, given);
        await seed(a, from, page, given);
        given = {};
        a.page = page;
        P.model.ui.menu_open = false;
        P.draw();
        document.querySelector(root).querySelector('[autofocus]')?.focus({ preventScroll: true });
        // Back (a back: link or the back button): where one was on that page when one left it
        const back = returning;
        returning = false;
        return back ? scrolls.get(drawnAddress) : undefined;
      },
    });

    if (backend && P.backend) P.backend.connect(backend, { every });
  };

  // The parameters of asked a page keeps besides the global ones: those declared with asked: on
  // the page or a page above it in the structure, e.g. - asked: [ - valdistrikt, - öppen ].
  // Each belongs to the page that declares it: { valdistrikt: 'vallokaler', öppen: 'vallokaler' }
  // An entry can say where the parameter starts, from the filter: - karta.län: filter.län,
  // or looked up in a source: - öppen.LÄN: [ - from: filter.län, - in: vallokaler, - as: LÄN ],
  // and only when something holds: - karta.län: [ - from: filter.län, - when: asked.filter.fokus == på ]
  const top = key => String(key).split('.')[0];
  const declared = s => [].concat(s.asked ?? []).flatMap(entry => entry !== null && typeof entry === 'object'
    ? Object.entries(entry) : [[String(entry), null]]);
  const lookup = spec => {
    if (spec === null || spec === undefined) return null;
    if (typeof spec !== 'object') return { from: String(spec) };
    const o = Array.isArray(spec) ? Object.assign({}, ...spec.filter(e => e && typeof e === 'object')) : spec;
    return o.from ? { ...o, from: String(o.from) } : null;
  };
  P.asked_on = page => {
    const owners = {};
    for (const s of P.locate(page) || []) for (const [name] of declared(s)) owners[top(name)] = s.href;
    return owners;
  };
  // Where the parameters of a page start: { 'karta.län': { from: 'filter.län' } }
  P.asked_from = page => {
    const from = {};
    for (const s of P.locate(page) || []) for (const [name, spec] of declared(s)) if (lookup(spec)) from[name] = lookup(spec);
    return from;
  };

  // The parameters that go along from one page to another: declared by the same page for both
  // (Before the first page, all that the page declares.)
  const shared = (from, to) => {
    const a = from ? P.asked_on(from) : null, b = P.asked_on(to);
    return Object.keys(b).filter(k => !GLOBAL.includes(k) && (!a || a[k] === b[k]));
  };

  // Going to a page: the parameters it does not share with the page one came from are gone,
  // except those the address gave (a link, the back button), when the page declares them
  function prune (asked, from, to, given = {})
  {
    const named = new Set(Object.keys(given).map(top));
    const keep = new Set([...GLOBAL, ...shared(from, to), ...Object.keys(P.asked_on(to)).filter(k => named.has(k))]);
    for (const key of Object.keys(asked)) if (!keep.has(key)) delete asked[key];
  }

  // Arriving at a page: its parameters start from the filter (asked.filter), unless they came
  // along from the page one was on or the address gives them. Changed on the page they last
  // until one leaves it; the filter itself is changed on the page with its - filter: entries.
  async function seed (asked, from, to, given = {})
  {
    const kept = new Set(from ? shared(from, to) : []);
    const named = new Set(Object.keys(given).map(top));
    for (const [path, spec] of Object.entries(P.asked_from(to))) {
      if (kept.has(top(path)) || named.has(top(path))) continue;
      if (spec.when !== undefined && spec.when !== null && !P.render.test(String(spec.when), { ...P.model, asked })) continue;
      const value = H.get(asked, spec.from);
      if (value === undefined || value === null || value === '') continue;
      if (!spec.in) {
        H.set(asked, path, value);
        continue;
      }
      const found = await translate(spec, value);
      if (found !== undefined && found !== null && found !== '') H.set(asked, path, found);
    }
  }

  // A filter's value as something else, from a source: the first item in the filter's area
  // (filter.län is a län by its - in: län, found by the source's areas:), and its field as:.
  // Without areas for that layer, an item whose match: fields joined are the value.
  async function translate (spec, value)
  {
    const source = P.source(spec.in);
    const file = P.json_of(spec.in);
    const items = file ? await P.json(file) : null;
    if (!Array.isArray(items)) return null;
    const name = String(spec.from).replace(/^filter\./, '');
    const layer = P.filters().find(f => String(f.name) === name)?.in;
    const match = fieldsOf(spec.match);
    const item = items.find(i => match.length
      ? match.map(k => i[k] ?? '').join('') === String(value)
      : P.area_of(source, i, layer) === String(value));
    return item ? (spec.as ? item[spec.as] : value) : null;
  }

  // An object as dotted keys: { öppen: { LÄN: 'Skåne län' } } → { 'öppen.LÄN': 'Skåne län' }
  const flat = (obj, prefix = '') => Object.entries(obj ?? {}).flatMap(([k, v]) => v !== null && typeof v === 'object' && !Array.isArray(v)
    ? flat(v, prefix + k + '.') : [[prefix + k, v]]);

  // The address of a page: the global parameters, and those of asked that go along to it
  function address (page = P.model.asked.page)
  {
    const a = P.model.asked;
    const chosen = P.dimensions.chosen();
    // The filter where it is not what the pages start it with; none: emptied
    const start = P.filter_start();
    const filter = Object.entries(a.filter || {}).filter(([k, v]) => String(v ?? '') !== (start[k] ?? ''))
      .map(([k, v]) => ['filter.' + k, v === null || v === undefined || v === '' ? 'none' : v]);
    return {
      ...Object.fromEntries(flat(Object.fromEntries(shared(a.page, page).map(k => [k, a[k]])))),
      ...Object.fromEntries(filter),
      user: a.user,
      structure: a.structure !== 'default' && a.structure,
      time: a.time,
      // dim=none: none at all, also when model.yaml switches some on
      dim: chosen.join(',') || (Object.values(startAsked().dimension).some(Boolean) ? 'none' : null),
    };
  }

  // ?user=2&structure=snål&time=2026-09-01&dim=dev-code,dev-slow&valdistrikt=01/80/0101
  function readAddress (params = H.params())
  {
    const a = P.model.asked;
    for (const [key, value] of Object.entries(params)) {
      if (key === 'page' || key === 'key') continue;
      // The dimensions in the address replace those model.yaml starts with
      if (key === 'dim') {
        a.dimension = {};
        for (const id of String(value).split(',')) if (id && id !== 'none') a.dimension[id] = true;
      }
      else if (key.startsWith('filter.')) H.set(a, key, value === 'none' ? '' : value);
      // A saved link: { filter: { kommun: '1080' } }, over what the filter starts with
      else if (key === 'filter' && value && typeof value === 'object') Object.assign(a.filter ||= {}, value);
      else H.set(a, key, value);
    }
  }


  // ── Changing the model ──────────────────────────────────────────────────────

  // Axioms and dimensions follow every change, also the silent ones from fields
  P.set = (path, value, { render = true } = {}) => {
    if (!PARTS.includes(String(path).split('.')[0])) console.warn(`[promising] ${path} is in none of the model's parts: ${PARTS.join(', ')}`);
    H.set(P.model, path, value);
    console.log('[promising]', path, '=', value);
    derive();
    if (render) {
      P.draw();
      P.router.sync();
    }
  };

  P.act = ({ to, value, toggle, go }) => {
    const later = { render: !go };
    // toggle alone flips true/false; with a value it opens that value, or closes it if it is open
    if (toggle && value !== undefined && !to) P.set(toggle, String(H.get(P.model, toggle)) === String(value) ? null : value, later);
    else if (toggle) P.set(toggle, !P.render.truthy(H.get(P.model, toggle)), later);
    if (to) P.set(to, value === undefined ? true : value, later);
    if (go) P.go(go);
  };

  P.go = page => P.router.go(page);

  // Whether the time has been moved from now, by hand or in the address
  P.time_moved = () => !!P.model.asked.time;

  // Where the site is now, with the time also when it has not been moved, so a saved link keeps it
  P.state = () => Object.fromEntries(Object.entries({ page: P.model.asked.page, ...address(), time: P.model.provided.time })
    .filter(([, v]) => v !== null && v !== undefined && v !== false && v !== ''));

  // Go to a state: asked is what it names, and nothing else
  P.visit = ({ page, ...state }) => {
    if (Array.isArray(state.dim)) state.dim = state.dim.join(',');
    P.model.asked = { ...startAsked(), page: P.model.asked.page };
    readAddress(state);
    derive();
    return P.go(page || P.model.asked.page);
  };

  // What a form sends: written to the model at to, stored through the backend at store
  P.submit = async ({ to, go, store, call, data }) => {
    // A service answers into to (services.js), and the page goes on once it has
    if (call) {
      await P.call(call, data, to);
      if (go) P.go(go);
      return;
    }
    if (to) P.set(to, data, { render: !go });
    if (store) {
      if (P.store) P.store(store, data);
      else console.warn('[promising] store needs the backend:', store);
    }
    if (go) P.go(go);
  };


  // ── Structure ───────────────────────────────────────────────────────────────

  P.structure = (name = P.model.asked?.structure) => P.structures[name] || P.structures.default || [];

  P.pages_in = items => items.flatMap(s => [s.href, ...P.pages_in(s.structure || [])]);

  // The chain of structure nodes from the top down to href, or null
  P.path = (href, items = P.structure(), trail = []) => {
    for (const item of items) {
      const here = [...trail, item];
      if (item.href === href) return here;
      const below = P.path(href, item.structure || [], here);
      if (below) return below;
    }
    return null;
  };

  // The path to href in the active structure, or else default, or else any structure
  P.locate = href => {
    for (const name of [P.model.asked?.structure, 'default', ...Object.keys(P.structures)]) {
      const path = P.structures[name] && P.path(href, P.structures[name]);
      if (path) return path;
    }
    return null;
  };

  // The nearest value of key, from the page itself up through its parents
  P.inherit = (href, key) => (P.locate(href) || []).slice().reverse().find(s => s[key] != null)?.[key] ?? null;

  P.title = href => P.locate(href)?.at(-1)?.title ?? null;

  // Used by vars-defaults in components, e.g. - title: page-title
  const pageOf = vars => typeof vars.href === 'string' && vars.href.startsWith('page:') ? vars.href.slice(5) : null;
  P.defaults = {
    'page-title': vars => pageOf(vars) && P.title(pageOf(vars)),
    'page-icon': vars => pageOf(vars) && P.inherit(pageOf(vars), 'icon'),
    'page-color': vars => pageOf(vars) && P.inherit(pageOf(vars), 'color'),
  };


  // ── Drawing ─────────────────────────────────────────────────────────────────

  function derive (m = P.model)
  {
    const a = m.asked;
    const p = m.provided ||= {};
    // Logged in or out: the filters with from: start from the person (only for the real model)
    if (m === P.model && filterUser !== undefined && (a.user ?? null) !== filterUser) {
      filterUser = a.user ?? null;
      const start = P.filter_start();
      for (const f of P.filters()) if (f.from !== undefined && f.from !== null) H.set(a, 'filter.' + f.name, start[String(f.name)]);
    }
    p.time = a.time || new Date().toISOString();
    p.persons = P.persons;
    p.user = P.persons.find(person => String(person.id) === String(a.user)) || null;
    p.start_page = P.structure(a.structure)[0]?.href ?? null;
    // The page above this one, e.g. for an "up" link: { href, title }, or null at the top
    const above = (P.locate(a.page) || []).at(-2);
    p.parent_page = above ? { href: above.href, title: above.title ?? above.href } : null;
    // Where the login page should go afterwards: the page that asked for it, the page it was opened from, or the start page
    p.return_page = [a.page, p.previous_page].find(page => page && page !== m.config.login_page) ?? p.start_page;
    // shared.<id>: the entries in a shared file, as objects
    p.shared = Object.fromEntries(P.shared_sources().map(s => [s.id, P.records.all(P.files[P.shared_file(s.id)], 'entry')]));
    for (const fn of derivers) fn(m);
    // Dimensions twice: axioms may read dimensions, and a dimension's requires may read axioms
    P.dimensions.evaluate(m);
    P.axioms.evaluate(m);
    // The page's own axioms, after the others, so they can use them (and win over one with their id)
    if (a.page) P.axioms.add(P.local(P.visible(a.page, m))?.axioms ?? [], m);
    P.dimensions.evaluate(m);
  }

  // The model as it would be if something else were asked, e.g. another user, with everything derived again
  P.derived = asked => {
    const m = { ...P.model, asked: { ...P.model.asked, ...asked }, provided: { ...P.model.provided } };
    derive(m);
    return m;
  };

  // A page whose requires (in the structure, inherited) does not hold shows the login page instead
  P.visible = (page, m = P.model) => {
    const requires = P.inherit(page, 'requires');
    const login = m.config?.login_page;
    if (requires === null || page === login || [].concat(requires).every(c => P.render.test(String(c), m))) return page;
    return P.page(login) ? login : page;
  };

  // A page can define components and axioms for itself, written as in components.yaml and
  // axioms.yaml, at its top level. They are not drawn; the rest of the page is its content.
  // Only pages in pages/: meta/axioms is axioms.yaml itself, drawn record by record.
  const locals = new WeakMap();
  P.local = name => {
    const nodes = P.page(name);
    if (!Array.isArray(nodes) || !P.file(name).startsWith('pages/')) return null;
    if (!locals.has(nodes)) {
      const kind = n => P.render.entry(n)[0];
      const components = {};
      for (const n of nodes.filter(n => kind(n) === 'component')) {
        const definition = Array.isArray(n.component) ? n.component : [];
        const id = definition.find(e => e && typeof e === 'object' && 'id' in e)?.id;
        if (id) components[id] = definition.filter(e => !(e && typeof e === 'object' && 'id' in e));
      }
      locals.set(nodes, {
        components,
        axioms: nodes.filter(n => kind(n) === 'axiom' && P.records.isEntries(n.axiom)).map(n => P.records.read(n.axiom)),
        content: nodes.filter(n => !['component', 'axiom'].includes(kind(n))),
      });
    }
    return locals.get(nodes);
  };

  // ── On its way ──────────────────────────────────────────────────────────────

  // dev-slow: a slow connection, to see what it is like. What waits how much more, in ms:
  //   ui.slow.fresh      what is not cached: a file the first time, the first page
  //   ui.slow.cached     a page change where everything is already here
  //   ui.slow.services   a service call (never cached)
  P.SLOW = { fresh: 1500, cached: 0, services: 1000 };
  P.slow = kind => {
    if (!P.model?.provided?.dimension?.['dev-slow']) return 0;
    const set = P.model.ui.slow;
    const ms = set !== null && typeof set === 'object' ? set[kind] : set;
    return Math.max(0, Number(ms ?? P.SLOW[kind]) || 0);
  };
  P.lag = kind => new Promise(resolve => setTimeout(resolve, P.slow(kind)));

  // Something a page waits for, e.g. a json file. While a page is being prepared it is waited for
  // before the page is shown; otherwise the page is drawn again when it has come.
  let waiting = null;
  P.waitFor = promise => {
    if (waiting) waiting.push(promise);
    else promise.then(() => P.draw());
  };

  // The page and what it needs, before it is shown: drawn where no one sees it until nothing more
  // is asked for, so one does not arrive at a page that then loads
  async function prepare (page)
  {
    // The first page: nothing is cached yet
    await P.lag(P.model.asked.page ? 'cached' : 'fresh');
    await loadPage(page);
    for (let round = 0; round < 5; round++) {
      const asked = waiting = [];
      try {
        const model = { ...P.model, asked: { ...P.model.asked, page } };
        P.draw_page(P.visible(page, model), model);
      } catch (e) {
        // The real draw shows what went wrong
      } finally {
        waiting = null;
      }
      if (!asked.length) return;
      await Promise.all(asked);
    }
  }

  // What was clicked to go somewhere shows that it is on its way (promising.css): the nearest
  // [data-progress] around it, e.g. a table row, or the link or button itself
  let progress = null;
  function clicked (event)
  {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const source = event.target.closest?.('a[data-page], [data-go]');
    if (!source || source.target) return;
    returning = 'back' in source.dataset;
    endProgress(true);
    const el = source.closest('[data-progress]') || source;
    el.classList.add('promising-progress');
    progress = { el, at: Date.now() };
  }

  // Done: the bar fills up quickly, unless it was so quick that it was hardly seen
  async function endProgress (now = false)
  {
    const p = progress;
    progress = null;
    if (!p || !p.el.isConnected) return;
    if (!now && Date.now() - p.at > 100) {
      p.el.style.setProperty('--promising-progress-from', getComputedStyle(p.el, '::before').width);
      p.el.classList.add('promising-progress-done');
      await new Promise(resolve => setTimeout(resolve, 160));
    }
    p.el.classList.remove('promising-progress', 'promising-progress-done');
  }

  // A page drawn by the system as a whole, e.g. meta/persons as one table: name → (nodes, model) => dom
  P.page_draw = {};

  P.draw_page = (name, model) => {
    if (P.page_draw[name]) return P.page_draw[name](P.page(name) || [], model);
    const local = P.local(name);
    if (!local) return P.render.nodes(P.page(name) || [], model);
    return P.render.scope(local.components, () => P.render.nodes(local.content, model));
  };

  // Nodes drawn after a page, e.g. the local axioms on meta/axioms
  P.page_after = {};

  // - page: [] in the layout component draws the current page, with its title as h1 unless it has one
  // Something on its way: a wheel that turns, shown only if it takes a while (promising.css).
  //   - spinner:
  //     - text: Hämtar vallokaler…
  P.spinner = text => H.el('div', { class: 'promising-spinner', role: 'status', 'aria-label': text ? null : 'Loading' },
    H.el('span', { class: 'promising-spinner-wheel', 'aria-hidden': 'true' }), text ? H.el('span', String(text)) : null);
  P.builtins.spinner = vars => P.spinner(vars.text);

  P.builtins.page = (vars, model) => {
    const page = P.visible(model.asked.page, model);
    const content = P.local(page)?.content ?? P.page(page);
    // No page yet: on its way (promising.css)
    if (!page) return H.el('div', { class: 'promising-progress promising-page-loading', role: 'progressbar', 'aria-label': 'Loading' });
    if (!Array.isArray(content)) return H.el('p', { class: 'promising-missing' }, `[page ${page} not found]`);
    const first = P.render.entry(content[0])[0];
    const title = P.title(page);
    return [first !== 'h1' && title && H.el('h1', title), P.draw_page(page, model),
      P.page_after[page] && P.render.nodes(P.page_after[page], model)];
  };

  // fullscreen: true is the whole page in the browser's full screen, a selector ('.fr') only that
  // part of it. The part is drawn anew with every change, which would end its full screen, so it
  // is the root that goes full screen, with all in it but the part hidden (promising.css). The
  // class fullscreen on body lets the site use the width. Asked for only when it changes (the
  // browser wants a click behind it); leaving with Escape sets it false again.
  let wanted = false;
  function fullscreen (value)
  {
    const element = document.querySelector(root);
    const part = typeof value === 'string' && value ? value : null;
    element?.classList.toggle('promising-fullscreen', !!part);
    if (part) element?.querySelector(part)?.classList.add('promising-fullscreen-part');
    if (value === wanted) return;
    wanted = value;
    H.fullscreen(!!value, part ? element : document.documentElement).catch(() => {});
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && P.model.ui.fullscreen) P.set('ui.fullscreen', false);
  });

  let drawnAddress = null;
  // How far down each address was when it was left, for going back to it
  const scrolls = new Map();
  let returning = false;
  addEventListener('popstate', () => { returning = true; });
  P.draw = () => {
    // Before the first page is ready, e.g. the backend telling something, the bar stays
    if (!P.model.asked?.page) return;
    derive();
    const m = P.model;
    const scroll = window.scrollY;
    const layout = P.components.layout ? [{ layout: [] }] : [{ page: [] }];
    // While the page itself is drawn (not another drawing of it, e.g. the panel's for each test
    // person): a builtin that keeps its element from one draw to the next, the map, gives it only then
    P.drawing = true;
    let drawn;
    try {
      drawn = P.render.watch(() => P.render.nodes(layout, m));
    } finally {
      P.drawing = false;
    }
    // An element that is drawn again (a map's search field) keeps the focus, and where one types
    const active = document.activeElement;
    const typing = active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
    H.mount(root, drawn.result);
    if (active && active !== document.body && active.isConnected && document.activeElement !== active) {
      active.focus({ preventScroll: true });
      if (typing) try { active.setSelectionRange(...typing); } catch { /* not a text field */ }
    }
    P.read = drawn.read;

    const page = m.asked.page;
    const title = P.title(page);
    document.title = title ? `${title} – ${m.config.site_name}` : m.config.site_name;
    paint(P.inherit(page, 'icon'), P.inherit(page, 'color'));
    markRelated();

    // Active dimensions as classes on body: dim-logged-in, dim-dev-code …
    for (const c of [...document.body.classList]) if (c.startsWith('dim-')) document.body.classList.remove(c);
    for (const [id, on] of Object.entries(m.provided.dimension || {})) if (on) document.body.classList.add('dim-' + id);
    P.dimensions.style(m);
    document.body.classList.toggle('fullscreen', !!m.ui.fullscreen);
    fullscreen(m.ui.fullscreen || false);
    // Focus that went with the old page (a button that is gone, a field drawn anew) goes to autofocus
    if (!document.activeElement?.isConnected || document.activeElement === document.body) {
      document.querySelector(root)?.querySelector('[autofocus]')?.focus({ preventScroll: true });
    }
    for (const fn of drawers) fn(m);
    // The address of what is drawn, all of it, for a link back here from the next page
    drawnAddress = P.router.url(page);
    window.scrollTo(0, scroll);
  };

  // Favicon and --page-color from the nearest icon and color in the structure
  function paint (icon, color)
  {
    const escape = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    const svg = icon
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${escape(icon)}</text></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="${escape(color || '#0055a5')}"/></svg>`;
    let link = document.querySelector('link[rel="icon"]');
    if (!link) document.head.append(link = H.el('link', { rel: 'icon' }));
    link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);

    if (color) document.documentElement.style.setProperty('--page-color', color);
    else document.documentElement.style.removeProperty('--page-color');
  }

  // Links to the page you came from, or to one of its parents, get the class "related"
  function markRelated ()
  {
    const previous = P.model.provided.previous_page && P.path(P.model.provided.previous_page);
    if (!previous) return;
    const hrefs = previous.map(s => s.href);
    for (const a of document.querySelectorAll(`${root} a[data-page]`)) {
      if (hrefs.includes(a.dataset.page) && a.dataset.page !== P.model.asked.page && a.dataset.page !== P.model.provided.start_page) a.classList.add('related');
    }
  }

})();
