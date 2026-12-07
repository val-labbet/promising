/*

Dev dimensions: the tools for building a site, each one a dimension, and the
panel they are switched on in. They replace promisi's experiment layer.

  dev-text        click a text on the page to edit it; Enter adds a paragraph after
  dev-code        the yaml of the page, applied as you type, and the files changed
  dev-variables   marks what if and {path} the page is drawn from (css in promising.css)
  dev-menu        checkboxes in menus to hide pages, and export of what is left
  dev-slow        a slow connection: what is not cached, page changes and services wait longer

The panel has sections that open one by one: content (the tools above), test
person, dimensions, axioms, structure, simulate (point in time, slow connection)
and the model. A closed section shows what is chosen in it after its title.

The panel is opened with ui.panel_open, e.g. from a button in the layout:

  - button:
    - text: ⚙
    - toggle: ui.panel_open

Changes stay in the browser. Download them, or (later) save them through the backend.

*/

window.Promising ||= {};

(() => {

  'use strict';

  const P = Promising;
  const on = id => !!P.model.provided?.dimension?.[id];
  const META = ['model', 'structures', 'components', 'persons', 'axioms', 'dimensions', 'links'].map(n => n + '.yaml');

  let panel = null;
  let inside = null;
  let code = null;

  P.drawn(m => {
    const root = document.querySelector(P.root);
    if (!panel) {
      inside = H.el('div', { class: 'promising-panel-inside' });
      panel = H.el('aside', { class: 'promising-panel', 'aria-label': 'Promising' }, resizer(), inside);
      code = editor();
      root.after(panel);
      addEventListener('resize', () => fit());
    }
    panel.hidden = !m.ui.panel_open;
    code.update(m);
    // Not drawn again while the yaml is being typed, so it keeps focus; it catches up on blur
    if (m.ui.panel_open && !code.typing()) code.keep(() => H.mount(inside, panelContent(m)));
    fit();
  });


  // ── The panel's width ───────────────────────────────────────────────────────

  // As wide as the free space to one side of the site, at least 380px, unless dragged
  // to a width of its own (kept in this browser). A double click on the edge forgets it.
  // Where there is room the screen is shared: the site moves over (html.promising-split),
  // otherwise the panel lies on top.
  const WIDTH = 'promising-panel-width';
  const MIN = 280;
  const ROOM = 480;

  function chosen ()
  {
    try { return Number(localStorage.getItem(WIDTH)) || null; } catch { return null; }
  }

  function choose (width)
  {
    try { width ? localStorage.setItem(WIDTH, String(Math.round(width))) : localStorage.removeItem(WIDTH); } catch {}
  }

  function fit (width = chosen())
  {
    const html = document.documentElement;
    const site = document.querySelector(P.root)?.getBoundingClientRect().width ?? innerWidth;
    const wanted = width ?? Math.max(380, (innerWidth - site) / 2);
    const px = Math.round(Math.max(Math.min(MIN, innerWidth), Math.min(wanted, innerWidth)));
    panel.style.setProperty('width', px + 'px');
    html.style.setProperty('--promising-panel-width', px + 'px');
    html.classList.toggle('promising-split', !panel.hidden && innerWidth - px >= ROOM);
  }

  function resizer ()
  {
    const edge = H.el('div', {
      class: 'promising-panel-edge',
      role: 'separator',
      'aria-orientation': 'vertical',
      'aria-label': 'Panel width',
      title: 'Drag to change the width, double click for the default',
      ondblclick: () => { choose(null); fit(); },
    });
    edge.addEventListener('pointerdown', event => {
      event.preventDefault();
      edge.setPointerCapture(event.pointerId);
      const move = e => fit(Math.max(MIN, innerWidth - e.clientX));
      const stop = e => {
        edge.removeEventListener('pointermove', move);
        edge.removeEventListener('pointerup', stop);
        choose(Math.max(MIN, innerWidth - e.clientX));
        panel.classList.remove('resizing');
      };
      panel.classList.add('resizing');
      edge.addEventListener('pointermove', move);
      edge.addEventListener('pointerup', stop);
    });
    return edge;
  }


  // ── The panel ───────────────────────────────────────────────────────────────

  // The panel's sections, each opened by itself. A closed section still shows what is
  // chosen in it after its title. The titles can be changed in model.yaml, under config:
  //   - panel: [ - content: Hantera innehåll, - person: Testperson, … ]
  const TITLES = {
    content: 'Content', person: 'Test person', dimension: 'Dimensions', axiom: 'Axioms',
    structure: 'Structure', simulate: 'Simulate', time: 'Point in time', slow: 'Slow', model: 'The model',
  };
  const title = (m, key) => m.config.panel?.[key] ?? TITLES[key];

  // Dev dimensions that belong to a section of their own; the rest are content tools
  const PLACED = { 'dev-menu': 'structure', 'dev-slow': 'simulate' };

  function panelContent (m)
  {
    const all = P.dimensions.states(m);
    const dev = all.filter(d => d.group === 'dev');
    const person = m.provided.user;
    const chosen = all.filter(d => d.group !== 'dev' && d.on);
    const axiom = m.provided.axiom || {};
    const truths = Object.keys(axiom).filter(k => !k.endsWith('-news') && axiom[k]);
    const moved = P.time_moved?.();
    return [
      H.el('div', { class: 'promising-panel-head' },
        H.el('strong', 'Promising'),
        H.el('button', { type: 'button', 'aria-label': 'Close', onclick: () => P.set('ui.panel_open', false) }, '✕')),
      section('content', title(m, 'content'), dev.filter(d => d.on && !PLACED[d.id]).map(d => d.title || d.id).join(', '),
        () => switches(dev.filter(d => !PLACED[d.id]), m)),
      section('person', title(m, 'person'), person ? `${name(person) || person.id} (${person.id})` : String(m.asked.user ?? ''),
        () => [persons(m), seeAll('meta/persons')]),
      section('dimension', title(m, 'dimension'), chosen.map(d => d.id).join(', '),
        () => [switches(all.filter(d => d.group !== 'dev'), m), seeAll('meta/dimensions')]),
      section('axiom', title(m, 'axiom'), truths.join(', '),
        () => [axioms(m), seeAll('meta/axioms')]),
      section('structure', title(m, 'structure'), String(m.asked.structure ?? ''),
        () => [structures(m), switches(dev.filter(d => PLACED[d.id] === 'structure'), m), seeAll('meta/structures')]),
      section('simulate', title(m, 'simulate'),
        [moved && String(m.provided.time).replace('T', ' ').slice(0, 16), on('dev-slow') && title(m, 'slow')].filter(Boolean).join(', '),
        () => [H.el('h3', title(m, 'time')), timeline(m), switches(dev.filter(d => PLACED[d.id] === 'simulate'), m)]),
      section('model', title(m, 'model'), '', () => H.el('div', { class: 'promising-tree' }, tree(m, ''))),
      H.el('p', { class: 'promising-meta' },
        H.el('a', { href: P.router.url('meta/pages'), 'data-page': 'meta/pages', class: m.asked.page === 'meta/pages' && 'active' },
          P.title('meta/pages') ?? 'Meta level', ' →')),
      keeper,
    ];
  }

  // Which sections are open, kept in this browser
  const OPEN = 'promising-panel-open';
  const opened = (() => {
    try { return new Set(JSON.parse(localStorage.getItem(OPEN)) || []); } catch { return new Set(); }
  })();
  const remember = () => { try { localStorage.setItem(OPEN, JSON.stringify([...opened])); } catch {} };

  // A section, with what is chosen in it after the title; its content is made when it is open
  function section (id, heading, now, content)
  {
    const details = H.el('details', {
      class: ['promising-section', 'promising-section-' + id],
      ontoggle: () => {
        if (details.open === opened.has(id)) return;
        details.open ? opened.add(id) : opened.delete(id);
        remember();
        if (details.open && details.childNodes.length === 1) details.append(H.el('div', { class: 'promising-section-inside' }, content()));
      },
    }, H.el('summary',
      H.el('span', { class: 'promising-section-title' }, heading),
      now && H.el('span', { class: 'promising-now', title: now }, now)));
    if (opened.has(id)) {
      details.open = true;
      details.append(H.el('div', { class: 'promising-section-inside' }, content()));
    }
    return details;
  }

  // Meta page that shows them all
  const seeAll = page => P.page(page) !== undefined || P.title(page)
    ? H.el('p', { class: 'promising-see-all' }, H.el('a', { href: P.router.url(page), 'data-page': page }, P.title(page) ?? page, ' →'))
    : null;

  // Save where the site is now as a link (links.yaml, shown on meta/pages and meta/links).
  // Made once, so a name being typed survives the panel being drawn again.
  const keeper = (() => {
    const name = H.el('input', { type: 'text', placeholder: 'Name', 'aria-label': 'Name of the saved state' });
    return H.el('form', {
      class: 'promising-keep',
      onsubmit: async event => {
        event.preventDefault();
        await P.keep(name.value.trim());
        name.value = '';
      },
    }, name, H.el('button', { type: 'submit' }, 'Save this state'));
  })();

  // What a dev dimension shows, right under its switch
  const under = {
    'dev-code': () => [code.section, files()],
    'dev-menu': m => menuExport(m),
    'dev-slow': m => slowness(m),
  };

  // A checkbox per dimension
  function switches (list, m)
  {
    if (!list.length) return null;
    return H.el('div', { class: 'promising-dimensions' }, list.map(d => {
      const dev = d.group === 'dev';
      return [H.el('label', {
        class: [!d.allowed && 'disabled', !dev && !asked(d.id) && 'unasked'],
        title: !dev && !asked(d.id) ? 'Not asked about on this page: switching it changes nothing here' : null,
      },
        H.el('input', {
          type: 'checkbox',
          checked: d.on,
          disabled: !d.allowed,
          onchange: event => {
            P.set(`asked.dimension.${d.id}`, event.target.checked);
            // Menu visibility is set in the main menu, so open it, and close it again after
            if (d.id === 'dev-menu') P.set('ui.menu_open', event.target.checked);
          },
        }),
        ' ', d.title || d.id),
        d.on && under[d.id] && H.el('div', { class: 'promising-under' }, under[d.id](m))];
    }));
  }

  // Every axiom, true or false right now; not chosen, only shown
  function axioms (m)
  {
    const axiom = m.provided.axiom || {};
    const ids = Object.keys(axiom).filter(k => !k.endsWith('-news'));
    if (!ids.length) return H.el('p', { class: 'promising-hint' }, 'No axioms.');
    return H.el('ul', { class: 'promising-axioms' }, ids.map(id => H.el('li', { class: axiom[id] ? 'true' : 'false' },
      H.el('span', { class: 'promising-axiom-value' }, axiom[id] ? 'true' : 'false'), ' ',
      H.el('a', { href: P.router.url('meta/axioms') + '#axiom-' + id, 'data-page': 'meta/axioms' }, id),
      axiom[id + '-news'] && H.el('span', { class: 'promising-hint' }, ' news'))));
  }

  // The structures, one chosen
  function structures (m)
  {
    const active = m.asked.structure || 'default';
    return H.el('div', { class: 'promising-dimensions' }, Object.keys(P.structures).map(id => H.el('label',
      H.el('input', { type: 'radio', name: 'promising-structure', checked: id === active, onchange: () => P.set('asked.structure', id) }),
      ' ', id)));
  }


  // Whether the page asks about a dimension: a condition read dimension.<id> in the last draw
  // (provided.dimension in (V, P) reads provided.dimension.V and .P), the css has a rule with .dim-<id>,
  // or the dimension has a css file of its own
  const asked = id => !!P.read?.has('provided.dimension.' + id) || styled().has(id)
    || !!P.dimensions.list().find(d => d.id === id)?.css;

  let styledIds = null;
  function styled ()
  {
    if (styledIds) return styledIds;
    styledIds = new Set();
    const walk = rules => {
      for (const rule of rules) {
        for (const match of (rule.selectorText || '').matchAll(/\.dim-([\w-]+)/g)) styledIds.add(match[1]);
        if (rule.cssRules) walk(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets || []) {
      try { walk(sheet.cssRules); } catch {}
    }
    return styledIds;
  }


  // ── Test persons ───────────────────────────────────────────────────────────

  // Each button is a person, in the order of persons.yaml. A person's path is the if branches
  // taken while drawing this page: the same frame colour means the same path, no colour the
  // same path as yours, dotted the same path as yours with other text (e.g. their own name).
  // The hover text tells how a path differs: + true for them only, − true for you only.
  function persons (m)
  {
    const mine = look(m);
    const looks = P.persons.map(p => String(p.id) === String(m.asked.user) ? mine : look(P.derived({ user: p.id })));
    const paths = [...new Set(looks.map(l => l.path).filter(path => path !== mine.path))];
    return [
      H.el('div', { class: 'promising-persons' }, P.persons.map((p, i) => {
        const theirs = looks[i];
        const other = paths.indexOf(theirs.path);
        const plus = [...theirs.taken].filter(c => !mine.taken.has(c)).map(c => '+ ' + c);
        const minus = [...mine.taken].filter(c => !theirs.taken.has(c)).map(c => '− ' + c);
        return H.el('button', {
          type: 'button',
          class: ['promising-person', theirs === mine && 'active',
            other >= 0 ? 'promising-path-' + (other % 8 + 1) : theirs.text !== mine.text && 'promising-path-text'],
          title: [[name(p), p.syfte].filter(Boolean).join(' – '), ...plus, ...minus].join('\n'),
          onclick: () => P.set('asked.user', p.id),
        }, String(p.id));
      })),
      H.el('p', { class: 'promising-legend' },
        H.el('span', { class: 'promising-path-1' }, 'colour'), ' other path, ',
        H.el('span', { class: 'promising-path-text' }, 'dotted'), ' same path, other text'),
    ];
  }

  const name = p => p.namn ? [p.namn.fnamn, p.namn.enamn].filter(Boolean).join(' ') : p.name ?? '';

  // The page as this model would draw it: the if branches taken, and the text
  function look (m)
  {
    const { result, taken } = P.render.watch(() => P.draw_page(P.visible(m.asked.page, m), m));
    return { path: [...taken].sort().join('\n'), taken, text: H.el('div', result).textContent };
  }


  // ── Point in time ───────────────────────────────────────────────────────────

  const pad = n => String(n).padStart(2, '0');
  const local = ms => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  function timeline (m)
  {
    const now = new Date(m.provided.time).getTime();
    const year = 365 * 86400000;
    const { time_min, time_max } = m.config;
    const min = time_min ? new Date(time_min).getTime() : now - 5 * year;
    const max = time_max ? new Date(time_max).getTime() : now + 5 * year;

    const exact = H.el('input', {
      type: 'datetime-local', class: 'promising-time-input', min: local(min), max: local(max), value: local(now),
      onchange: () => exact.value && P.set('asked.time', exact.value + ':00'),
    });
    const slider = H.el('input', {
      type: 'range', class: 'promising-time-slider', min, max, value: now, 'aria-label': 'Point in time',
      // Move without drawing, draw when let go
      oninput: () => {
        const t = local(Number(slider.value));
        exact.value = t;
        P.set('asked.time', t + ':00', { render: false });
      },
      onchange: () => P.set('asked.time', local(Number(slider.value)) + ':00'),
    });

    const years = [];
    for (let y = new Date(min).getFullYear() + 1; y <= new Date(max).getFullYear(); y++) {
      const at = new Date(`${y}-01-01T00:00`).getTime();
      years.push(H.el('span', { style: { left: (at - min) / (max - min) * 100 + '%' } }, String(y)));
    }

    return [
      slider,
      H.el('div', { class: 'promising-time-years' }, years),
      H.el('div', { class: 'promising-time-exact' }, exact,
        H.el('button', { type: 'button', onclick: () => P.set('asked.time', null) }, 'Now')),
    ];
  }


  // ── dev-slow ────────────────────────────────────────────────────────────────

  // How much longer three kinds of waiting take, in ms: a slider each, drawn again when let go
  const SLOWNESS = [
    ['fresh', 'Not cached', 'a file the first time, the first page'],
    ['cached', 'Cached', 'a page change where everything is already here'],
    ['services', 'Services', 'a call to a service'],
  ];

  function slowness (m)
  {
    return SLOWNESS.map(([kind, title, about]) => {
      const shown = H.el('output', `${P.slow(kind)} ms`);
      const slider = H.el('input', {
        type: 'range', min: 0, max: 5000, step: 250, value: P.slow(kind), 'aria-label': title,
        oninput: () => { shown.textContent = `${slider.value} ms`; },
        onchange: () => P.set(`ui.slow.${kind}`, Number(slider.value)),
      });
      return H.el('label', { class: 'promising-slow', title: about },
        H.el('span', { class: 'promising-slow-title' }, title), slider, shown);
    });
  }


  // ── dev-menu ────────────────────────────────────────────────────────────────

  // The active structure without the hidden pages, as a structures.yaml record
  function menuExport (m)
  {
    const keep = items => items.filter(s => !m.ui.menu_hidden?.[s.href]).map(s => {
      const { structure, ...rest } = s;
      const below = keep(structure || []);
      return below.length ? { ...rest, structure: below } : rest;
    });
    const d = new Date();
    const id = `${m.asked.structure}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    const hidden = Object.values(m.ui.menu_hidden || {}).filter(Boolean).length;

    return [
      H.el('p', `Untick pages in the menu to hide them. ${hidden} hidden.`),
      H.el('button', {
        type: 'button',
        onclick: () => {
          const record = { structure: P.records.write({ id, structure: keep(P.structure()) }, ['structure']) };
          H.download(id + '.yaml', P.yaml.dump([record]), 'text/yaml;charset=utf-8');
        },
      }, 'Download the structure'),
      hidden > 0 && H.el('button', { type: 'button', onclick: () => P.set('ui.menu_hidden', {}) }, 'Show all'),
    ];
  }


  // ── Files changed ───────────────────────────────────────────────────────────

  const download = path => H.download(path.split('/').pop(), P.yaml.dump(P.files[path]), 'text/yaml;charset=utf-8');

  const revert = paths => P.revert(paths);

  // Whether the backend is there, who we are to it, and what happened last
  function backendState ()
  {
    const b = P.model.provided.backend;
    if (!b || !P.backend?.configured()) return H.el('p', { class: 'promising-hint' }, 'No backend: changes stay in this browser until you download them.');
    return H.el('div', { class: 'promising-backend' },
      H.el('p', !b.available ? 'The backend does not answer.'
        : b.name ? ['Saving as ', H.el('strong', b.name), '.']
        : 'Read only: open the site with ?key=… to save.'),
      b.conflicts.length > 0 && H.el('p', { class: 'promising-missing' }, 'Changed here and by someone else: ' + b.conflicts.join(', ')),
      b.message && H.el('p', { class: 'promising-status' }, b.message));
  }

  const canSave = () => !!P.model.provided.backend?.name;

  function files ()
  {
    const changed = P.changed();
    const status = H.el('p', { class: 'promising-status' });

    const upload = H.el('input', {
      type: 'file', accept: '.yaml,.yml', hidden: true,
      onchange: async () => {
        const file = upload.files[0];
        if (!file) return;
        const path = META.includes(file.name) ? file.name : `page/${file.name.replace(/\.ya?ml$/, '')}.yaml`;
        const text = await file.text();
        try {
          const data = P.yaml.load(text);
          P.replace(path, data);
          status.textContent = `${path} uploaded.` + (P.yaml.validate(text) ? ' It was not canonical yaml; downloads will be.' : '');
        } catch (error) {
          status.textContent = `${file.name}: ${error.message}`;
        }
      },
    });

    return [
      backendState(),
      changed.length
        ? H.el('ul', { class: 'promising-files' }, changed.map(path => H.el('li',
          H.el('code', path), ' ',
          canSave() && [H.el('button', { type: 'button', onclick: () => P.backend.save(path) }, 'Save'), ' '],
          H.el('button', { type: 'button', onclick: () => download(path) }, 'Download'), ' ',
          H.el('button', { type: 'button', onclick: () => revert([path]) }, 'Undo'))))
        : H.el('p', 'Nothing has changed.'),
      H.el('button', { type: 'button', onclick: () => download(P.file(P.model.asked.page)) }, 'Download this page'),
      H.el('button', { type: 'button', onclick: () => upload.click() }, 'Upload a file'),
      changed.length > 1 && canSave() && H.el('button', { type: 'button', onclick: async () => { for (const p of changed) await P.backend.save(p); } }, 'Save all'),
      changed.length > 1 && H.el('button', { type: 'button', onclick: () => revert(changed) }, 'Undo all'),
      upload,
      status,
    ];
  }


  // ── The model ───────────────────────────────────────────────────────────────

  const open = new Set();

  // Text typed into a field: null, true, false and numbers are read as such
  const parse = text => text === 'null' ? null : text === 'true' ? true : text === 'false' ? false
    : text.trim() !== '' && !isNaN(text) ? Number(text) : text;

  // Every entry is a details: closed it shows key = value (or the size of an object or
  // list), open it shows the field to change it, or the entries inside
  function tree (obj, prefix)
  {
    const rows = Object.entries(obj).map(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      const nested = value !== null && typeof value === 'object';
      const size = nested && Object.keys(value).length;
      return fold(path,
        [H.el('span', { class: 'promising-key' }, key), nested
          ? [' ', H.el('span', { class: 'promising-hint' }, Array.isArray(value) ? `[${size}]` : `{${size}}`)]
          : [' = ', H.el('span', { class: 'promising-value' }, shown(value))]],
        () => nested ? tree(value, path) : H.el('div', { class: 'promising-row' }, field(path, value)));
    });
    return H.el('div', { class: 'promising-tree-level' }, rows,
      fold(`${prefix}.+`, H.el('span', { class: 'promising-hint' }, '+ add'), () => adder(obj, prefix)));
  }

  // A details that remembers being open, and only builds its content when it is
  function fold (path, summary, content)
  {
    const details = H.el('details', {
      ontoggle: () => {
        details.open ? open.add(path) : open.delete(path);
        if (details.open && details.childNodes.length === 1) details.append(content());
      },
    }, H.el('summary', summary));
    if (open.has(path)) {
      details.open = true;
      details.append(content());
    }
    return details;
  }

  const shown = value => value === null ? 'null' : typeof value === 'string' ? `'${value}'` : String(value);

  function field (path, value)
  {
    if (typeof value === 'boolean') {
      return H.el('label', H.el('input', { type: 'checkbox', checked: value, onchange: e => P.set(path, e.target.checked) }), ' ', String(value));
    }
    if (typeof value === 'number') {
      return H.el('input', { type: 'number', value, onchange: e => e.target.value !== '' && P.set(path, Number(e.target.value)) });
    }
    return H.el('input', {
      type: 'text', value: value ?? '', placeholder: value === null ? 'null' : '',
      onchange: e => P.set(path, value === null ? parse(e.target.value) : e.target.value),
    });
  }

  function adder (obj, prefix)
  {
    const key = H.el('input', { type: 'text', placeholder: Array.isArray(obj) ? String(obj.length) : 'name', disabled: Array.isArray(obj) });
    const value = H.el('input', { type: 'text', placeholder: 'value' });
    return H.el('div', { class: 'promising-row promising-add' }, key, value,
      H.el('button', {
        type: 'button',
        onclick: () => {
          const name = Array.isArray(obj) ? String(obj.length) : key.value.trim();
          if (!name || name in obj) return key.focus();
          P.set(prefix ? `${prefix}.${name}` : name, parse(value.value));
        },
      }, '+'));
  }


  // ── dev-code ────────────────────────────────────────────────────────────────

  // The editor is not drawn again with the page, so typing in it is never interrupted
  function editor ()
  {
    let shown = null;
    let broken = false;
    // The line with a problem, from 0, and whether it could not be read at all (error) or is
    // only not canonical (warning)
    let wrong = null;

    const area = H.el('textarea', {
      class: 'promising-code-text', spellcheck: 'false', wrap: 'soft', 'aria-label': 'Yaml',
      onblur: () => P.draw(),
      onkeydown: newline,
      oninput: () => paint(),
      onscroll: () => { view.scrollTop = area.scrollTop; },
    });
    // The text again, coloured, behind the textarea, whose own text is transparent
    const view = H.el('pre', { class: 'promising-code-view', 'aria-hidden': 'true' });
    const message = H.el('p', { class: 'promising-code-message' });
    const name = H.el('code');
    // What saving gave is told here too, not only in the list of files
    const save = H.el('button', {
      type: 'button',
      hidden: true,
      onclick: async () => {
        if (area.value !== (P.files[shown] ? P.yaml.dump(P.files[shown]) : '')) apply();
        if (broken) return;
        await P.backend.save(current());
        message.textContent = P.model.provided.backend?.message || '';
      },
    }, 'Save');
    // Pressing a button would otherwise blur the textarea, and the draw on blur moves the
    // button away between press and release, so the click never comes
    const head = H.el('div', { class: 'promising-code-head', onpointerdown: event => { if (event.target.closest('button')) event.preventDefault(); } }, name,
        save,
        H.el('button', { type: 'button', onclick: () => download(current()) }, 'Download'),
        H.el('button', { type: 'button', onclick: () => revert([current()]).then(show) }, 'Undo'));
    const section = H.el('section', { class: 'promising-code', hidden: true }, head,
      H.el('div', { class: 'promising-code-editor' }, view, area), message);

    const current = () => P.file(P.model.asked.page);

    function show ()
    {
      shown = current();
      broken = false;
      area.value = P.files[shown] === null || P.files[shown] === undefined ? '' : P.yaml.dump(P.files[shown]);
      message.textContent = '';
      wrong = null;
      paint();
    }

    function paint ()
    {
      H.mount(view, highlight(area.value, wrong));
      view.scrollTop = area.scrollTop;
    }

    // Enter starts the next entry: after a line ending in : two spaces further in, otherwise
    // as far in as the line, with "- " written. Shift+Enter is a plain new line.
    function newline (event)
    {
      if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
      const before = area.value.slice(0, area.selectionStart);
      const line = before.slice(before.lastIndexOf('\n') + 1);
      const indent = line.match(/^ */)[0].length + (/:\s*$/.test(line) ? 2 : 0);
      const text = '\n' + ' '.repeat(indent) + '- ';
      event.preventDefault();
      // insertText keeps Cmd+Z working; setRangeText where it is missing
      if (!document.execCommand?.('insertText', false, text)) {
        area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end');
        area.dispatchEvent(new Event('input'));
      }
    }

    // What is typed, applied (a while after typing stops, and before saving)
    function apply ()
    {
      try {
        const data = P.yaml.load(area.value);
        const problem = P.yaml.validate(area.value);
        const line = problem?.match(/at line (\d+)/);
        broken = false;
        wrong = line ? { line: line[1] - 1, kind: 'warning' } : null;
        message.textContent = problem ? problem + ' (applied; downloads are canonical)' : '';
        P.replace(shown, data);
      } catch (error) {
        broken = true;
        wrong = Number.isInteger(error.mark?.line) ? { line: error.mark.line, kind: 'error' } : null;
        message.textContent = error.message.split('\n')[0];
      }
      paint();
    }

    area.addEventListener('input', H.debounce(apply, 400));

    function update (m)
    {
      section.hidden = !on('dev-code');
      if (section.hidden) return;
      save.hidden = !canSave() || !P.changed().includes(current());
      name.textContent = current();
      // Follow changes made elsewhere (another page, dev-text), but never while typing
      const text = P.files[current()] ? P.yaml.dump(P.files[current()]) : '';
      if (shown !== current() || (document.activeElement !== area && !broken && area.value !== text)) show();
    }

    const typing = () => section.contains(document.activeElement);

    // Moving the editor (the panel is drawn again) loses its scroll position: keep it
    function keep (fn)
    {
      const top = area.scrollTop;
      fn();
      area.scrollTop = view.scrollTop = top;
    }

    return { section, update, typing, keep };
  }

  // Yaml as coloured spans, one per line: the dash, the key, and in the value quoted text,
  // {path}, numbers, true, false and null. The line with a problem is marked.
  function highlight (text, wrong)
  {
    const lines = text.split('\n');
    return lines.map((line, i) => {
      const [, indent, dashes, key, rest] = line.match(/^( *)((?:- )*-?)((?:'[^']*'|"[^"]*"|[^\s'"#][^#]*?):(?= |$))?(.*)$/);
      const parts = [indent, dashes && H.el('span', { class: 'y-dash' }, dashes), key && H.el('span', { class: 'y-key' }, key), value(rest)];
      const end = i < lines.length - 1 ? '\n' : ' ';
      return wrong?.line === i ? H.el('span', { class: 'y-' + wrong.kind }, parts, end) : [parts, end];
    });
  }

  function value (text)
  {
    const trimmed = text.trim();
    if (!trimmed) return text;
    if (trimmed.startsWith('#')) return H.el('span', { class: 'y-comment' }, text);
    if (/^(true|false|null|~|-?\d+(\.\d+)?)$/.test(trimmed)) return H.el('span', { class: 'y-literal' }, text);
    // {path} stands out, inside quotes too
    const parts = text.split(/(\{[^{}\s|]+(?:\s*\|\|\s*[^{}|]+?)*\})/).map(p => /^\{[^{}\s|]+/.test(p) && p.endsWith('}') ? H.el('span', { class: 'y-path' }, p) : p);
    return /^\s*['"]/.test(text) ? H.el('span', { class: 'y-string' }, parts) : parts;
  }


  // ── dev-text ────────────────────────────────────────────────────────────────

  const TEXT = 'h1, h2, h3, h4, h5, h6, p, li, dt, dd, a, span, label, td, th, summary, figcaption, blockquote, strong, em, b, i';

  // The texts that can be edited are marked, so css can show them
  P.drawn(() => {
    if (!on('dev-text')) return;
    const root = document.querySelector(P.root);
    for (const el of root?.querySelectorAll(TEXT) || []) if (textSource(el)?.el === el) el.classList.add('promising-editable');
  });

  // Clicks on text in the page edit the text instead, while dev-text is on
  document.addEventListener('click', event => {
    if (!on('dev-text')) return;
    const root = document.querySelector(P.root);
    const el = event.target.closest(TEXT);
    if (!el || !root?.contains(el) || el.isContentEditable || event.target.closest('input, textarea, select')) return;
    const source = textSource(el);
    if (!source) return;
    event.preventDefault();
    event.stopPropagation();
    edit(source.el, source);
  }, true);

  // The yaml entry behind an element's text: its own text, or the caller's variable for '{vars.x}'
  function textSource (el)
  {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const origin = P.render.origin(e);
      if (!origin) continue;
      const [tag, entries] = P.render.entry(origin.node);
      const own = Array.isArray(entries) && entries.find(x => x && typeof x === 'object' && 'text' in x);
      if (!own) return null;
      let list = entries;
      let key = 'text';
      const variable = typeof own?.text === 'string' && own.text.match(/^\{vars\.([\w-]+)\}$/);
      if (variable && origin.caller) { list = origin.caller; key = variable[1]; }
      // A text made only of values from the model, like '{config.site_name}', is not edited here
      else if (typeof own.text === 'string' && own.text.includes('{') && !/[\p{L}\p{N}]/u.test(own.text.replace(/\{[^{}]*\}/g, ''))) return null;
      return { el: e, tag, list, key, origin };
    }
    return null;
  }

  function edit (el, { list, key, origin })
  {
    const entry = list.find(x => x && typeof x === 'object' && key in x);
    const before = entry ? entry[key] : null;
    let cancelled = false;
    let done = false;

    el.textContent = before ?? '';
    el.contentEditable = 'plaintext-only';
    el.focus();

    const save = () => {
      const value = el.textContent;
      if (cancelled || value === (before ?? '')) return;
      if (entry) entry[key] = value;
      else list.push({ [key]: value });
    };

    el.addEventListener('keydown', event => {
      if (event.key === 'Escape') { cancelled = true; el.blur(); }
      // Enter: save, and start a new paragraph after this element
      if (event.key === 'Enter' && !event.shiftKey && Array.isArray(origin.siblings)) {
        event.preventDefault();
        save();
        cancelled = done = true;
        const fresh = { p: [{ text: '' }] };
        origin.siblings.splice(origin.siblings.indexOf(origin.node) + 1, 0, fresh);
        P.draw();
        const added = [...document.querySelector(P.root).querySelectorAll('p')].find(p => P.render.origin(p)?.node === fresh);
        if (added) edit(added, textSource(added));
      }
    });
    el.addEventListener('blur', () => {
      if (done) return;
      save();
      el.removeAttribute('contenteditable');
      P.draw();
    }, { once: true });
  }

})();
