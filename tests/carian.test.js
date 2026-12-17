const test = require('node:test');
const assert = require('node:assert');
const { loadCode } = require('./helpers');

/** Carian tempat: Photon (OSM) dahulu; Google Geocoder juga bila tiada hasil yang meliputi semua perkataan carian. */
const KLINIK = ['Balok', 'Kuantan', 'Sungai Ular', 'Paya Besar'].map(n => ({
  properties: { name: 'Klinik Kesihatan ' + n, city: 'Kuantan' }, geometry: { coordinates: [103.3, 3.8] } }));
const fx = (features, googleName, calls) => ({
  UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ features }) }) },
  Maps: { newGeocoder: () => { const g = { setRegion: () => g, setLanguage: () => g, setBounds: () => g,
    geocode: () => { calls.n++; return { results: googleName ? [{ formatted_address: googleName + ', 26100 Beserah, Pahang',
      geometry: { location: { lat: 3.86, lng: 103.37 }, location_type: 'APPROXIMATE' } }] : [] }; } }; return g; } }
});

test('Photon beri 4 klinik lain tanpa "beserah" → Google ditanya dan jawapannya diletak dahulu', () => {
  const calls = { n: 0 }, { ctx } = loadCode(fx(KLINIK, 'Klinik Kesihatan Beserah', calls));
  const r = ctx.searchPlaces('g_A', 'klinik kesihatan beserah kuantan', 3.86, 103.37);
  assert.strictEqual(calls.n, 1);
  assert.strictEqual(r[0].title, 'Klinik Kesihatan Beserah');
  assert.ok(r.length >= 5);
});

test('Photon sudah ada hasil yang meliputi semua perkataan → Google tidak ditanya (jimat kuota)', () => {
  const calls = { n: 0 }, f = KLINIK.concat([{ properties: { name: 'Klinik Kesihatan Beserah', city: 'Kuantan' }, geometry: { coordinates: [103.37, 3.86] } }]);
  const { ctx } = loadCode(fx(f, 'Lain', calls));
  const r = ctx.searchPlaces('g_A', 'klinik kesihatan beserah kuantan', 3.86, 103.37);
  assert.strictEqual(calls.n, 0);
  assert.ok(r.some(p => p.title === 'Klinik Kesihatan Beserah'));
});

test('klien: petua pautan Google Maps juga bila hasil ada tetapi tiada yang mengandungi semua perkataan carian (saluran uji)', () => {
  const vm = require('node:vm'), { clientScript } = require('./helpers');
  const src = clientScript('IndexUji.html');
  const c = {};
  vm.runInNewContext(src.match(/function noFullMatch\([^)]*\) \{[\s\S]*?\n\}/)[0] + ';this.f = noFullMatch;', c);
  const R = (title, sub) => ({ title, sub: sub || '' });
  assert.strictEqual(c.f('agensi penguatkuasaan maritim negeri terengganu', [R('Agensi Penguatkuasaan Maritim', 'Kemaman, Terengganu')]), true);
  assert.strictEqual(c.f('klinik kesihatan beserah', [R('Klinik Kesihatan Beserah', 'Kuantan')]), false);
  assert.strictEqual(c.f('klinik kesihatan beserah', [R('Klinik Kesihatan Balok'), R('Klinik Kesihatan Beserah')]), false);
  assert.strictEqual(c.f('a b', [R('X')]), false);   // tiada perkataan >= 3 huruf → tiada petua
  assert.match(src, /rows \+ \(\(noFullMatch\(q, res\) \|\| allFar\(res, me\)\) \? MAPS_TIP : ''\)/);
});

