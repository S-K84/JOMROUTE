// Idea kecil (kedua-dua fail): toleransi amaran had laju dan sorok butang semasa memandu.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const { clientScript } = require('./helpers');

for (const fail of ['Index.html', 'IndexUji.html']) {
const s = clientScript(fail);
const c = {};
vm.runInNewContext(['overLimit', 'shouldCalm'].map(n => s.match(new RegExp('function ' + n + '\\([^)]*\\) \\{.*\\}'))[0]).join('\n') +
  ';this.over = overLimit; this.calm = shouldCalm;', c);

test(fail + ': had laju: tanpa toleransi kekal margin asal; +5 / +10 melambatkan amaran', () => {
  assert.strictEqual(c.over(93, 90, 0, 2), true);
  assert.strictEqual(c.over(93, 90, 5, 2), false);
  assert.strictEqual(c.over(96, 90, 5, 2), true);
  assert.strictEqual(c.over(99, 90, 10, 3), false);
  assert.strictEqual(c.over(200, 0, 0, 2), false);
});

test(fail + ': butang disorok hanya bila dihidupkan, memandu >= 20 km/j dan 8 s tanpa sentuhan', () => {
  assert.strictEqual(c.calm(true, 40, 9000), true);
  assert.strictEqual(c.calm(false, 40, 9000), false);
  assert.strictEqual(c.calm(true, 10, 9000), false);
  assert.strictEqual(c.calm(true, 40, 3000), false);
});
}
