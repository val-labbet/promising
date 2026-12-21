// The system's tests (system/test/tests.js, map-tests.js) in jsc: jsc system/test/jsc/run.js
load('system/test/jsc/dom.js');
for (const f of ['lib/js-yaml.min.js', 'lib/hetmule.js', 'yaml.js', 'records.js', 'render.js', 'axioms.js', 'dimensions.js',
  'core.js', 'group.js', 'map-data.js', 'map-legend.js', 'map.js', 'test/tests.js', 'test/map-tests.js']) load('system/' + f);
let passed = 0, failed = 0;
for (const g of groups) for (const t of g.tests) {
  try { t.fn(); passed++; } catch (e) { failed++; print('FAIL', g.title, '/', t.name + ':', e.message); }
}
print(`${passed} passed, ${failed} failed`);
