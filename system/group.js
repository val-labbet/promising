/*

The group builtin: the items of a json list (or a list in the model) grouped
by some fields, counted and sorted, for a table that opens row by row.

  - group:
    - in: röstningslokaler         a source in data.yaml, a json list in data/, or a list in the model
    - by: LÄN, KOMMUN              the fields, outermost first
    - name: LOKAL                  what an item is called (and sorted by)
    - label: LOKAL                 something more to show about an item, e.g. a link text
    - key: LOKALID                 what tells items apart (default: name); several
                                   fields, e.g. LÄNSKOD, KOMMUNKOD, LOKAL, give 14/80/Nordstan
    - open: asked.öppen            where in the model the open rows are kept (default ui.group.<as>)
    - as: tabell                   what the tree is called below (default: group)
    - table: …                     how it looks, drawn with {tabell.…}

The tree, and every row in it:

  tabell.count      how many items there are
  tabell.groups     the rows one level in, sorted by name
    .name           the field's value, e.g. Blekinge län (an item: its name)
    .count          the items in the row
    .items          the items themselves
    .groups         the rows one level in; in the last group, the items
    .open           true when the row is open (an item: when open.item is its id)
    .toggle         the model path that holds the open row of this level
    .data           an item: the item itself
    .label          an item: its label field, or null
    .level          1, 2 … (items: one more than the last field)

A click opens a row, and closes it again: one open row per level.

  - tr:
    - toggle: '{l.toggle}'
    - value: '{l.name}'

The find builtin: one item, e.g. the one a link points to.

  - find:
    - in: röstningslokaler         a source in data.yaml, a json list in data/, or a list in the model
    - key: LOKALID                 the field (or fields, as for group) to look in
    - value: '{asked.lokal}'       what it should be; nothing → no item
    - as: röstningslokal           what it is called below
    - own: site.röstningslokal     an item of its own, e.g. sent from a form (default site.<as>)
    - h1: …                        drawn with {röstningslokal.…}, null if none

If the model already has an item at own with the same key, e.g. sent from a
form there, that one is shown instead.

The json is loaded once. A page that is gone to waits for it before it is
shown; otherwise nothing is drawn until it has come, then the page is drawn
again.

  Promising.json(file)          → a promise of the list in data/file
  Promising.json.loaded[file]   the list, once it has come

*/

window.Promising ||= {};
Promising.builtins ||= {};

(() => {

  'use strict';

  const P = Promising;
  const PARAMETERS = ['in', 'by', 'name', 'label', 'key', 'open', 'as'];
  const promises = {};

  P.json = file => {
    // What is there already (also a list made here, not fetched: the map's groups of a field)
    if (!promises[file] && P.json.loaded[file]) promises[file] = Promise.resolve(P.json.loaded[file]);
    promises[file] ||= H.request(P.site + P.data_file(file), { as: 'json' })
      .then(async list => { await P.lag?.('fresh'); return list; })
      .catch(error => {
        console.warn('[promising] could not load', file, error.message);
        return [];
      })
      .then(list => (P.json.loaded[file] = list));
    return promises[file];
  };
  P.json.loaded = {};

  const fields = by => (Array.isArray(by) ? by : String(by ?? '').split(','))
    .map(f => String(f).trim()).filter(Boolean);

  // An item's id: the value of the key field, or of several joined with /
  const idOf = (item, key) => {
    const values = fields(key).map(f => H.get(item, f));
    return values.every(v => v === undefined || v === null) ? null : values.map(v => v ?? '').join('/');
  };

  const sorted = rows => rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'sv'));

  // The rows of one level: the items grouped by the first field, or the items themselves
  function rows (items, by, level, spec)
  {
    if (!by.length) {
      const toggle = `${spec.open}.item`;
      const open = H.get(P.model, toggle);
      return sorted(items.map(item => {
        const id = idOf(item, spec.key || spec.name);
        return {
          name: spec.name ? H.get(item, spec.name) ?? '' : id, id, count: 1, items: [item], groups: [],
          data: item, label: spec.label ? H.get(item, spec.label) ?? null : null, level, toggle, open: id !== null && open !== undefined && open !== null && String(open) === String(id),
        };
      }));
    }
    const [field, ...rest] = by;
    const toggle = `${spec.open}.${field}`;
    const open = H.get(P.model, toggle);
    const groups = new Map();
    for (const item of items) {
      const name = H.get(item, field) ?? '';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(item);
    }
    return sorted([...groups].map(([name, list]) => ({
      name, id: name, count: list.length, items: list, level, toggle,
      open: open !== undefined && open !== null && String(open) === String(name),
      // Only an open row needs what is inside it
      get groups () { return rows(list, rest, level + 1, spec); },
    })));
  }

  // The list at in, or null while a json file is on its way (the page is drawn again when it comes)
  function list (where, model)
  {
    where = String(where ?? '');
    let items;
    const file = P.json_of(where);
    if (file) {
      items = P.json.loaded[file];
      if (!items) {
        P.waitFor(P.json(file));
        return null;
      }
    } else {
      items = H.get(model, where);
    }
    return Array.isArray(items) ? items : items && typeof items === 'object' ? Object.values(items) : [];
  }

  const look = (raw, parameters) => (Array.isArray(raw) ? raw : []).filter(n => !parameters.includes(P.render.entry(n)[0]));
  const empty = v => v === undefined || v === null || v === '';

  P.builtins.group = (vars, model, raw) => {
    const as = String(vars.as || 'group');
    const spec = { name: vars.name, label: vars.label, key: vars.key, open: String(vars.open || 'ui.group.' + as) };
    const items = list(vars.in, model);
    if (!items) return null;

    const tree = { name: null, count: items.length, items, level: 0, groups: rows(items, fields(vars.by), 1, spec) };
    return P.render.nodes(look(raw, PARAMETERS), { ...model, [as]: tree });
  };

  P.builtins.find = (vars, model, raw) => {
    const as = String(vars.as || 'item');
    // Without key:, the key of the source in data.yaml
    const key = vars.key ?? P.source(vars.in)?.key;
    const value = empty(vars.value) ? '' : String(vars.value);
    const own = H.get(model, String(vars.own || 'site.' + as));
    let item = own && typeof own === 'object' && (idOf(own, key) ?? '') === value ? own : null;
    if (!item && value) {
      const items = list(vars.in, model);
      if (!items) return null;
      item = items.find(i => idOf(i, key) === value) ?? null;
    }
    return P.render.nodes(look(raw, ['in', 'key', 'value', 'as', 'own']), { ...model, [as]: item });
  };

})();
