// Nama jalan daripada Google: "Saint" + nombor sebenarnya kod kawasan "ST" (saluran uji).
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const { clientScript } = require('./helpers');

test('"Jalan Saint 1c/7" dipaparkan "Jalan ST 1c/7"; nama Saint sebenar kekal', () => {
  const src = clientScript('IndexUji.html').match(/function fixRoad\([^)]*\) \{.*\}/)[0];
  const c = {}; vm.runInNewContext(src + ';this.f = fixRoad;', c);
  assert.strictEqual(c.f('Jalan Saint 1c/7'), 'Jalan ST 1c/7');
  assert.strictEqual(c.f('Jalan Saint Thomas'), 'Jalan Saint Thomas');
  assert.strictEqual(c.f(undefined), '');
});
