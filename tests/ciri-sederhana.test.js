// Lima ciri "Sederhana" (app biasa & saluran uji): bertolak, pratonton, ETA sendiri, label jalan, mod buta warna.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const { loadCode, clientScript } = require('./helpers');

const run = (code, ctx) => { vm.runInNewContext(code, ctx); return ctx; };

test('getRoute: opts.depart akan datang dihantar ke Google; tanpa itu (atau tidak sah) guna masa sekarang', () => {
  let sent;
  const df = {};
  ['setOrigin', 'setDestination', 'setMode', 'setAlternatives', 'setRegion', 'setLanguage', 'setAvoid', 'addWaypoint'].forEach(m => { df[m] = () => df; });
  df.setDepart = d => { sent = d.getTime(); return df; };
  df.getDirections = () => ({ status: 'OK', routes: [] });
  const env = loadCode({ Maps: { newDirectionFinder: () => df, DirectionFinder: { Mode: {}, Avoid: {} } } });
  const go = opts => env.ctx.getRoute('g_t', { lat: 3.139, lng: 101.687 }, { lat: 3.2, lng: 101.7 }, opts);
  const now = env.clock.now, later = now + 3 * 3600000;
  go({ depart: later });
  assert.strictEqual(sent, later);
  [undefined, 'abc', now - 3600000, now + 30 * 86400000].forEach(v => {
    go({ depart: v });
    assert.strictEqual(sent, now, 'depart=' + v);
  });
});

for (const file of ['Index.html', 'IndexUji.html']) {
const s = clientScript(file).replace(/\r/g, '');
const fn = name => {
  const m = s.match(new RegExp("\\nfunction " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n\\}"));
  assert.ok(m, 'fungsi ' + name + ' tiada');
  return m[0];
};

test(`${file}: masa nak sampai: hari ini jika belum lepas, esok jika sudah, null jika tidak sah`, () => {
  const { f } = run(fn('nextTimeMs') + ';this.f = nextTimeMs;', {});
  const now = new Date(2026, 11, 26, 9, 0).getTime();
  assert.strictEqual(f('10:30', now), new Date(2026, 11, 26, 10, 30).getTime());
  assert.strictEqual(f('08:00', now), new Date(2026, 11, 27, 8, 0).getTime());
  assert.strictEqual(f('', now), null);
  assert.strictEqual(f('25:00', now), null);
});

test(`${file}: ETA ikut cara sendiri: perlu 3 perjalanan, median, dihadkan 0.8–1.3; perjalanan pelik diabaikan`, () => {
  const { f, t } = run(fn('etaFactor') + fn('tripRatio') + ';this.f = etaFactor; this.t = tripRatio;', {});
  assert.strictEqual(f([1.2, 1.2]), 1);
  assert.strictEqual(f([1.1, 0.9, 1.5]), 1.1);
  assert.strictEqual(f([1.6, 1.6, 1.6]), 1.3);
  assert.strictEqual(f([0.6, 0.6, 0.6]), 0.8);
  assert.strictEqual(t({ t: 0, pred: 1000 }, 1100000), 1.1);
  assert.strictEqual(t({ t: 0, pred: 300 }, 300000), null);      // pendek
  assert.strictEqual(t({ t: 0, pred: 1000 }, 3000000), null);    // berhenti lama
  assert.strictEqual(t(null, 1), null);
});

test(`${file}: nama jalan laluan: "A / B" dipecah, "Route 32" turut jadi ref "32", tiada pendua`, () => {
  const { f } = run(s.match(/function stepStreet\(st\).*\n/)[0] + fn('routeNames') + ';this.f = routeNames;', {});
  assert.deepStrictEqual(Array.from(f({ steps: [{ road: 'Route 32', here: 'Route 32' }, { road: 'E6 / Jalan Ampang' }] })),
    ['Route 32', '32', 'E6', 'Jalan Ampang']);
  assert.deepStrictEqual(Array.from(f(undefined)), []);
  // nama "menuju" dalam `road` tidak diwarnakan bila `here` ada
  assert.deepStrictEqual(Array.from(f({ steps: [{ road: 'Jalan Bunga Raya 1', here: 'Route 32' }] })), ['Route 32', '32']);
});

test(`${file}: mod buta warna: warna trafik berbeza kecerahan, ikon berbeza bentuk, dan diterjemah`, () => {
  const pick = re => { const m = s.match(re); assert.ok(m, String(re)); return m[0]; };
  const ctx = run('var S = { colorSafe: true };' + pick(/const SAFE_COLOR = .*?;\n/).replace('const', 'var') +
    pick(/const jamIcon = .*?;\n/).replace('const', 'var'), {});
  const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).reduce((a, x, i) => a + x * [0.21, 0.72, 0.07][i], 0);
  assert.ok(lum(ctx.SAFE_COLOR[1]) - lum(ctx.SAFE_COLOR[2]) > 100);
  assert.deepStrictEqual([0, 1, 2].map(ctx.jamIcon), ['✅', '🔶', '⛔']);
  ctx.S.colorSafe = false;
  assert.deepStrictEqual([0, 1, 2].map(ctx.jamIcon), ['🟢', file === 'Index.html' ? '🟠' : '🟡', '🔴']);
});

test(`${file}: pratonton: kamera menuju arah jalan selepas selekoh (termasuk melintasi utara), zum ikut panjang laluan`, () => {
  const line = re => { const m = s.match(re); assert.ok(m, String(re)); return m[0].replace('const', 'var'); };
  const ctx = run(line(/const angDiff = .*\n/) + line(/const previewBearing = .*\n/) + line(/const previewZoom = .*\n/), {});
  [[0, 90], [350, 80], [10, 280]].forEach(([from, want]) => {
    let b = from;
    for (let i = 0; i < 120; i++) b = ctx.previewBearing(b, want);
    assert.ok(Math.abs(ctx.angDiff(b, want)) < 1, from + ' → ' + want + ' dapat ' + b);
  });
  assert.strictEqual(ctx.previewZoom(5000), 16);
  assert.strictEqual(ctx.previewZoom(300000), 12);
});

test(`${file}: tetapan baharu: lalai, suis dan disahkan`, () => {
  assert.match(s, /colorSafe: false, etaLearn: true, etaCar: \[\], etaMoto: \[\]/);
  assert.match(s, /TOGGLE_KEYS = \[[^\]]*'colorSafe', 'etaLearn'\]/);
  assert.match(s, /\['etaCar', 'etaMoto'\]\.forEach/);
});

test(`${file}: pratonton: nama jalan yang dilalui, bukan nama destinasi "menuju"`, () => {
  const { f } = run(s.match(/function stepStreet\(st\).*\n/)[0] + fn('previewRoad') + ';this.f = previewRoad;', {});
  const steps = [{ at: 0, road: 'E8', here: 'E8' }, { at: 100, road: 'Kuantan', here: '' }, { at: 200, road: 'Route 14', here: 'Route 14' }];
  assert.strictEqual(f(steps, 150), 'E8');
  assert.strictEqual(f(steps, 250), 'Route 14');
});
}
