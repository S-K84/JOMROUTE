// Garisan trafik "perlahan" dan "sesak" mesti boleh dibezakan melalui kecerahan, bukan rona sahaja (rabun warna, silau).
const test = require('node:test');
const assert = require('node:assert');
const { clientScript } = require('./helpers');

/** Kecerahan relatif WCAG bagi '#rrggbb'. */
const lum = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);

test('IndexUji.html: warna trafik berbeza kecerahan (>= 3:1) dan keterangan tidak lagi menyebut oren', () => {
  const js = clientScript('IndexUji.html');
  const m = js.match(/const JAM_COLOR = \{ 1: '(#[0-9a-f]{6})', 2: '(#[0-9a-f]{6})' \}/);
  assert.ok(m, 'JAM_COLOR tidak dijumpai');
  const [slow, jam] = [lum(m[1]), lum(m[2])];
  assert.ok((slow + 0.05) / (jam + 0.05) >= 3, `nisbah ${((slow + 0.05) / (jam + 0.05)).toFixed(2)}`);
  assert.doesNotMatch(js, /🟠|oren = perlahan|orange = slow/);
});
