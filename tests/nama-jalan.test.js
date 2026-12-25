// Nama jalan daripada Google: "Saint" + nombor sebenarnya kod kawasan "ST".
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const { clientScript } = require('./helpers');

for (const fail of ['Index.html', 'IndexUji.html']) {
  test(fail + ': "Jalan Saint 1c/7" dipaparkan "Jalan ST 1c/7"; nama Saint sebenar kekal', () => {
    const js = clientScript(fail);
    const src = js.match(/function fixRoad\([^)]*\) \{.*\}/)[0];
    const c = {}; vm.runInNewContext(src + ';this.f = fixRoad;', c);
    assert.strictEqual(c.f('Jalan Saint 1c/7'), 'Jalan ST 1c/7');
    assert.strictEqual(c.f('Jalan Saint Thomas'), 'Jalan Saint Thomas');
    assert.strictEqual(c.f(undefined), '');
    assert.match(js, /pl\.title = fixRoad\(r\.road\)/);
    assert.match(js, /state\.street = fixRoad\(r\.road\)/);
  });
}

test('arahan laluan dari server: "Saint" + nombor dibetulkan supaya banner & suara sebut "ST"', () => {
  const { ctx } = require('./helpers').loadCode();
  assert.strictEqual(ctx.fixRouteText_('Belok <b>kanan</b> ke <b>Jalan Saint 1c/7</b>'), 'Belok <b>kanan</b> ke <b>Jalan ST 1c/7</b>');
  assert.strictEqual(ctx.fixRouteText_('Jalan Saint Thomas'), 'Jalan Saint Thomas');
});
