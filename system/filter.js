/*

The filter: what one wants to see, the same on every page (asked.filter, in the address).
A page's parameters can start from it (structures.yaml: - asked: [ - karta.län: filter.län ]),
see docs/filter.md. Each - filter: entry on a page is one value of it, and a field to change it:

  - filter:
    - name: kommun            asked.filter.kommun
    - title: Kommun           the label (the name without it)
    - value: '1080'           what it starts with, on every page, before anyone changes it
    - in: kommuner            the choices: a source in data.yaml (areas: id and name; a list:
                              its key and name), or
    - options: Ja, Nej        the choices as they are (a text field without in: or options:)
    - within: län             only the choices in what the filter län is (by län's key in data.yaml)
    - none: Alla              the choice of none (–)
    - reset: Återställ        the button back to value, when it is something else (↺)

The entries are read from every page loaded, so the filter has its values before one has
been to the page that has them.

*/

window.Promising ||= {};
Promising.builtins ||= {};

(() => {

  'use strict';

  const P = Promising;
  const words = v => [].concat(v ?? []).flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
  const blank = v => v === undefined || v === null || v === '';

  // The choices: [value, label], sorted by label
  function choices (vars, model)
  {
    if (!blank(vars.options)) return words(vars.options).map(o => [o, o]);
    if (blank(vars.in)) return null;
    const source = P.source(vars.in);
    const file = P.json_of(vars.in);
    if (!file || file.includes('{')) return [];
    const data = P.json.loaded[file];
    if (!data) {
      P.waitFor(P.json(file));
      return [];
    }
    let found;
    if (Array.isArray(data?.features)) {
      // Only those in what another filter is: a kommun's Länskod is filter.län
      const within = blank(vars.within) ? null : String(vars.within);
      const key = within && P.source(within)?.key;
      const value = within && H.get(model, 'asked.filter.' + within);
      found = data.features
        .filter(f => !key || blank(value) || String(f.properties?.[key]) === String(value))
        .map(f => [String(f.id), String((source?.name && f.properties?.[source.name]) ?? f.id)]);
    } else if (Array.isArray(data)) {
      const keys = words(source?.key);
      const seen = new Set();
      found = [];
      for (const item of data) {
        const value = keys.map(k => item[k] ?? '').join('-');
        if (!value || seen.has(value)) continue;
        seen.add(value);
        found.push([value, String((source?.name && item[source.name]) ?? value)]);
      }
    } else found = [];
    return found.sort((a, b) => a[1].localeCompare(b[1], 'sv'));
  }

  P.builtins.filter = (vars, model) => {
    if (blank(vars.name)) return H.el('p', { class: 'promising-missing' }, '[filter without name]');
    const name = String(vars.name);
    const path = 'asked.filter.' + name;
    const value = String(H.get(model, path) ?? '');
    const start = P.filter_start()[name] ?? '';
    const id = 'filter-' + name;
    // A filter that lies within this one is let go when this one changes (kommun within län)
    const change = event => {
      for (const f of P.filters()) if (String(f.within ?? '') === name) H.set(P.model, 'asked.filter.' + f.name, '');
      P.set(path, event.target.value);
    };
    const options = choices(vars, model);
    const field = options
      ? H.el('select', { id, onchange: change },
        H.el('option', { value: '' }, String(vars.none ?? '–')),
        // A value not among the choices (yet) is still shown
        value && !options.some(([v]) => v === value) && H.el('option', { value, selected: true }, value),
        options.map(([v, label]) => H.el('option', { value: v, selected: v === value }, label)))
      : H.el('input', { id, type: 'text', value, onchange: change });
    return H.el('div', { class: 'promising-filter' + (value !== start ? ' promising-filter-changed' : '') },
      H.el('label', { for: id }, String(vars.title ?? name)),
      field,
      value !== start && H.el('button', { type: 'button', class: 'promising-filter-reset', title: start || String(vars.none ?? '–'),
        onclick: () => change({ target: { value: start } }) }, String(vars.reset ?? '↺')));
  };

})();
