/*

Tests for the map (system/map.js): where one is, what is in what, and how areas are shown.
They use small made-up layers, not the site's files, so what is right is known:

        a1 (Akod)          a2
  ┌────────┬────────┬────────────────┐
  │   b1   │   b2   │       b3       │   b (Bkod): b1, b2 in a1, b3 in a2
  └────────┴────────┴────────────────┘
  x2 ─────── x1 ─────────────────────     x (Xkod) crosses a: x1 lies in a1 and a2

  c (a file per b, t/c/{Bkod}.json): c11, c12 in b1; c31, the only one, in b3

  p: points that name their a and b (p3 has no place on the map)
  q: points that name no areas, placed by the outline

*/

(() => {

  const P = Promising;
  const box = (x0, x1, y0 = 0, y1 = 1) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
  const feature = (id, properties, geometry) => ({ type: 'Feature', id, properties, geometry });
  const collection = features => ({ type: 'FeatureCollection', features });

  const sources = {
    top: { id: 'top', file: 't/top.json', key: 'Top', name: 'Name', area: true },
    a: { id: 'a', file: 't/a.json', key: 'Akod', name: 'Name', area: true },
    x: { id: 'x', file: 't/x.json', key: 'Xkod', name: 'Name', area: true },
    b: { id: 'b', file: 't/b.json', key: 'Bkod', name: 'Name', area: true },
    c: { id: 'c', file: 't/c/{Bkod}.json', key: 'Ckod', name: 'Name', area: true },
    p: { id: 'p', file: 't/p.json', key: 'ID', name: 'NAMN', point: 'LAT, LON', areas: [{ a: 'A' }, { b: 'B' }] },
    q: { id: 'q', file: 't/q.json', key: 'ID', name: 'NAMN', point: 'LAT, LON' },
  };
  const files = {
    't/top.json': collection([feature('T', { Top: 'T', Name: 'Hela' }, box(0, 4))]),
    't/a.json': collection([
      feature('a1', { Akod: 'a1', Name: 'A1', Bkod: ['b1', 'b2'], Xkod: ['x1', 'x2'] }, box(0, 2)),
      feature('a2', { Akod: 'a2', Name: 'A2', Bkod: 'b3', Xkod: 'x1' }, box(2, 4)),
    ]),
    't/x.json': collection([
      feature('x1', { Xkod: 'x1', Name: 'X1', Akod: ['a1', 'a2'], Bkod: ['b2', 'b3'] }, box(1, 4)),
      feature('x2', { Xkod: 'x2', Name: 'X2', Akod: 'a1', Bkod: 'b1' }, box(0, 1)),
    ]),
    't/b.json': collection([
      feature('b1', { Bkod: 'b1', Name: 'B1', Akod: 'a1', Xkod: 'x2' }, box(0, 1)),
      feature('b2', { Bkod: 'b2', Name: 'B2', Akod: 'a1', Xkod: 'x1' }, box(1, 2)),
      feature('b3', { Bkod: 'b3', Name: 'B3', Akod: 'a2', Xkod: 'x1' }, box(2, 4)),
    ]),
    't/c/b1.json': collection([
      feature('c11', { Ckod: 'c11', Name: 'C11', Bkod: 'b1', Akod: 'a1', Xkod: 'x2' }, box(0, 0.5)),
      feature('c12', { Ckod: 'c12', Name: 'C12', Bkod: 'b1', Akod: 'a1', Xkod: 'x2' }, box(0.5, 1)),
    ]),
    't/c/b3.json': collection([feature('c31', { Ckod: 'c31', Name: 'C31', Bkod: 'b3', Akod: 'a2', Xkod: 'x1' }, box(2, 4))]),
    't/p.json': [
      { ID: '1', NAMN: 'Skolan', A: 'a1', B: 'b2', LAT: 0.5, LON: 1.5 },
      { ID: '2', NAMN: 'Biblioteket', A: 'a2', B: 'b3', LAT: '0,5', LON: '3,5' },
      { ID: '3', NAMN: 'Utan plats', A: 'a1', B: 'b1', LAT: '', LON: '' },
    ],
    't/q.json': [{ ID: '9', NAMN: 'Kiosken', LAT: 0.5, LON: 0.5 }],
  };

  // The made-up layers in place of the site's, for as long as a test runs
  const made = fn => () => {
    const keep = { sources: P.sources, loaded: { ...P.json.loaded } };
    P.sources = sources;
    Object.assign(P.json.loaded, files);
    try { fn(); } finally {
      P.sources = keep.sources;
      for (const k of Object.keys(files)) delete P.json.loaded[k];
      Object.assign(P.json.loaded, keep.loaded);
    }
  };
  const L = id => sources[id];
  const F = (file, id) => files[file].features.find(f => f.id === id);
  const ids = list => list.map(f => f.id).join(' ');
  // A map as map.js keeps it, with what these functions read
  const map = (layers, points = []) => ({ layers: layers.map(L), allLayers: layers.map(L), points: points.map(L), hidden: {},
    within: new Map(), hits: new Map(), asked: new Set(), find: '' });
  const M = () => P.map;

  group('Map: where one is', 'The layers lie in each other by the codes every area has of the others (one, or a list); the way in narrows each layer to what lies in all the areas gone into.');

  test('a code, or a list of them', 'A kommun in several regionvalkretsar has them as a list.', () => {
    ok(M().matches('a1', 'a1') && M().matches(['a1', 'a2'], 'a2'));
    ok(!M().matches('a1', 'a2') && !M().matches(['a1'], 'a2'));
  });

  test('below: the areas in all those on the way in', 'b under a1 is b1 and b2; under a1 and x1 only b2; x1 lies in a1 by its list.', made(() => {
    const { below } = M();
    eq(ids(below(files['t/b.json'], [])), 'b1 b2 b3');
    eq(ids(below(files['t/b.json'], [{ layer: L('a'), feature: F('t/a.json', 'a1') }])), 'b1 b2');
    eq(ids(below(files['t/b.json'], [{ layer: L('a'), feature: F('t/a.json', 'a1') }, { layer: L('x'), feature: F('t/x.json', 'x1') }])), 'b2');
    eq(ids(below(files['t/x.json'], [{ layer: L('a'), feature: F('t/a.json', 'a1') }])), 'x1 x2');
  }));

  test('a file per area', 'Named by a field the area above has with one value: b1 has Bkod, a1 has a list of them.', () => {
    eq(M().fieldsIn('t/c/{Bkod}.json').join(), 'Bkod');
    ok(M().fillable('t/c/{Bkod}.json', { Bkod: 'b1' }));
    ok(!M().fillable('t/c/{Bkod}.json', { Bkod: ['b1', 'b2'] }));
    ok(!M().fillable('t/c/{Bkod}.json', {}));
  });

  test('walk: the way in', 'The whole at the top is gone into by itself; a level of one area too (b3, then c31).', made(() => {
    const layers = ['top', 'a', 'b', 'c'].map(L);
    const steps = chosen => M().walk(layers, chosen).trail.map(t => t.feature.id + (t.whole ? '(whole)' : t.auto ? '(auto)' : '')).join(' ');
    eq(steps({}), 'T(whole)');
    eq(steps({ a: 'a1' }), 'T(whole) a1');
    eq(steps({ a: 'a1', b: 'b1' }), 'T(whole) a1 b1');
    eq(steps({ a: 'a2' }), 'T(whole) a2 b3(auto) c31(auto)');
    eq(M().walk(layers, { a: 'a1', b: 'b1,b2' }).trail.at(-1).picked.length, 2, 'several picked are the last');
  }));

  test('walk: across another division', 'Under a1 and x1, b is only b2, gone into by itself.', made(() => {
    const trail = M().walk(['top', 'a', 'x', 'b'].map(L), { a: 'a1', x: 'x1' }).trail;
    eq(trail.map(t => t.feature.id).join(' '), 'T a1 x1 b2');
    ok(trail.at(-1).auto);
  }));

  test('partsOf: the next layer in an area', 'a1 has b1 and b2; a2 has b3 alone, so what is in it: c31; a file not come is on its way (undefined).', made(() => {
    const m = map(['top', 'a', 'b', 'c']);
    const a1 = [{ layer: L('a'), feature: F('t/a.json', 'a1') }];
    eq(ids(M().partsOf(m, a1, null, L('a')).features), 'b1 b2');
    const a2 = M().partsOf(m, [{ layer: L('a'), feature: F('t/a.json', 'a2') }], null, L('a'));
    eq(a2.layer.id + ' ' + ids(a2.features), 'c c31');
    const b2 = [...a1, { layer: L('b'), feature: F('t/b.json', 'b2') }];
    eq(M().partsOf(m, b2, () => false, L('b')), undefined, 't/c/b2.json has not come');
  }));

  group('Map: what is in what', 'A point is in the areas its source names, and those they know; a source that names none is placed by its outline.');

  test('places: where the points are', 'Decimals with a comma; one without latitude is not on the map, but is listed.', made(() => {
    const list = M().places(L('p'), files['t/p.json']);
    eq(list.map(p => p.lat).slice(0, 2).join(), '0.5,0.5');
    eq(list[1].lon, 3.5);
    ok(!list[2].located && list[0].located);
    eq(list[0].key, '1');
  }));

  test('areaIn: named, known, or nothing to do with it', 'p names b, and b knows x; c it cannot know (its file has not come); q names nothing (by the outline).', made(() => {
    const m = map(['top', 'a', 'x', 'b', 'c'], ['p', 'q']);
    const [p1] = M().places(L('p'), files['t/p.json']);
    const [q1] = M().places(L('q'), files['t/q.json']);
    eq(M().areaIn(m, p1, L('a')), 'a1');
    eq(M().areaIn(m, p1, L('b')), 'b2');
    eq(M().areaIn(m, p1, L('x')), 'x1');
    eq(M().areaIn(m, p1, L('c')), null);
    eq(M().areaIn(m, q1, L('a')), undefined);
  }));

  test('placesIn: by the areas, by what they know, by the outline', 'x1 has p1 and p2 (by their b); x2 the kiosk (by its place) and p3 (by its b1, though it has no place); b1 both of them.', made(() => {
    const m = map(['top', 'a', 'x', 'b'], ['p', 'q']);
    const names = (layer, file, id) => M().placesIn(m, L(layer), F(file, id)).map(p => p.name).sort().join(', ');
    eq(names('x', 't/x.json', 'x1'), 'Biblioteket, Skolan');
    eq(names('x', 't/x.json', 'x2'), 'Kiosken, Utan plats');
    eq(names('b', 't/b.json', 'b1'), 'Kiosken, Utan plats');
  }));

  test('placesOn: in all the areas on the way in', 'x1 holds Skolan (a1) and Biblioteket (a2); under a1, only Skolan.', made(() => {
    const m = map(['top', 'a', 'x', 'b'], ['p']);
    const way = [{ layer: L('a'), feature: F('t/a.json', 'a1') }, { layer: L('x'), feature: F('t/x.json', 'x1') }];
    eq(M().placesOn(m, way).map(p => p.name).join(), 'Skolan');
  }));

  group('Map: how areas are shown', 'What the map goes to, and the colours of the parts.');

  test('view: across the 180th meridian', 'An area on both sides of it is shown by its side with the largest part, not as the whole world.', () => {
    const f = feature('us', {}, { type: 'MultiPolygon', coordinates: [box(-125, -67, 25, 49).coordinates, box(172, 180, 51, 53).coordinates] });
    eq(M().box(f).join(), '25,-125,53,180');
    eq(M().view(f).join(), '25,-125,49,-67');
  });

  test('neighbours and colours', 'Areas side by side share corners, and have colours unlike each other.', () => {
    const row = [0, 1, 2].map(i => feature('n' + i, {}, box(i, i + 1)));
    const near = M().neighbours(row);
    eq([...near[1]].sort().join(), '0,2');
    eq(near[0].size, 1);
    const colours = M().colouring(null, row);
    ok(colours.get(row[0]) !== colours.get(row[1]) && colours.get(row[1]) !== colours.get(row[2]));
  });

  group('Map: grouped by fields', 'With - by: LAND, the layers are made from the points\' own fields: an area for each value, with no outline; the map shows the box around its points.');

  test('groups: an area for each value, a level for each field', 'Under Europa, Sverige and Norge; the ids of a deeper level are the values joined, so Paris in two countries are two.', () => {
    const source = { id: 'm', key: 'ID', name: 'NAMN', point: 'LAT, LON' };
    const list = [
      { ID: '1', NAMN: 'Oslo', DEL: 'Europa', LAND: 'Norge', LAT: 59.9, LON: 10.7 },
      { ID: '2', NAMN: 'Bergen', DEL: 'Europa', LAND: 'Norge', LAT: 60.4, LON: 5.3 },
      { ID: '3', NAMN: 'Stockholm', DEL: 'Europa', LAND: 'Sverige', LAT: 59.3, LON: 18.1 },
      { ID: '4', NAMN: 'Ottawa', DEL: 'Amerika', LAND: 'Kanada', LAT: 45.4, LON: -75.7 },
      { ID: '5', NAMN: 'Ingenstans', DEL: '', LAND: 'Okänt', LAT: '', LON: '' },
    ];
    const keep = P.sources;
    P.sources = { m: source };
    try {
      const [del, land] = M().groups(source, list, ['DEL', 'LAND'], ['Världsdelar', 'Länder']);
      eq(del.title + ' ' + land.title, 'Världsdelar Länder');
      eq(ids(P.json.loaded[del.file].features), 'Europa Amerika', 'no group of an empty value');
      const europa = P.json.loaded[del.file].features[0];
      eq(ids(M().below(P.json.loaded[land.file], [{ layer: del, feature: europa }])), 'Europa/Norge Europa/Sverige');
      const m = { layers: [del, land], allLayers: [del, land], points: [source], hidden: {}, within: new Map(), asked: new Set(), find: '' };
      P.json.loaded['t/m.json'] = list;
      source.file = 't/m.json';
      const norge = P.json.loaded[land.file].features.find(f => f.id === 'Europa/Norge');
      eq(M().placesIn(m, land, norge).map(p => p.name).join(', '), 'Oslo, Bergen');
      const [s, w, n, e] = M().extent(m, land, norge);
      ok(s < 59.9 && n > 60.4 && w < 5.3 && e > 10.7, 'the box around Oslo and Bergen');
      eq(norge.geometry, null, 'no outline');
    } finally {
      P.sources = keep;
      delete P.json.loaded['t/m.json'];
    }
  });

})();
