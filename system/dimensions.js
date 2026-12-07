/*

Dimensions: layers that are switched on and off by hand, the points of view a
page is seen from and what may be done there. Roles and hats (party official …)
as well as the tools for developing a site (dev-*). What simply is true or false,
such as being logged in, is an axiom (axioms.js).

  - dimension:
    - id: valfunktionär
    - title: Valfunktionär
    - group: role                 switched on and off in the panel
  - dimension:
    - id: dev-code
    - requires: provided.dimension.valfunktionär   can only be on while this holds

Switched on by hand is asked.dimension.<id> = true, kept in the address:
?dim=dev-code,dev-slow. Switched on and allowed is provided.dimension.<id> = true,
so pages can use if, and the class dim-<id> on <body>, so css can show and hide
whole layers.

A dimension can have a css file of its own, relative to the site, that holds only
while it is on: no .dim-<id> before every rule.

  - dimension:
    - id: C
    - css: dim/C.css

The system's own dev dimensions are always there; dimensions.yaml can give
them other titles or order. See docs/dimensions.md.

*/

window.Promising ||= {};

Promising.dimensions = (() => {

  'use strict';

  const DEV = [
    { id: 'dev-text', title: 'Edit text', group: 'dev' },
    { id: 'dev-code', title: 'Edit yaml', group: 'dev' },
    { id: 'dev-variables', title: 'Show variables', group: 'dev' },
    { id: 'dev-menu', title: 'Menu visibility', group: 'dev' },
    { id: 'dev-slow', title: 'Slow connection', group: 'dev' },
  ];

  let records = [];

  function read (file)
  {
    const own = Promising.records.all(file, 'dimension');
    const ids = new Set(own.map(d => d.id));
    records = [...own.map(d => ({ ...DEV.find(x => x.id === d.id), ...d })), ...DEV.filter(d => !ids.has(d.id))];
  }

  const test = (condition, model) => [].concat(condition).every(c => Promising.render.test(String(c), model));

  // Switched on by hand (asked) and allowed: provided.dimension
  function evaluate (model)
  {
    const asked = model.asked?.dimension || {};
    const state = {};
    for (const d of records) state[d.id] = !!asked[d.id] && (d.requires === undefined || test(d.requires, model));
    model.provided.dimension = state;
  }

  // Every dimension, with whether it is on and can be switched by hand right now
  const states = model => records.map(d => ({
    ...d,
    on: !!model.provided?.dimension?.[d.id],
    allowed: d.requires === undefined || test(d.requires, model),
  }));

  // Switched on by hand, for the address
  const chosen = (model = Promising.model) => records.filter(d => model.asked?.dimension?.[d.id]).map(d => d.id);

  // A <link> per dimension with css, after the site's own, in the order of dimensions.yaml.
  // All are loaded at once; media 'not all' keeps one off, so switching it on is at once too.
  const links = new Map();
  function style (model)
  {
    const wanted = records.filter(d => d.css);
    for (const [key, link] of links) {
      if (!wanted.some(d => `${d.id} ${d.css}` === key)) { link.remove(); links.delete(key); }
    }
    let after = [...document.head.querySelectorAll('link[rel="stylesheet"]')].filter(l => ![...links.values()].includes(l)).pop();
    for (const d of wanted) {
      const key = `${d.id} ${d.css}`;
      let link = links.get(key);
      if (!link) links.set(key, link = H.el('link', { rel: 'stylesheet', href: String(d.css), 'data-dimension': d.id }));
      link.media = model.provided?.dimension?.[d.id] ? 'all' : 'not all';
      if (after) { if (after.nextElementSibling !== link) after.after(link); }
      else if (!link.isConnected) document.head.append(link);
      after = link;
    }
  }

  return { read, evaluate, states, chosen, style, list: () => records };

})();
