/*

The map and its legend on the site's own data, one scenario after another, in jsc (not in a
browser: nothing is drawn by Leaflet, laid out or scrolled). Run from the promising folder:

  jsc system/test/jsc/scenarios.js

Each scenario goes to a page, marks, clicks or types, and looks at the legend's rows, and,
with the map shown, at the svg paths the map's layers make (Leaflet as little as it is used,
from leaflet.js: positions are worked out, nothing is drawn).

*/

load('system/test/jsc/dom.js');
// Leaflet, as little as the map uses (system/test/jsc/leaflet.js): its code runs, nothing is drawn
load('system/test/jsc/leaflet.js');
location.search = '?page=vallokaler&structure=lokaler&dim=V';
var app = boot();

(async () => {
  const P = Promising;
  let passed = 0, failed = 0;
  const scenarios = [];
  const scenario = (name, fn) => scenarios.push({ name, fn });
  const eq = (a, b, what = '') => { if (a !== b) throw new Error(`${what} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
  const ok = (v, what = 'not true') => { if (!v) throw new Error(what); };

  // Waiting for what is on its way (files), and the page drawn again
  const wait = async (ms = 600) => { await sleep(ms); };
  const classes = el => (el.getAttribute('class') || '').split(/\s+/);
  const has = (el, c) => classes(el).includes(c);
  const legend = id => find(app, n => n.tagName === 'TABLE' && has(n, 'promising-map-legend'))[0];
  const rows = () => find(legend(), n => n.tagName === 'TR');
  const group = () => find(legend(), n => n.tagName === 'TBODY' && has(n, 'promising-map-legend-group'))[0];
  const groupRows = () => find(group(), n => n.tagName === 'TR');
  const nameOf = tr => find(tr, n => n.tagName === 'TH')[0]?.textContent ?? '';
  const cellOf = tr => find(tr, n => n.tagName === 'TD')[0]?.textContent ?? '';
  const row = text => rows().find(r => nameOf(r).startsWith(text) || r.textContent.startsWith(text));
  const button = text => find(legend(), n => n.tagName === 'BUTTON' && has(n, 'promising-map-legend-point') && n.textContent.includes(text))[0];
  const go = async (page, karta = null, extra = {}) => {
    await P.router.go(page);
    await wait(300);
    for (const [k, v] of Object.entries(extra)) P.set(k, v);
    if (karta) P.set(karta[0], karta[1]);
    await wait(900);
  };
  const type = async text => {
    const input = find(app, n => n.tagName === 'INPUT' && has(n, 'promising-map-search'))[0];
    input.value = text;
    input.dispatchEvent({ type: 'input', target: input });
    await wait(400);
  };

  for (let i = 0; i < 300 && !P.model?.asked?.page; i++) await sleep(10);
  await wait(1200);

  scenario('valtillfällen: all of them, one with its division; the election in focus from the file', async () => {
    P.set('asked.time', '2026-08-01T12:00:00');
    await go('valtillfällen-översikt');
    const list = find(app, n => n.tagName === 'TR' && (n.className || '').startsWith('valtillfälle-'));
    eq(list.length, 8, 'every valtillfälle');
    ok(list[0].textContent.includes('Val 2022') && list[0].textContent.includes('Genomfört'), 'the oldest first, done');
    ok(list.find(r => r.textContent.includes('Val 2026')).textContent.includes('Kommande'), 'val 2026 to come');
    const user = P.model.asked.user;
    P.set('asked.user', '1');
    eq(P.model.provided['fokus-val']?.kod, 'val2026', 'in focus, for one who may vote');
    eq(P.model.provided['dagar-till-val'], 43, 'the days to it');
    P.set('asked.user', user);
    await go('valtillfälle', null, { 'asked.valtillfälle': 'val2026' });
    const h2 = find(app, n => n.tagName === 'H2').map(n => n.textContent);
    ok(h2.includes('Riksdag (RD)') && h2.includes('Kommun (KF)'), 'its valtyper');
    ok(app.textContent.includes('29 riksdagsvalkretsar: 290 kommuner'), 'its division told');
    ok(find(app, n => n.tagName === 'SUMMARY').some(n => n.textContent.startsWith('Blekinge län')), 'its areas');
    await go('valtillfälle', null, { 'asked.valtillfälle': 'eu2029' });
    ok(app.textContent.includes('inte publicerat valgeografi'), 'one with no division yet');
    P.set('asked.time', null);
  });

  scenario('röstningslokaler: told apart by their id, kommun and number; a link to one opens it', async () => {
    await go('röstningslokaler-översikt', ['asked.karta', { län: '10', kommuner: '1082' }]);
    const map = P.map.maps['röstningslokaler'];
    const keys = map.points[0] ? P.map.places(P.source('röstningslokaler'), P.json.loaded['röstningslokaler.json']).map(p => p.key) : [];
    ok(keys.length > 2900 && keys.every(k => /^\d{4}-\d{3}$/.test(k)), 'every one an id');
    eq(new Set(keys).size, keys.length, 'none twice');
    await go('röstningslokal', null, { 'asked.lokal': '1082-005' });
    ok(find(app, n => n.tagName === 'H1').some(n => n.textContent === 'Rådhuset, Rådhussalen'), 'the lokal by its id');
    eq(find(app, n => n.tagName === 'INPUT' && n.id === 'ID')[0]?.value, '1082-005', 'its id shown');
  });

  scenario('vallokaler: the whole marked, the län its parts', async () => {
    await go('vallokaler', ['asked.karta', {}]);
    const top = groupRows()[0];
    ok(has(top, 'promising-marked'), 'the top is marked');
    eq(nameOf(top), 'Hela landet');
    eq(cellOf(top), '6264', 'vallokaler in all');
    eq(groupRows().filter(r => has(r, 'promising-part')).length, 21, 'län');
  });

  scenario('vallokaler: Karlshamn, its valdistrikt with their vallokal', async () => {
    await go('vallokaler', ['asked.karta', { län: '10', kommuner: '1082' }]);
    eq(nameOf(groupRows()[0]), 'Karlshamn');
    const horsaryd = row('Horsaryd');
    ok(horsaryd && cellOf(horsaryd).includes('Björkhalla dagcentral'), 'Horsaryd has Björkhalla dagcentral');
  });

  scenario('vallokaler: a vallokal clicked tells about itself, beside its valdistrikt as a tab', async () => {
    button('Björkhalla dagcentral').click();
    await wait(1000);
    eq(P.model.asked.karta.vallokaler, '10/82/0512');
    ok(has(groupRows()[0], 'promising-map-legend-point-open'), 'the valdistrikt row has the vallokal open');
    ok(groupRows().some(r => has(r, 'promising-map-legend-info') && r.textContent.includes('Lärkvägen 96 A')), 'its address');
  });

  scenario('vallokaler: Sorsele, one valdistrikt, and the vallokaler of 2022 in none of it', async () => {
    await go('vallokaler', ['asked.karta', { län: '24', kommuner: '2422' }]);
    const g = groupRows();
    eq(nameOf(g[0]), 'Sorsele');
    ok(has(g[1], 'promising-part'), 'its one valdistrikt as a part');
    eq(g.filter(r => has(r, 'promising-map-legend-points')).map(cellOf).join(', '), 'Sorsele Bibliotek, Skolan, Gargnäs');
  });

  scenario('vallokaler: Tranås, a vallokal of no valdistrikt in the points\' column', async () => {
    await go('vallokaler', ['asked.karta', { län: '06', kommuner: '0687' }]);
    const last = groupRows().at(-1);
    ok(has(last, 'promising-map-legend-points'), 'a row of its own');
    eq(nameOf(last), '', 'no valdistrikt');
    eq(cellOf(last), 'Linderås församlingsgård');
  });

  scenario('filter: undanstoppat, only the way in down to one\'s own level', async () => {
    await go('vallokaler', ['asked.karta', { län: '06', kommuner: '0662' }],
      { 'asked.filter': { ...P.model.asked.filter, län: '06', kommun: '0662', fokus: 'kommuner', utanför: 'spotlight' } });
    eq(rows().slice(0, 3).map(nameOf).join(' › '), 'Hela landet › Jönköping › Gislaved');
    row('Jönköping').click();
    await wait(800);
    ok(!row('Blekinge'), 'no other län');
    ok(row('Värnamo'), 'Jönköping\'s kommuner');
  });

  scenario('filter: dolt, one\'s own area all there is', async () => {
    P.set('asked.filter', { ...P.model.asked.filter, utanför: 'solo' });
    await go('vallokaler', ['asked.karta', { län: '06', kommuner: '0662' }]);
    const first = rows()[0];
    eq(nameOf(first), 'Gislaved');
    ok(has(first, 'promising-marked') && has(first, 'promising-home'), 'marked, and one\'s own');
    P.set('asked.filter', { ...P.model.asked.filter, fokus: 'av', utanför: 'beacon' });
  });

  scenario('search: it holds where it began; what does not match grey, or behind a row', async () => {
    await go('vallokaler', ['asked.karta', { län: '10' }], { 'asked.sök': '' });
    await type('karl');
    ok(find(row('Karlshamn'), n => n.tagName === 'MARK').length, 'what was typed marked');
    ok(has(row('Olofström'), 'promising-miss'), 'Olofström grey');
    row('Karlskrona').click();
    await wait(900);
    ok(row('Karlshamn'), 'Karlshamn stays beside Karlskrona');
    P.set('asked.filter', { ...P.model.asked.filter, sökning: 'spotlight' });
    await wait(600);
    ok(rows().some(r => has(r, 'promising-map-legend-hidden') && /till som inte matchar/.test(r.textContent)), 'the others behind a row');
    P.set('asked.filter', { ...P.model.asked.filter, sökning: 'beacon' });
    await type('');
  });

  scenario('röstningslokaler: one per row; the one clicked marked, its kommun on the way in', async () => {
    await go('röstningslokaler-översikt', ['asked.karta', { län: '10', kommuner: '1082' }]);
    ok(groupRows().filter(r => has(r, 'promising-map-legend-item')).length >= 5, 'its röstningslokaler as rows');
    button('Hällaryds skola').click();
    await wait(1000);
    const g = groupRows();
    ok(has(g[0], 'promising-map-legend-item-open') && g[0].getAttribute('aria-current'), 'Hällaryds skola marked, in the box');
    ok(has(g[1], 'promising-map-legend-info'), 'what is told about it right below');
    ok(has(row('Karlshamn'), 'promising-path'), 'Karlshamn on the way in');
  });

  scenario('utlandsmyndigheter: a country, and a myndighet that tells about itself', async () => {
    await go('utlandsmyndigheter', ['asked.plats', { LAND: 'Danmark' }]);
    eq(nameOf(groupRows()[0]), 'Danmark');
    eq(groupRows().filter(r => has(r, 'promising-map-legend-item')).length, 16, 'its myndigheter');
    button('Nuuk').click();
    await wait(1000);
    ok(groupRows().some(r => has(r, 'promising-map-legend-info') && r.textContent.includes('Solbakken')), 'Nuuk\'s address');
  });

  scenario('karta: layers across each other; the kommuner in both', async () => {
    await go('karta', ['asked.karta', { län: '12', riksdagsvalkretsar: '12', regionvalkretsar: '1201' }],
      { 'asked.lager': 'län,riksdagsvalkretsar,regioner,regionvalkretsar,kommuner,kommunvalkretsar,valdistrikt,vallokaler,röstningslokaler' });
    await wait(600);
    const g = groupRows();
    eq(nameOf(g[0]), 'Nordvästkretsen');
    eq(g.filter(r => has(r, 'promising-part')).map(nameOf).join(', '), 'Bjuv, Helsingborg, Höganäs');
  });

  scenario('karta: the background switched off and on; the switches folded, how many on', async () => {
    await go('karta', ['asked.karta', {}], { 'asked.lager': 'län,kommuner,vallokaler,bakgrund', 'asked.visa': 'tabell,karta,sök' });
    const map = theMap();
    ok(map.leaflet.layers.has(map.tileLayer), 'the background on');
    eq(find(map.toggles, n => n.tagName === 'SUMMARY')[0].textContent, 'Lager · 4/11');
    P.set('asked.lager', 'län,kommuner,vallokaler');
    await wait(400);
    ok(!map.leaflet.layers.has(map.tileLayer), 'the background off');
    P.set('asked.lager', 'län,kommuner,vallokaler,bakgrund');
    await wait(400);
    ok(map.leaflet.layers.has(map.tileLayer), 'and on again');
    P.set('asked.visa', 'tabell,sök');
  });

  scenario('karta: röstningslokaler have nothing to do with valdistrikt', async () => {
    await go('karta', null, { 'asked.lager': 'län,riksdagsvalkretsar,regioner,regionvalkretsar,kommuner,kommunvalkretsar,valdistrikt,vallokaler,röstningslokaler' });
    P.set('asked.karta', { län: '12', riksdagsvalkretsar: '11', kommuner: '1280' });
    await wait(1500);
    ok(groupRows().some(r => has(r, 'promising-map-legend-points') && cellOf(r) === 'Fabriken DV'), 'a röstningslokal below the valdistrikt');
    ok(!find(group(), n => has(n, 'promising-part')).some(r => cellOf(r).includes('Fabriken DV')), 'in no valdistrikt\'s row');
  });

  scenario('the filter starts from the person logged in', async () => {
    P.set('asked.user', '2');
    await wait(300);
    eq(P.model.asked.filter.län, '22');
    eq(P.model.asked.filter.kommun, '2260');
    P.set('asked.user', null);
  });

  scenario('a kommun clicked: its parts unfold when its file has come, and stay unfolding', async () => {
    await go('vallokaler', ['asked.karta', { län: '05' }]);
    let opening = false;
    P.drawn(() => { const g = group(); if (g) opening = has(g, 'promising-map-legend-opening'); });
    row('Kinda').click();
    await wait(1500);
    ok(opening, 'unfolding after the last draw');
  });

  // The map shown: its layers' paths, by class, in the svg of system/test/jsc/leaflet.js
  const theMap = () => P.map.maps.map;
  const paths = c => find(theMap().leaflet.svg, n => n.tagName === 'PATH' && has(n, c));

  scenario('the map: the parts with their colours along the inside, the marked one outlined', async () => {
    await go('vallokaler', ['asked.karta', { län: '10' }], { 'asked.visa': 'tabell,karta,sök' });
    ok(theMap().leaflet, 'Leaflet started');
    eq(paths('promising-part').length, 5, 'Blekinge\'s kommuner');
    eq(paths('promising-band').length, 5, 'their colours');
    ok(paths('promising-band').every(p => /^url\(#/.test(p.getAttribute('clip-path') || '')), 'each kept inside its kommun');
    ok(paths('promising-marked').every(p => /^url\(#/.test(p.getAttribute('mask') || '')), 'the outline outside Blekinge');
    eq(paths('promising-shaded').length, 20, 'the other län, shaded');
  });

  scenario('the map: an area pointed at lights up its row, and the other way', async () => {
    const karlshamn = paths('promising-part').find(p => theMap().paths.get('kommuner:1082')?.layers.some(l => l.getElement() === p));
    const path = theMap().paths.get('kommuner:1082').layers[0];
    path.fire('pointerover');
    ok(has(row('Karlshamn'), 'promising-hover'), 'the row lit up');
    path.fire('pointerout');
    row('Karlshamn').dispatchEvent({ type: 'mouseenter' });
    ok(has(karlshamn, 'promising-hover'), 'the area lit up');
    row('Karlshamn').dispatchEvent({ type: 'mouseleave' });
  });

  scenario('the map: an area clicked goes into it; points only of the area marked, clicked through it', async () => {
    theMap().paths.get('kommuner:1082').layers[0].fire('click', { containerPoint: { x: -9999, y: -9999 }, originalEvent: {} });
    await wait(1200);
    eq(P.model.asked.karta.kommuner, '1082');
    theMap().leaflet.setView(theMap().leaflet.getCenter(), 9.5);
    await wait(300);
    eq(theMap().targets.length, 0, 'in a kommun, far out, its vallokaler are not to click: its valdistrikt are');
    // Clicked where Björkhalla dagcentral is: its valdistrikt is marked, and then it can be clicked
    const björkhalla = P.map.places(P.source('vallokaler'), P.json.loaded['vallokaler.json']).find(p => p.name === 'Björkhalla dagcentral');
    const where = () => theMap().leaflet.latLngToContainerPoint([björkhalla.lat, björkhalla.lon]);
    theMap().paths.get('valdistrikt:10820512').layers[0].fire('click', { containerPoint: where(), originalEvent: {} });
    await wait(1200);
    eq(P.model.asked.karta.valdistrikt, '10820512', 'the valdistrikt, not its vallokal:');
    eq(P.model.asked.karta.vallokaler, undefined);
    ok(theMap().targets.some(x => x.places[0] === björkhalla), 'now its vallokal can be clicked');
    // Over the marked valdistrikt's own inside, Leaflet tells the area, which hands it on
    theMap().drawn.inside.eachLayer(g => g.eachLayer(path => path.fire('click', { containerPoint: where(), originalEvent: {} })));
    await wait(1200);
    eq(P.model.asked.karta.vallokaler, '10/82/0512', 'clicked over the marked valdistrikt:');
    P.set('asked.visa', 'tabell,sök');
  });

  scenario('röstningslokaler: in a län, its kommuner are clicked, not the lokaler among them', async () => {
    await go('röstningslokaler-översikt', ['asked.karta', { län: '10' }], { 'asked.visa': 'tabell,karta,sök' });
    const map = P.map.maps['röstningslokaler'];
    eq(map.targets.length, 0, 'no lokal to click in a län');
    // Clicked where one of its lokaler is (the click goes on to the map, after the kommun has
    // been marked and its lokaler can be clicked: it must not go on to the lokal)
    const one = P.map.places(P.source('röstningslokaler'), P.json.loaded['röstningslokaler.json']).find(p => p.located && p.item.KOMMUNKOD === '82' && p.item.LÄNSKOD === '10');
    map.paths.get('kommuner:1082').layers[0].fire('click', { containerPoint: map.leaflet.latLngToContainerPoint([one.lat, one.lon]), originalEvent: {} });
    await wait(1200);
    eq(P.model.asked.karta.kommuner, '1082', 'the kommun clicked:');
    eq(P.model.asked.karta.röstningslokaler, undefined, 'not a lokal where it was clicked:');
    ok(map.targets.length >= 5, 'then its lokaler can be clicked');
    // A click does what the tooltip says: a lokal's name shown, to the lokal
    const lokal = map.targets[0];
    map.leaflet.fire('pointermove', { containerPoint: map.leaflet.latLngToContainerPoint([lokal.lat, lokal.lon]) });
    ok(map.pointed === lokal && map.tip, 'its name shown');
    map.drawn.inside.eachLayer(g => g.eachLayer(path => path.fire('click', { containerPoint: { x: -9999, y: -9999 }, originalEvent: {} })));
    await wait(1200);
    eq(P.model.asked.karta.röstningslokaler, lokal.places[0].key, 'clicked with its name shown:');
    // The pointer away, no name shown: the area's
    map.leaflet.fire('pointermove', { containerPoint: { x: -9999, y: -9999 } });
    ok(!map.pointed, 'no name shown');
    P.set('asked.visa', 'tabell,sök');
  });

  scenario('the map, grouped by a field: a country pointed at in the legend, its points gathered', async () => {
    await go('utlandsmyndigheter', ['asked.plats', {}], { 'asked.visa': 'tabell,karta,sök' });
    const map = P.map.maps.utlandsmyndigheter;
    const danmark = rows().find(r => nameOf(r).startsWith('Danmark'));
    danmark.dispatchEvent({ type: 'mouseenter' });
    ok(map.gathered && map.leaflet.layers.has(map.gathered), 'its points marked on the map');
    danmark.dispatchEvent({ type: 'mouseleave' });
    ok(!map.gathered, 'and no more when the pointer leaves');
    P.set('asked.visa', 'tabell,sök');
  });

  scenario('the map, grouped by a field: a country is the box around its myndigheter', async () => {
    await go('utlandsmyndigheter', ['asked.plats', { LAND: 'Danmark' }], { 'asked.visa': 'tabell,karta,sök' });
    await wait(600);
    const map = P.map.maps.utlandsmyndigheter;
    const [s, w, n, e] = map.target;
    ok(s <= 55.7 && n >= 64.1 && w <= -51.7 && e >= 12.5, 'from Köpenhamn to Nuuk: ' + map.target.map(x => x.toFixed(1)));
    eq(find(map.leaflet.svg, x => x.tagName === 'PATH' && (has(x, 'promising-part') || has(x, 'promising-marked'))).length, 0, 'no outlines');
    P.set('asked.visa', 'tabell,sök');
  });

  scenario('the map, undanstoppat: what the legend has above what is marked is on the map, to click', async () => {
    P.set('asked.filter', { ...P.model.asked.filter, län: '06', kommun: '0662', fokus: 'kommuner', utanför: 'spotlight' });
    await go('vallokaler', ['asked.karta', { län: '06', kommuner: '0662' }], { 'asked.visa': 'tabell,karta,sök' });
    const top = theMap().paths.get('top'), län = theMap().paths.get('län:06');
    ok(top && län, 'Hela landet and Jönköping drawn');
    ok(top.layers.concat(län.layers).every(l => has(l.getElement(), 'promising-shaded')), 'shaded');
    eq(paths('promising-shaded').length, 2, 'and nothing beside them');
    const rings = layer => layer.feature.geometry.coordinates.reduce((n, polygon) => n + polygon.length, 0);
    const own = P.json.loaded['geo/län.geojson'].features.find(f => f.id === '06');
    ok(rings(län.layers[0]) > own.geometry.coordinates.reduce((n, p) => n + p.length, 0), 'Jönköping with a hole where Gislaved is');
    län.layers[0].fire('click', { containerPoint: { x: -9999, y: -9999 }, originalEvent: {} });
    await wait(1200);
    eq(JSON.stringify(P.model.asked.karta), '{"län":"06"}', 'Jönköping clicked:');
    theMap().paths.get('top').layers[0].fire('click', { containerPoint: { x: -9999, y: -9999 }, originalEvent: {} });
    await wait(1200);
    eq(JSON.stringify(P.model.asked.karta), '{}', 'Hela landet clicked:');
    P.set('asked.filter', { ...P.model.asked.filter, fokus: 'av', utanför: 'beacon' });
    P.set('asked.visa', 'tabell,sök');
  });

  scenario('back from a vallokal to its valdistrikt, by the legend or the map', async () => {
    await go('vallokaler', ['asked.karta', { län: '10', kommuner: '1082' }], { 'asked.visa': 'tabell,karta,sök' });
    const lokal = () => button('Björkhalla dagcentral');
    const back = () => find(rows().find(r => r.getAttribute('aria-current')), n => n.tagName === 'BUTTON' && has(n, 'promising-map-legend-name'))[0];
    for (const [how, out] of [['legend', () => back().click()], ['map', () => theMap().drawn.inside.eachLayer(g => g.eachLayer(p => p.fire('click', { containerPoint: { x: -9999, y: -9999 }, originalEvent: {} })))]]) {
      lokal().click();
      await wait(1200);
      eq(P.model.asked.karta.vallokaler, '10/82/0512', 'the vallokal chosen:');
      out();
      await wait(1200);
      eq(P.model.asked.karta.vallokaler, undefined, `back by the ${how}:`);
      eq(P.model.asked.karta.valdistrikt, '10820512', `its valdistrikt marked, by the ${how}:`);
    }
    P.set('asked.visa', 'tabell,sök');
  });

  scenario('the map stays on the page when the page is drawn elsewhere too (the panel, for each test person)', async () => {
    await go('vallokaler', ['asked.karta', { län: '10' }], { 'asked.visa': 'tabell,karta,sök' });
    const el = theMap().el;
    ok(el.isConnected, 'on the page');
    H.el('div', P.draw_page(P.model.asked.page, P.derived({ user: '2' })));
    ok(el.isConnected, 'still on the page');
    P.set('asked.visa', 'tabell,sök');
  });

  for (const s of scenarios) {
    try {
      await s.fn();
      passed++;
    } catch (e) {
      failed++;
      print('FAIL', s.name + ':', e.message);
    }
  }
  print(`${passed} passed, ${failed} failed`);
})().catch(e => print('ERROR', e, e.stack));
