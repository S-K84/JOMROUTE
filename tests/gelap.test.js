// Mod gelap "Malam sahaja" ikut matahari terbit/terbenam di lokasi telefon (saluran uji).
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const { clientScript } = require('./helpers');

const s = clientScript('IndexUji.html');
const fn = name => s.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}'))[0];
const c = {};
vm.runInNewContext(fn('prayerTimes') + fn('isNightAt') + ';this.f = isNightAt;', c);

const KL = { lat: 3.14, lng: 101.69 }, KK = { lat: 5.98, lng: 116.07 };
// Waktu Malaysia (UTC+8), 24 Dis 2026: KL terbit ~07:16, terbenam ~19:12; Kota Kinabalu ~06:23 dan ~18:10.
const my = (h, m, d = 24) => Date.UTC(2026, 11, d, h - 8, m);

test('KL: selepas 7 mlm masih siang, selepas 7 pg masih malam', () => {
  assert.strictEqual(c.f(my(19, 5), KL), false);
  assert.strictEqual(c.f(my(19, 20), KL), true);
  assert.strictEqual(c.f(my(7, 5), KL), true);
  assert.strictEqual(c.f(my(7, 30), KL), false);
});

test('Kota Kinabalu: lebih awal daripada KL (ikut lokasi, bukan jam)', () => {
  assert.strictEqual(c.f(my(18, 30), KK), true);
  assert.strictEqual(c.f(my(6, 45), KK), false);
});

test('selepas tengah malam masih malam', () => {
  assert.strictEqual(c.f(my(0, 30, 25), KL), true);
});

test('tiada lokasi atau matahari tidak terbit/terbenam: kekal 7 mlm – 7 pg ikut jam telefon', () => {
  for (const me of [null, { lat: 80, lng: 15 }]) {
    assert.strictEqual(c.f(new Date(2026, 11, 24, 20, 0).getTime(), me), true);
    assert.strictEqual(c.f(new Date(2026, 11, 24, 12, 0).getTime(), me), false);
  }
});
