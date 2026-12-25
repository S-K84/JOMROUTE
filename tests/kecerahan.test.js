// Kedua-dua fail: kecerahan peta malam (Gelap / Biasa / Cerah) dan nama jalan lama disorok semasa navigasi.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT, clientScript } = require('./helpers');

for (const fail of ['Index.html', 'IndexUji.html']) {
const html = fs.readFileSync(path.join(ROOT, fail), 'utf8').replace(/\r\n/g, '\n');
test(fail + ': kecerahan: Biasa tidak berubah, Gelap lebih gelap, Cerah lebih cerah (jalan naik lebih daripada tanah)', () => {
  const c = {};
  vm.runInNewContext(html.match(/function bright\([\s\S]*?\n  \}/)[0] + ';this.f = bright;', c);
  assert.strictEqual(c.f('rgba(40,40,40,1)', 'normal', false), 'rgba(40,40,40,1)');
  assert.strictEqual(c.f('rgba(40,40,40,1)', 'dim', false), 'rgba(26,26,26,1)');
  assert.strictEqual(c.f('rgba(40,40,40,0.5)', 'bright', false), 'rgba(58,58,58,0.5)');
  assert.strictEqual(c.f('rgba(40,40,40,1)', 'bright', true), 'rgba(76,76,76,1)');
  assert.strictEqual(c.f('transparent', 'bright', true), 'transparent');
});

test(fail + ': nama jalan: dipakai hanya bila diambil dalam 300 m dari kedudukan sekarang', () => {
  const src = clientScript(fail).match(/function streetNear\([^)]*\) \{.*\}/)[0];
  const c = { dist: (a, b) => Math.abs(a.lat - b.lat) };
  vm.runInNewContext(src + ';this.f = streetNear;', c);
  assert.strictEqual(c.f('Jalan A', { lat: 0 }, { lat: 200 }), 'Jalan A');
  assert.strictEqual(c.f('Jalan A', { lat: 0 }, { lat: 400 }), '');
  assert.strictEqual(c.f('Jalan A', null, { lat: 0 }), '');
});
}
