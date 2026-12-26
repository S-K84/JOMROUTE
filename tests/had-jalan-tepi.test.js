// Rakaman 26 Dis 2026: had "40" terpapar seketika di Route 29 (had 80) kerana jalan tepi yang bercabang dari lebuh raya.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const { clientScript } = require('./helpers');

const s = clientScript('IndexUji.html'), ctx = {};
const fn = name => s.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}'))[0];
vm.runInNewContext(s.match(/const angDiff = .*/)[0] + '\n' + ['dist', 'bearing', 'locate', 'prepRoute', 'parseMaxspeed', 'speedIntervals', 'speedAt'].map(fn).join(';') +
  ';this.prepRoute = prepRoute; this.speedIntervals = speedIntervals; this.speedAt = speedAt;', ctx);

const way = (v, pts) => ({ tags: { maxspeed: String(v) }, geometry: pts.map(p => ({ lat: p[0], lon: p[1] })) });
const route = pts => { const r = { pts: pts.map(p => ({ lat: p[0], lng: p[1] })), steps: [] }; ctx.prepRoute(r); return r; };
// Koordinat OSM sebenar: Route 29 arah utara (way 770680780..770685956) dan susur keluar Persiaran Saujana KLIA 1 (663081883, 663081882).
const UTARA = [[2.81746, 101.69341], [2.81808, 101.69341], [2.819, 101.6934], [2.81952, 101.69342], [2.81994, 101.69343], [2.82331, 101.69358]];
const R29 = [way(80, UTARA.slice(0, 2)), way(80, UTARA.slice(1, 3)), way(80, UTARA.slice(2, 4)), way(80, UTARA.slice(3, 5)), way(80, UTARA.slice(4))];
const KELUAR = way(40, [[2.819, 101.6934], [2.8192, 101.69336], [2.81933, 101.69328], [2.81937, 101.69318]]);
const MASUK = way(40, [[2.81948, 101.69316], [2.81954, 101.69329], [2.81969, 101.69332], [2.82069, 101.69337]]);
const hadSepanjang = (r, ways) => {
  const iv = ctx.speedIntervals(r, ways, 0, r.cum[r.cum.length - 1]), out = new Set();
  for (let d = 0; d <= r.cum[r.cum.length - 1]; d += 5) out.add(ctx.speedAt(iv, d));
  return [...out];
};

test('jalan tepi yang bercabang dari lebuh raya tidak menukar had laju', () => {
  assert.deepStrictEqual(hadSepanjang(route(UTARA), R29.concat(KELUAR, MASUK)), [80]);
});

test('had rendah pada jalan yang sama (way bersambung, tidak bertindih) masih dipakai', () => {
  const ways = [way(80, UTARA.slice(0, 3)), way(60, UTARA.slice(2, 4)), way(80, UTARA.slice(3))];
  assert.ok(hadSepanjang(route(UTARA), ways).includes(60));
});

test('laluan yang keluar ikut susur mendapat had susur itu', () => {
  const r = route(UTARA.slice(0, 3).concat([[2.8192, 101.69336], [2.81933, 101.69328], [2.81937, 101.69318], [2.8194, 101.69104]]));
  const ways = R29.concat(KELUAR, way(60, [[2.81937, 101.69318], [2.8194, 101.69104]]));
  const iv = ctx.speedIntervals(r, ways, 0, r.cum[r.cum.length - 1]);
  assert.strictEqual(ctx.speedAt(iv, r.cum[r.cum.length - 1] - 100), 60);
});

// Polyline Google boleh teranjak beberapa meter dari geometri OSM; setiap susur diuji berasingan.
for (const [nama, susur] of [['keluar', KELUAR], ['masuk', MASUK]]) {
  test(`susur ${nama} diabaikan walaupun laluan teranjak sehingga 12 m`, () => {
    for (let m = -12; m <= 12; m += 2) {
      const r = route(UTARA.map(p => [p[0], p[1] + m / 111200]));
      assert.deepStrictEqual(hadSepanjang(r, R29.concat(susur)), [80], `anjakan ${m} m`);
    }
  });
}
