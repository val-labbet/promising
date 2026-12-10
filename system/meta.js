/*

The meta level: the meta files drawn as pages. meta/axioms is axioms.yaml
itself, and its entries are drawn by these builtins. The same file is read into
the model, so there is one source with two uses.

  ?page=meta/structures   - structure:   the menus, as trees
  ?page=meta/axioms       - axiom:       with the value they have right now
  ?page=meta/persons      - person:      with a button to log in as them
  ?page=meta/components   - component:   the code and what it looks like
  ?page=meta/dimensions   - dimension:   with a switch where it can be switched
  ?page=meta/model        - model:       the start values
  ?page=meta/links        - link:        a saved state, with a link that goes there
  ?page=meta/pages        the overview: now, changes, saved states and every page
  ?page=meta/data         - source:      the data: files, shared files, services; where they
                                         are used and whether they can be saved

  Promising.keep(title)   save where the site is now as a link in links.yaml

Every record has an id, shown on it and used as its html id (axiom-<id>).
A component in components.yaml with the same name is used instead.
Edit the files with the dev-code dimension.

*/

window.Promising ||= {};
Promising.builtins ||= {};

(() => {

  'use strict';

  const P = Promising;
  const B = P.builtins;

  const record = (raw, lists) => P.records.isEntries(raw) ? P.records.read(raw, lists) : {};

  // A record's fields as a definition list, nested for objects and lists
  function fields (obj, skip = [])
  {
    const rows = Object.entries(obj).filter(([k]) => !skip.includes(k));
    if (!rows.length) return null;
    return H.el('dl', { class: 'meta-fields' }, rows.map(([k, v]) => [H.el('dt', k), H.el('dd', value(v))]));
  }

  function value (v)
  {
    if (Array.isArray(v)) return v.every(x => x === null || typeof x !== 'object')
      ? v.map(String).join(', ')
      : H.el('ol', v.map(x => H.el('li', value(x))));
    if (v !== null && typeof v === 'object') return fields(v);
    return v === null ? H.el('code', 'null') : typeof v === 'string' ? v : H.el('code', String(v));
  }

  // Ids must be unique within their file
  function duplicate (kind, id)
  {
    const file = { person: 'persons', axiom: 'axioms', dimension: 'dimensions', component: 'components', structure: 'structures', link: 'links', source: 'data' }[kind];
    const all = P.records.all(P.files[P.meta(file)], kind).map(r => String(r.id));
    return all.filter(x => x === String(id)).length > 1;
  }

  function card (kind, id, title, ...content)
  {
    return H.el('article', { class: ['meta-card', 'meta-' + kind], id: `${kind}-${id}` },
      H.el('header', { class: 'meta-card-head' },
        H.el('h2', title ?? String(id)),
        H.el('code', { class: 'meta-id' }, `${kind} ${id ?? '(no id)'}`),
        (id === undefined || id === null) && H.el('span', { class: 'promising-missing' }, 'needs an id'),
        id !== undefined && duplicate(kind, id) && H.el('span', { class: 'promising-missing' }, 'the id is used more than once')),
      content);
  }

  const button = (text, onclick) => H.el('button', { type: 'button', onclick }, text);
  const pageLink = href => H.el('a', { href: P.router.url(href), 'data-page': href }, href);


  // ── person ──────────────────────────────────────────────────────────────────

  B.person = (vars, model, raw) => {
    const p = record(raw);
    const name = p.namn?.komplett ?? p.name ?? p.id;
    const active = String(p.id) === String(model.asked.user);
    return card('person', p.id, name,
      p.syfte && H.el('p', { class: 'meta-purpose' }, p.syfte),
      active ? H.el('p', H.el('strong', 'Logged in now.')) : button('Log in as ' + name, () => P.set('asked.user', p.id)),
      H.el('details', H.el('summary', 'All fields'), fields(p, ['id', 'syfte'])));
  };


  // meta/persons: all persons in one table, a row each, so their fields can be compared.
  // A field that is an object becomes a column per value, e.g. namn.fnamn and namn.enamn,
  // with the object's name small in front and the columns of one object kept together.
  P.page_draw['meta/persons'] = (nodes, model) => {
    const persons = nodes.filter(n => P.render.entry(n)[0] === 'person').map(n => record(n.person));
    if (!persons.length) return hint('No persons in persons.yaml.');
    const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0;
    // A field that is an object for one person is columns for all (funk: null elsewhere)
    const objects = new Set();
    const find = (obj, prefix) => Object.entries(obj).forEach(([k, v]) => {
      if (isObject(v)) { objects.add([...prefix, k].join('.')); find(v, [...prefix, k]); }
    });
    persons.forEach(p => find(p, []));
    const columns = [];
    const add = (obj, prefix) => {
      for (const [k, v] of Object.entries(obj)) {
        const path = [...prefix, k];
        if (isObject(v)) add(v, path);
        else if (!objects.has(path.join('.')) && !columns.some(c => c.join('.') === path.join('.'))) {
          // After the last column of the same object, so an object's columns stay together
          const at = columns.findLastIndex(c => c.length > 1 && c[0] === path[0]);
          columns.splice(at < 0 || prefix.length === 0 ? columns.length : at + 1, 0, path);
        }
      }
    };
    for (const p of persons) add(Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'id')), []);
    const group = c => (c.length > 1 ? c.slice(0, -1).join('.') : null);
    const starts = columns.map((c, i) => group(c) !== null && group(c) !== group(columns[i - 1] ?? []));
    const shade = [];
    columns.forEach((c, i) => { shade[i] = group(c) === null ? false : starts[i] ? !shade.findLast((x, j) => j < i && group(columns[j]) !== null) : shade[i - 1]; });
    const cls = i => [group(columns[i]) !== null && 'meta-in-object', starts[i] && 'meta-object-start', shade[i] && 'meta-object-shade'];
    const missing = () => H.el('span', { class: 'meta-absent', title: 'Not there' }, '–');
    return H.el('div', { class: 'meta-table-wrap' }, H.el('table', { class: 'meta-table' },
      H.el('thead', H.el('tr',
        H.el('th', { scope: 'col' }, 'person'),
        columns.map((c, i) => H.el('th', { scope: 'col', class: cls(i), title: c.join('.') },
          c.length > 1 && H.el('span', { class: 'meta-object' }, c.slice(0, -1).join('.') + '.'), c.at(-1))))),
      H.el('tbody', persons.map(p => {
        const name = p.namn?.komplett ?? p.name ?? p.id;
        const active = String(p.id) === String(model.asked.user);
        return H.el('tr', { id: `person-${p.id}`, class: active && 'meta-active' },
          H.el('th', { scope: 'row' },
            H.el('strong', name), ' ', H.el('code', { class: 'meta-id' }, p.id ?? '(no id)'),
            (p.id === undefined || p.id === null) && H.el('span', { class: 'promising-missing' }, ' needs an id'),
            p.id !== undefined && duplicate('person', p.id) && H.el('span', { class: 'promising-missing' }, ' the id is used more than once'),
            H.el('br'),
            active ? H.el('small', 'Logged in now') : button('Log in', () => P.set('asked.user', p.id))),
          columns.map((c, i) => {
            // Where an object is null (or not an object), its columns show that, dimmed
            let v = p, whole = false;
            for (const k of c) {
              if (v === null || typeof v !== 'object' || Array.isArray(v)) { whole = v !== undefined; break; }
              v = v[k];
            }
            return H.el('td', { class: [cls(i), whole && 'meta-whole'] }, v === undefined ? missing() : value(v));
          }));
      }))));
  };


  // ── structure ───────────────────────────────────────────────────────────────

  B.structure = (vars, model, raw) => {
    const s = record(raw, ['structure']);
    const active = (model.asked.structure || 'default') === s.id;
    return card('structure', s.id, s.id,
      active ? H.el('p', H.el('strong', 'The active structure.')) : button('Use this structure', () => P.set('asked.structure', s.id)),
      tree(Array.isArray(raw) ? raw : []));
  };

  // The pages as written, with the structures used inside it shown where they are used
  function tree (entries)
  {
    const items = entries.filter(e => {
      const key = Object.keys(e ?? {})[0];
      return (key === 'structure' && P.records.isEntries(e.structure)) || (key && !P.NODE_KEYS.includes(key) && key in P.structures);
    });
    if (!items.length) return null;
    return H.el('ul', { class: 'meta-tree' }, items.map(e => {
      const key = Object.keys(e)[0];
      if (key !== 'structure') {
        return H.el('li', { class: 'meta-included' }, '↳ ', H.el('a', { href: '#structure-' + key }, key),
          H.el('small', ` ${P.pages_in(P.structures[key]).length} pages`));
      }
      const item = record(e.structure, ['structure']);
      const missing = P.files[P.file(item.href)] === null;
      const { href, title, structure, ...rest } = item;
      const shown = Object.entries(rest).filter(([k]) => !(k in P.structures));
      return H.el('li',
        H.el('span', { class: 'meta-node' },
          item.icon && H.el('span', item.icon + ' '),
          item.color && H.el('span', { class: 'meta-swatch', style: { background: item.color } }),
          H.el('strong', title ?? href), ' ', pageLink(href),
          missing && H.el('span', { class: 'promising-missing' }, ' no file'),
          shown.length > 0 && H.el('small', ' ' + shown.map(([k, v]) => `${k}: ${v}`).join(', '))),
        tree(e.structure));
    }));
  }


  // ── axiom ───────────────────────────────────────────────────────────────────

  B.axiom = (vars, model, raw) => {
    const a = record(raw);
    const on = model.provided.axiom?.[a.id];
    const news = model.provided.axiom?.[a.id + '-news'];
    return card('axiom', a.id, a.id,
      H.el('p', { class: 'meta-state' },
        H.el('span', { class: ['meta-value', on ? 'meta-true' : 'meta-false'] }, on ? 'true' : 'false'),
        ' ', H.el('code', `provided.axiom.${a.id}`),
        news && [' – ', H.el('em', news)]),
      fields(a, ['id']));
  };


  // ── dimension ───────────────────────────────────────────────────────────────

  B.dimension = (vars, model, raw) => {
    const d = record(raw);
    const state = P.dimensions.states(model).find(x => x.id === d.id);
    return card('dimension', d.id, d.title ?? d.id,
      H.el('label', { class: 'meta-state' },
        H.el('input', {
          type: 'checkbox',
          checked: !!state?.on,
          disabled: !state?.allowed,
          onchange: event => P.set(`asked.dimension.${d.id}`, event.target.checked),
        }),
        ' ', H.el('code', `provided.dimension.${d.id}`), ' ', H.el('code', `.dim-${d.id}`),
        d.css && [' ', H.el('a', { href: String(d.css), target: '_blank' }, H.el('code', String(d.css)))]),
      fields(d, ['id', 'title', 'css']));
  };


  // ── component ───────────────────────────────────────────────────────────────

  let previewing = false;

  B.component = (vars, model, raw) => {
    const list = Array.isArray(raw) ? raw : [];
    const id = list.find(e => e && typeof e === 'object' && 'id' in e)?.id;
    const definition = list.filter(e => !(e && typeof e === 'object' && 'id' in e));
    const usesPage = JSON.stringify(definition).includes('{"page":');

    // A preview inside a preview, or of the layout around this very page, would never end
    let preview = null;
    if (!previewing && !usesPage && id) {
      previewing = true;
      try { preview = H.el('div', { class: 'meta-preview' }, P.render.nodes([{ [id]: [] }], model)); }
      finally { previewing = false; }
    }

    return card('component', id, id,
      H.el('p', 'Used as ', H.el('code', `- ${id}: []`)),
      preview,
      H.el('details', H.el('summary', 'Code'), H.el('pre', { class: 'meta-code' }, P.yaml.dump(definition))));
  };


  // ── model ───────────────────────────────────────────────────────────────────

  B.model = (vars, model, raw) => card('model', 'model', 'Start values', fields(record(raw)));


  // ── link ────────────────────────────────────────────────────────────────────

  // - link:
  //   - id: trean-valnatt
  //   - title: Trean på valnatten
  //   - page: rapportera-resultat
  //   - user: '3'
  //   - time: '2026-09-13T21:00:00'
  //   - dim: dev-variables
  //
  // Any other entry is a model path, as in the address: - anmälan.namn: Bo
  B.link = (vars, model, raw) => {
    const { id, title, ...state } = record(raw);
    return card('link', id, title ?? id, H.el('p', go(state, 'Go there')), fields(state));
  };

  // The address of a state, so it can also be opened in a new tab or copied
  const address = state => '?' + new URLSearchParams(Object.entries(state).map(([k, v]) => [k, [].concat(v).join(',')]))
    .toString().replace(/%(3A|2F|2C|40)|(?:%[C-F][0-9A-F](?:%[89AB][0-9A-F])+)+/gi, c => decodeURIComponent(c));

  const go = (state, text) => H.el('a', {
    href: address(state),
    onclick: event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      P.visit(state);
    },
  }, text);

  const links = () => P.records.all(P.files[P.meta('links')], 'link');

  // Where the site is now, as a new link last in links.yaml; saved at once with a key
  P.keep = async title => {
    const path = P.meta('links');
    const id = Date.now().toString(36);
    const entry = { link: P.records.write({ id, title: title || id, ...P.state() }) };
    P.replace(path, [...(Array.isArray(P.files[path]) ? P.files[path] : []), entry]);
    if (P.model.provided.backend?.name) await P.backend.save(path);
  };


  // ── Local to a page ─────────────────────────────────────────────────────────

  // meta/axioms and meta/components also show what pages define for themselves, under the page
  P.page_after['meta/axioms'] = [{ 'local-records': [{ kind: 'axiom' }] }];
  P.page_after['meta/components'] = [{ 'local-records': [{ kind: 'component' }] }];

  B['local-records'] = (vars, model) => {
    const kind = vars.kind;
    const pages = Object.keys(P.files).filter(path => path.startsWith('pages/')).map(path => path.slice(6, -5)).sort();
    const global = P.records.all(P.files[P.meta(kind + 's')], kind).map(r => String(r.id));
    const sections = pages.map(page => {
      const own = (P.page(page) || []).filter(n => P.render.entry(n)[0] === kind && Array.isArray(n[kind]));
      if (!own.length) return null;
      // Worked out here as they would be on their page, after the global ones
      const seen = kind === 'axiom' ? { ...model, provided: { ...model.provided, axiom: { ...model.provided.axiom } } } : model;
      if (kind === 'axiom') P.axioms.add(P.local(page).axioms, seen);
      return H.el('section', { class: 'meta-local' },
        H.el('h2', 'Local to ', H.el('a', { href: P.router.url(page), 'data-page': page }, page)),
        own.map(n => {
          const id = P.records.read(n[kind].filter(e => e && typeof e === 'object' && 'id' in e)).id;
          return [
            global.includes(String(id)) && H.el('p', { class: 'promising-hint' }, `${kind} ${id} on this page is its own, not the one in ${kind}s.yaml.`),
            P.render.scope(P.local(page).components, () => B[kind](vars, seen, n[kind])),
          ];
        }));
    }).filter(Boolean);
    return sections.length ? sections : hint(`No page has ${kind}s of its own.`);
  };


  // ── source (meta/data) ──────────────────────────────────────────────────────

  // The pages whose in:, store: or call: names a source, by its id or its file
  function usedBy (source)
  {
    const names = [source.id, source.file].filter(Boolean).map(String);
    const pages = new Set();
    const walk = (node, page) => {
      if (Array.isArray(node)) return node.forEach(n => walk(n, page));
      if (!node || typeof node !== 'object') return;
      for (const [k, v] of Object.entries(node)) {
        if (['in', 'store', 'call'].includes(k) && names.includes(String(v))) pages.add(page);
        else walk(v, page);
      }
    };
    for (const path of Object.keys(P.files)) {
      const page = path.match(/^pages\/(.+)\.yaml$/)?.[1];
      if (page) walk(P.files[path], page);
    }
    return [...pages].sort();
  }

  B.source = (vars, model, raw) => {
    const s = record(raw);
    // A file named with {…} is one file per value, e.g. geo/valdistrikt/{Kommunkod}.json
    const json = P.json_of(s.id);
    const many = String(s.file ?? '').includes('{');
    if (json && !many && !P.json.loaded[json]) P.waitFor(P.json(json));
    const loaded = json && !many ? P.json.loaded[json] : null;
    const rows = loaded ? (Array.isArray(loaded) ? loaded.length : loaded.features?.length)
      : s.shared ? model.provided.shared?.[s.id]?.length : null;
    const b = model.provided.backend;
    const service = s.service ? P.services[s.id] : null;
    const calls = s.service ? P.calls.filter(c => c.name === s.id) : [];
    const pages = usedBy(s);
    const holds = s.requires === undefined || [].concat(s.requires).every(c => P.render.test(String(c), model));
    return card('source', s.id, s.title ?? s.id,
      s.about && H.el('p', s.about),
      H.el('dl', { class: 'meta-fields' },
        s.file && row('file', H.el('code', P.data_file(s.file)),
          many ? ' – one file per value' : rows !== null && rows !== undefined ? ` – ${rows} ${s.shared ? 'entries' : s.area ? 'areas' : 'rows'}` : '',
          !s.shared && P.files[P.data_file(s.file)] === null && H.el('span', { class: 'promising-missing' }, ' not found')),
        s.area && row('area', 'GeoJSON, for a map'),
        s.key && row('key', H.el('code', String(s.key))),
        s.point && row('point', H.el('code', String(s.point))),
        s.shared && row('shared', 'everyone adds entries (', H.el('code', `- store: ${s.id}`), '), and everyone sees them: ',
          H.el('code', `provided.shared.${s.id}`)),
        s.file && row('saved', !P.backend?.configured() || !b?.available ? 'no backend: changes stay in the browser'
          : b.name ? `by the backend, as ${b.name}` : 'by the backend, with a key (?key=…)'),
        s.requires !== undefined && row('requires', H.el('code', [].concat(s.requires).join(', ')), holds ? ' – holds now' : ' – does not hold now'),
        s.service && row('service', service
          ? ['a function in site.js, called with ', H.el('code', `- call: ${s.id}`), ', answers after ', service.delay ?? '300–800', ' ms']
          : H.el('span', { class: 'promising-missing' }, `site.js has no Promising.service('${s.id}', …)`)),
        row('used by', pages.length ? pages.map((p, i) => [i ? ', ' : '', pageLink(p)]) : H.el('em', 'no page'))),
      service?.about && service.about !== s.about && H.el('p', service.about),
      s.service && [H.el('h3', 'Latest calls'), calls.length ? H.el('ol', { class: 'meta-calls' }, calls.map(answer)) : hint('Not called yet.')],
      fields(s, ['id', 'title', 'about', 'file', 'key', 'point', 'area', 'shared', 'service', 'requires']));
  };

  // meta/data: the sources, then what is used without being in data.yaml
  P.page_draw['meta/data'] = (nodes, model) => {
    // Every page of every structure, so used by is complete
    const unread = [...new Set(Object.values(P.structures).flatMap(P.pages_in))].filter(href => !P.system_pages[href]).map(P.file).filter(path => !(path in P.files));
    if (unread.length) P.waitFor(Promise.all(unread.map(P.load)));
    const declared = new Set(Object.keys(P.sources));
    const files = new Set(Object.values(P.sources).map(s => String(s.file)));
    const services = Object.keys(P.services || {}).filter(name => !declared.has(name));
    const used = new Set();
    const walk = node => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      for (const [k, v] of Object.entries(node)) {
        if (k === 'in' && /\.(geo)?json$/.test(String(v)) && !files.has(String(v))) used.add(String(v));
        else walk(v);
      }
    };
    for (const path of Object.keys(P.files)) if (path.startsWith('pages/')) walk(P.files[path]);
    const missing = [...services.map(n => ['service', n]), ...[...used].map(f => ['file', f])];
    return [
      nodes.length ? P.render.nodes(nodes, model) : hint('No sources yet. Describe them in meta/data.yaml with - source:.'),
      missing.length && H.el('section', { class: 'meta-card' }, H.el('h2', 'Not in data.yaml'),
        H.el('ul', missing.map(([kind, name]) => H.el('li', kind, ' ', H.el('code', name))))),
    ];
  };

  // One call: what was sent and what came back
  function answer (c)
  {
    return H.el('li',
      H.el('time', { datetime: c.time }, c.time.slice(11, 19)), ' ',
      H.el('dl', { class: 'meta-fields' },
        row('sent', fields(c.data) ?? H.el('code', '{}')),
        row('answer', c.loading ? H.el('em', 'waiting…')
          : c.error ? H.el('span', { class: 'promising-missing' }, c.error)
          : c.result === null ? H.el('code', 'null')
          : typeof c.result === 'object' ? H.el('details', H.el('summary', c.result.id !== undefined ? `id ${c.result.id}` : 'the answer'), fields(c.result))
          : String(c.result))));
  }


  // ── meta/pages: the overview ────────────────────────────────────────────────

  P.system_pages['meta/pages'] = [{ 'meta-menu': [] }, { 'meta-now': [] }, { 'meta-changes': [] }];

  const section = (title, ...content) => H.el('section', { class: 'meta-card' }, H.el('h2', title), content);
  const row = (name, ...content) => [H.el('dt', name), H.el('dd', content)];
  const hint = text => H.el('p', { class: 'promising-hint' }, text);

  // The page that shows a file: pages/x.yaml is x, meta/axioms.yaml is meta/axioms
  function fileLink (path)
  {
    const meta = path.replace(/\.yaml$/, '');
    const page = path.match(/^pages\/(.+)\.yaml$/)?.[1] ?? (P.file(meta) === path ? meta : null);
    return page ? H.el('a', { href: P.router.url(page), 'data-page': page }, path) : H.el('code', path);
  }

  B['meta-now'] = (vars, model) => {
    const person = model.provided.user;
    const axiom = model.provided.axiom || {};
    const truths = Object.keys(axiom).filter(k => !k.endsWith('-news') && axiom[k]);
    return section('Now', H.el('dl', { class: 'meta-fields' },
      row('Person', person ? `${person.namn?.komplett ?? person.name ?? person.id} (${person.id})` : String(model.asked.user ?? '–')),
      row('Time', String(model.provided.time).replace('T', ' ').slice(0, 16)),
      row('Structure', String(model.asked.structure)),
      row('Dimensions', P.dimensions.chosen(model).join(', ') || '–'),
      row('True axioms', truths.length ? truths.map((a, i) => [i ? ', ' : '', H.el('a', { href: P.router.url('meta/axioms') + '#axiom-' + a }, a)]) : '–'),
      model.provided.backend?.name && row('Saving as', model.provided.backend.name)));
  };

  B['meta-changes'] = (vars, model) => {
    const changed = P.changed();
    const b = model.provided.backend;
    const save = !!b?.name;
    const time = t => String(t).replace('T', ' ').slice(0, 16);
    return section('Changes',
      H.el('h3', 'Not saved yet'),
      changed.length
        ? H.el('ul', changed.map(path => H.el('li', fileLink(path), ' ',
          save && button('Save', () => P.backend.save(path)),
          button('Undo', () => P.revert([path])))))
        : hint('Nothing has changed here.'),
      H.el('h3', 'Saved lately'),
      !P.backend?.configured() || !b?.available ? hint('No backend: changes stay in the browser until they are downloaded.')
        : !save ? hint('Open the site with ?key=… to see who saved what.')
        : b.log?.length ? H.el('ul', { class: 'meta-log' }, b.log.map(e => H.el('li',
          H.el('time', { datetime: e.time }, time(e.time)), ' ', H.el('strong', e.name), ' ', fileLink(e.file))))
        : hint('Nothing saved yet.'));
  };

  // The meta pages: the meta structure below meta/pages, or all of it, or just the files
  B['meta-menu'] = (vars, model) => {
    const META_PAGES = ['structures', 'axioms', 'persons', 'components', 'dimensions', 'model', 'links', 'data'];
    const menu = !P.structures.meta ? null
      : P.path('meta/pages', P.structure('meta')) ? P.builtins.menu({ structure: 'meta', root: 'meta/pages' }, model)
      : P.builtins.menu({ structure: 'meta' }, model);
    return section('Meta pages', menu ?? H.el('ul', META_PAGES.map(n => H.el('li', pageLink('meta/' + n)))));
  };

  B['meta-links'] = () => {
    const all = links();
    return section('Saved states',
      all.length
        ? H.el('ul', all.map(l => { const { id, title, ...state } = l; return H.el('li', go(state, title ?? id)); }))
        : hint('None yet. Save where you are from the panel.'),
      H.el('p', H.el('a', { href: P.router.url('meta/links'), 'data-page': 'meta/links' }, 'All saved states')));
  };

  B.pages = () => {
    const seen = new Set();
    return Object.entries(P.structures).map(([name, items]) => H.el('section', { class: 'meta-card' },
      H.el('h2', name === 'default' ? 'Pages' : 'Pages: ' + name),
      H.el('ul', P.pages_in(items).filter(href => !seen.has(href) && seen.add(href)).map(href =>
        H.el('li', pageLink(href), ' ', P.title(href) ?? '', ' ',
          H.el('code', { class: 'meta-id' }, P.file(href)),
          P.files[P.file(href)] === null && H.el('span', { class: 'promising-missing' }, ' no file'))))));
  };

})();