test('klien: hasil carian disusun — sepadan penuh dahulu, tekaan jalan terakhir, dalam kumpulan ikut jarak (saluran uji)', () => {
  const vm = require('node:vm'), { clientScript } = require('./helpers');
  const src = clientScript('IndexUji.html');
  const c = {};
  vm.runInNewContext('const dist = (a, b) => Math.abs(a.lat - b.lat);' + src.match(/function rankPlaces\([^)]*\) \{[\s\S]*?\n\}/)[0] + ';this.f = rankPlaces;', c);
  const P = (title, lat, src, sub) => ({ title, sub: sub || '', lat, lng: 0, src: src || 'osm' });
  const me = { lat: 0, lng: 0 };
  const res = [P('Klinik Kesihatan Kuantan', 9), P('Klinik Kesihatan Balok', 4.2), P('Balok Kuantan', 4.3, 'alamat', 'Anggaran · Kampung Balok'), P('Klinik Kesihatan Sungai Ular', 17)];
  assert.deepStrictEqual(c.f('klinik kesihatan balok', res, me).map(p => p.title),
    ['Klinik Kesihatan Balok', 'Klinik Kesihatan Kuantan', 'Klinik Kesihatan Sungai Ular', 'Balok Kuantan']);
  assert.deepStrictEqual(c.f('klinik', res, null), res);     // tiada lokasi → susunan server
  assert.match(src, /await call\('searchPlaces'[^\n]*\n\s*let list = matchTempat\(await tp, q, raw\)\.concat\(raw\);[\s\S]*?const res = rankPlaces\(q, list, me\)/);   // hasil server (+ tempat tambahan pemilik, + Photon telefon) disusun
});

test('hasil Google beralamat Plus Code: nama paparan tidak bermula dengan Plus Code (rakaman iPhone 30 Nov 2026: kad tiba "VMQ8+W8")', () => {
  for (const nama of ['VMQ8+W8, Presint 20', 'VMQ8+W8 Presint 20']) {
    const calls = { n: 0 }, { ctx } = loadCode(fx([], nama, calls));
    const r = ctx.searchPlaces('g_A', 'vmq8+w8 presint 20', 3.86, 103.37);
    assert.strictEqual(calls.n, 1);
    assert.strictEqual(r[0].title, 'Presint 20', nama);
    assert.doesNotMatch(r[0].title + ' ' + r[0].sub, /VMQ8\+W8/i, nama);
  }
});

test('stripPlus_: buang Plus Code di hadapan sahaja; alamat tanpa tempat selepas kod, atau tanpa kod, dikekalkan', () => {
  const { ctx } = loadCode({});
  assert.strictEqual(ctx.stripPlus_('VMQ8+W8'), 'VMQ8+W8');
  assert.strictEqual(ctx.stripPlus_('VMQ8+W8, Presint 20, Putrajaya'), 'Presint 20, Putrajaya');
  assert.strictEqual(ctx.stripPlus_('VMQ8+W8 Presint 20'), 'Presint 20');
  assert.strictEqual(ctx.stripPlus_('Jalan Ampang, Kuala Lumpur'), 'Jalan Ampang, Kuala Lumpur');
  assert.strictEqual(ctx.stripPlus_('Jalan Ampang, VMQ8+W8'), 'Jalan Ampang, VMQ8+W8');   // hanya di hadapan
  assert.strictEqual(ctx.stripPlus_(null), '');
});

for (const file of ['Index.html', 'IndexUji.html']) test(file + ': klien: petua pautan Google Maps juga bila SEMUA hasil jauh (> 50 km) walaupun nama sepadan (Farmasi Alpro di Kuantan, 3 Dis 2026)', () => {
  const vm = require('node:vm'), { clientScript } = require('./helpers');
  const src = clientScript(file);
  const c = {};
  vm.runInNewContext('const dist = (a, b) => Math.abs(a.lat - b.lat) * 1000;' + src.match(/function allFar\([^)]*\) \{[\s\S]*?\n\}/)[0] + ';this.f = allFar;', c);
  const me = { lat: 0, lng: 0 }, P = lat => ({ title: 'Farmasi Alpro', sub: '', lat, lng: 0 });
  assert.strictEqual(c.f([P(67), P(95)], me), true);      // 67 km dan 95 km
  assert.strictEqual(c.f([P(67), P(3)], me), false);      // satu dalam 3 km → tiada petua
  assert.strictEqual(c.f([P(67)], null), false);          // lokasi tidak diketahui → tiada petua
  assert.strictEqual(c.f([], me), false);                 // tiada hasil → mesej lain
  assert.match(src, /noFullMatch\(q, res\) \|\| allFar\(res, me\)\) \? MAPS_TIP/);
});
