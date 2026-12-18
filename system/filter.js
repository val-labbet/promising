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
    - options: Ja, Nej        the choices as they are (a text field without in: or options:);
                              with a label each: - options: [ - tabell: Tabell, - karta: Karta ]
    - within: län             only the choices in what the filter län is (by län's key in data.yaml)
    - none: Alla              the choice of none (–)
    - reset: Återställ        the button back to value, when it is something else (↺)
    - as: buttons             a button per choice instead of a list to choose from
    - multiple: true          with buttons: any of them, each on or off (the value: tabell,sök)
    - placeholder: Sök…       a text field's text while it is empty
    - hidden: true            no field: a value only, e.g. one that starts from the person (from:)

A choice's label can name another filter's value, by its name: - kommuner: 'Min kommun: {kommun}'
shows Min kommun: Sunne, and is left out while the filter kommun has no value. none: false
leaves out the choice of none.

The entries are read from every page loaded, so the filter has its values before one has
been to the page that has them.

On another page, the same name with to: changes the page's own parameter, for a while,
not the filter: what it says the page started with (- visa: filter.visa in the structure).
Its title, choices and the rest come from the filter's entry, unless it says otherwise.

  - filter:
    - name: visa
    - to: asked.visa
    - as: buttons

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
    if (!blank(vars.options)) {
      const o = vars.options;
      if (Array.isArray(o) && o.some(x => x && typeof x === 'object')) return o.flatMap(x => x && typeof x === 'object' ? Object.entries(x) : [[x, x]]).map(([v, l]) => [String(v), String(l)]);
      if (o && typeof o === 'object' && !Array.isArray(o)) return Object.entries(o).map(([v, l]) => [String(v), String(l)]);
      return words(o).map(x => [x, x]);
    }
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

  // What another filter's value is called among its choices: filter kommun, 2181 → Sunne
  function called (name, model)
  {
    const value = String(H.get(model, 'asked.filter.' + name) ?? '');
    if (!value) return null;
    const entry = P.filters().find(f => String(f.name) === name);
    return (entry && choices(entry, model)?.find(([v]) => v === value)?.[1]) ?? value;
  }

  // Labels with {name} filled in from other filters; those whose filter has no value left out
  const filled = (options, model) => options && options.flatMap(([v, label]) => {
    let missing = false;
    const text = label.replace(/\{([^{}]+)\}/g, (_, name) => called(name.trim(), model) ?? (missing = true, ''));
    return missing ? [] : [[v, text]];
  });

  P.builtins.filter = (given, model) => {
    if (blank(given.name)) return H.el('p', { class: 'promising-missing' }, '[filter without name]');
    if (given.hidden === true || given.hidden === 'true') return null;
    const name = String(given.name);
    // Elsewhere, with to:: the filter's own entry gives the rest
    const own = blank(given.to) ? null : P.filters().find(f => String(f.name) === name);
    const vars = own ? { ...own, ...Object.fromEntries(Object.entries(given).filter(([, v]) => !blank(v))) } : given;
    const path = own || !blank(given.to) ? String(given.to) : 'asked.filter.' + name;
    const value = String(H.get(model, path) ?? '');
    // What reset goes back to: what the filter starts with, or on another page what the filter is
    const start = blank(given.to) ? P.filter_start()[name] ?? '' : String(H.get(model, 'asked.filter.' + name) ?? '');
    const id = 'filter-' + name + (blank(given.to) ? '' : '-here');
    // A filter that lies within this one is let go when this one changes (kommun within län)
    const change = event => {
      if (blank(given.to)) for (const f of P.filters()) if (String(f.within ?? '') === name) H.set(P.model, 'asked.filter.' + f.name, '');
      P.set(path, event.target.value);
    };
    const all = choices(vars, model);
    const options = filled(all, model);
    let field;
    const multiple = vars.multiple === true || vars.multiple === 'true';
    if (options && vars.as === 'buttons') {
      // Several: each choice on or off, in the order of the choices
      const on = multiple ? words(value) : [value];
      const flip = v => options.map(([o]) => o).filter(o => (o === v) !== on.includes(o)).join(',');
      field = H.el('div', { class: 'promising-filter-buttons', role: 'group', 'aria-labelledby': id },
        options.map(([v, label]) => H.el('button', { type: 'button', 'aria-pressed': String(on.includes(v)),
          onclick: () => change({ target: { value: multiple ? flip(v) : v } }) }, label)));
    } else if (options) {
      // A choice left out (its filter has no value): the first is shown chosen
      const gone = value && !options.some(([v]) => v === value) && all.some(([v]) => v === value);
      const none = vars.none !== false && vars.none !== 'false';
      field = H.el('select', { id, onchange: change },
        none && H.el('option', { value: '' }, String(vars.none ?? '–')),
        // A value not among the choices (yet) is still shown
        value && !gone && !options.some(([v]) => v === value) && H.el('option', { value, selected: true }, value),
        options.map(([v, label], i) => H.el('option', { value: v, selected: v === value || (gone && !none && i === 0) }, label)));
    } else field = H.el('input', { id, type: 'search', value, placeholder: blank(vars.placeholder) ? null : String(vars.placeholder), onchange: change });
    const buttons = options && vars.as === 'buttons';
    return H.el('div', { class: 'promising-filter' + (value !== start ? ' promising-filter-changed' : '') },
      H.el(buttons ? 'span' : 'label', buttons ? { id, class: 'promising-filter-title' } : { for: id }, String(vars.title ?? name)),
      field,
      value !== start && !buttons && H.el('button', { type: 'button', class: 'promising-filter-reset', title: start || String(vars.none ?? '–'),
        onclick: () => change({ target: { value: start } }) }, String(vars.reset ?? '↺')));
  };

})();
