// Ujian peta vektor (MapLibre + OpenFreeMap) — hanya IndexUji.html (saluran uji). App biasa kekal peta lama.
// Gaya peta dipalsukan dalam harness (tiada rangkaian luar). Chromium tanpa kepala ada WebGL2 (SwiftShader).
const test = require('node:test');
const assert = require('node:assert');
const { open } = require('./harness');

const ready = page => page.waitForFunction(() => window.__glReady === true, null, { timeout: 15000 });
const wait = (page, ms) => page.waitForTimeout(ms);

test('peta lama (raster) kekal lalai dalam ujian lain: tiada MapLibre', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    assert.strictEqual(await page.evaluate(() => !!window.__GL), false);
    assert.ok(await page.$('.leaflet-tile-pane'));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test('Index.html (app biasa): peta vektor ialah lalai (pemilik pilih B, 30 Nov 2026), kanvas dilukis, tiada ralat', async () => {
  const { page, errors, close } = await open('Index.html', null, { vector: true });
  try {
    await ready(page);
    assert.strictEqual(await page.evaluate(() => window.__GL), true);
    assert.ok(await page.$('#map .maplibregl-canvas'));
    assert.strictEqual(await page.$('.leaflet-tile-pane'), null);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test('IndexUji.html: peta vektor bermula, kanvas WebGL dilukis, tiada ralat', async () => {
  const { page, errors, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    assert.strictEqual(await page.evaluate(() => window.__GL), true);
    assert.ok(await page.$('#map .maplibregl-canvas'));
    assert.strictEqual(await page.$('.leaflet-tile-pane'), null);
    assert.strictEqual(await page.evaluate(() => !!document.getElementById('fatal')), false);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test('vektor: setView / getZoom ikut skala Leaflet (zum Leaflet = zum MapLibre + 1)', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    const r = await page.evaluate(() => {
      map.setView([3.2, 101.7], 16, { animate: false });
      return { z: map.getZoom(), mlz: map._ml.getZoom(), c: map._ml.getCenter().toArray() };
    });
    assert.strictEqual(r.z, 16);
    assert.ok(Math.abs(r.mlz - 15) < 1e-6, 'zum MapLibre ' + r.mlz);
    assert.ok(Math.abs(r.c[0] - 101.7) < 1e-6 && Math.abs(r.c[1] - 3.2) < 1e-6);
  } finally { await close(); }
});

test('vektor: project/unproject berbalik, dan tiada anjakan semasa putaran (followMe bergantung padanya)', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    const r = await page.evaluate(() => {
      const ll = { lat: 3.1234, lng: 101.5678 }, p = map.project(ll, 17), back = map.unproject(p, 17);
      const q = p.add([10, -20]);
      return { dl: Math.abs(back.lat - ll.lat) + Math.abs(back.lng - ll.lng), dx: q.x - p.x, dy: q.y - p.y,
        s: map.getSize() };
    });
    assert.ok(r.dl < 1e-9, 'beza ' + r.dl);
    assert.strictEqual(r.dx, 10); assert.strictEqual(r.dy, -20);
    assert.ok(r.s.x > 100 && r.s.y > 100);
  } finally { await close(); }
});

test('vektor: konvensyen putaran sama dengan Leaflet (getBearing = 360 - bearing MapLibre) dan acara rotate dihantar', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    const r = await page.evaluate(async () => {
      let rot = 0; map.on('rotate', () => rot++);
      map.setBearing(90);
      await new Promise(x => setTimeout(x, 50));
      return { b: map.getBearing(), ml: ((map._ml.getBearing() % 360) + 360) % 360, rot };
    });
    assert.ok(Math.abs(r.b - 90) < 1e-6, 'getBearing ' + r.b);
    assert.ok(Math.abs(r.ml - 270) < 1e-6, 'bearing MapLibre ' + r.ml);
    assert.ok(r.rot > 0, 'acara rotate tidak dihantar');
  } finally { await close(); }
});

test('vektor: penanda laporan dilukis sebagai DOM, tekan membuka popup (state.popupOpen) dan ditutup semula', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    await page.evaluate(() => { __reports.push({ id: 'r1', type: 'POLIS', lat: 3.139, lng: 101.6869, up: 1, down: 0, by: 'x' }); });
    await page.evaluate(() => refresh());
    await page.waitForSelector('.rep-pin', { timeout: 5000 });
    await page.click('.rep-pin');
    await page.waitForSelector('.maplibregl-popup', { timeout: 3000 });
    assert.strictEqual(await page.evaluate(() => state.popupOpen), true);
    await page.evaluate(() => map.closePopup());
    await wait(page, 100);
    assert.strictEqual(await page.$('.maplibregl-popup'), null);
    assert.strictEqual(await page.evaluate(() => state.popupOpen), false);
  } finally { await close(); }
});

test('vektor: laluan dilukis sebagai lapisan garis dan peta dipadankan ke laluan (fitBounds)', async () => {
  const { page, errors, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    await page.evaluate(async () => {
      state.manualLoc = false;
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() });
      await new Promise(x => setTimeout(x, 50));
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 });
      await new Promise(x => setTimeout(x, 600));
    });
    const r = await page.evaluate(() => ({
      layers: map._ml.getStyle().layers.filter(l => l.type === 'line').length,
      c: map._ml.getCenter().lat, z: map.getZoom() }));
    assert.ok(r.layers >= 2, 'lapisan garis (sarung + garis): ' + r.layers);
    assert.ok(r.c > 3.11 && r.c < 3.19, 'pusat peta ' + r.c);   // laluan 3.1 → 3.2, panel di bawah
    assert.ok(r.z < 16, 'zum ' + r.z);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test('vektor: navigasi memandu 10 saat — kereta ikut, peta berputar ikut arah, tiada ralat', async () => {
  const { page, errors, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      state.manualLoc = false;
      setMe({ lat: 3.1, lng: 101.7, heading: 90, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(400);
      startNav(); await w(100);
      let t = Date.now();
      for (let i = 0; i < 10; i++) {
        t += 1000;
        setMe({ lat: state.me.lat + 0.0003, lng: 101.7, heading: 90, speed: 60, t, acc: 5 });
        await w(30);
      }
      await w(1200);
    });
    const r = await page.evaluate(() => ({ b: map.getBearing(), c: map._ml.getCenter(), me: meMarker.getLatLng(),
      el: !!document.querySelector('.me-arrow') }));
    assert.ok(Math.abs(r.b - 270) < 2, 'putaran peta ' + r.b);    // arah 90° (timur) di atas → bearing Leaflet 270
    assert.ok(r.el, 'anak panah kereta tiada');
    assert.ok(Math.abs(r.c.lng - r.me.lng) < 0.01 && Math.abs(r.c.lat - r.me.lat) < 0.01, 'peta tidak mengikut kereta');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test('vektor gagal dimuat (gaya tidak sampai): beralih ke peta lama, ingat pilihan, dan beri tahu', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true, styleFail: true });
  try {
    await page.waitForFunction(() => window.__appStarted === true && !window.__GL && !!document.querySelector('.leaflet-tile-pane'),
      null, { timeout: 20000, polling: 200 });
    const st = await page.evaluate(() => ({ eng: localStorage.getItem('jk_engine'), fail: Number(localStorage.getItem('jk_glfail')) }));
    assert.notStrictEqual(st.eng, 'raster', 'kegagalan automatik tidak boleh menyimpan pilihan kekal');
    assert.ok(Date.now() - st.fail < 60000, 'masa kegagalan dicatat: ' + st.fail);
    await page.waitForFunction(() => /Peta vektor tidak dapat dimuat|vector map could not load/.test(document.getElementById('toast').textContent),
      null, { timeout: 10000 });
  } finally { await close(); }
});

test('Tetapan > Paparan peta: baris "Peta vektor" menunjuk enjin semasa dan menukarnya (jk_engine) lalu memuat semula', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    await page.evaluate(() => openSet('mapd'));
    const sw = '[data-toggle="vecMap"] .switch';
    await page.waitForSelector(sw, { timeout: 3000 });
    assert.ok((await page.getAttribute(sw, 'class')).includes('on'));
    await Promise.all([page.waitForNavigation(), page.click('[data-toggle="vecMap"]')]);
    await page.waitForFunction(() => window.__appStarted === true, null, { timeout: 15000 });
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('jk_engine')), 'raster');
    assert.strictEqual(await page.evaluate(() => !!window.__GL), false);
  } finally { await close(); }
});

test('vektor: penanda peta (kereta) berada DI BAWAH panel & helaian — tidak terapung di atas panel "Where to?" (aduan iPhone 30 Nov 2026)', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    const r = await page.evaluate(() => {
      const home = document.getElementById('home').getBoundingClientRect();
      const x = home.left + home.width / 2, y = home.top + 60, c = map.getContainer().getBoundingClientRect();
      const ll = map._ml.unproject([x - c.left, y - c.top]);
      L.marker([ll.lat, ll.lng], { zIndexOffset: 1000, icon: L.divIcon({ className: 'zz', iconSize: [40, 40], html: '<b>x</b>' }) }).addTo(map);
      const el = document.elementFromPoint(x, y);
      return { inPanel: document.getElementById('home').contains(el), tag: el && (el.className || el.tagName) };
    });
    assert.strictEqual(r.inPanel, true, 'elemen di atas panel: ' + r.tag);
  } finally { await close(); }
});

test('vektor: kotak hak cipta peta tertutup (ikon ⓘ) selepas dimuat, tidak terbuka penuh menutup butang (rakaman iPhone 30 Nov 2026)', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    await page.waitForSelector('.maplibregl-ctrl-attrib.maplibregl-compact', { timeout: 5000 });
    await wait(page, 500);
    assert.strictEqual(await page.evaluate(() => document.querySelector('.maplibregl-ctrl-attrib').classList.contains('maplibregl-compact-show')), false);
  } finally { await close(); }
});

test('vektor: semasa navigasi ⓘ hak cipta tidak bertindih dengan butang kanan (🔍 cari, kongsi, suara)', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      state.manualLoc = false;
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(400);
      startNav(); await w(300);
    });
    await page.waitForSelector('.maplibregl-ctrl-attrib.maplibregl-compact', { timeout: 5000 });
    const hits = await page.evaluate(() => {
      const r = document.querySelector('.maplibregl-ctrl-attrib').getBoundingClientRect();
      return ['btnAlong', 'btnShareTrip', 'btnSound'].filter(id => {
        const b = document.getElementById(id), q = b.getBoundingClientRect();
        if (!q.width || getComputedStyle(b).display === 'none') return false;
        return r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top;
      });
    });
    assert.deepStrictEqual(hits, []);
  } finally { await close(); }
});

// ---- Mod malam vektor: warna lapisan gaya digelapkan (bukan penapis CSS pada kanvas, yang menggelapkan garis laluan juga)
const lum = c => { const m = String(c).match(/[\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };

test('mod malam vektor: fungsi warna — tanah gelap, JALAN LEBIH CERAH daripada tanah, tulisan diterangkan, halo digelapkan, ungkapan & hsl diproses, bukan-warna dibiarkan', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    const r = await page.evaluate(() => {
      const C = window.__glColor, f = x => C.walk(x, p => C.fill(p));
      return { land: C.walk('rgb(242,239,233)', C.fill), roadW: C.walk('#ffffff', C.line), roadO: C.walk('rgb(253,207,142)', C.line),
        park: C.walk('rgb(205,232,196)', C.fill), water: C.walk('rgb(160,200,240)', C.fill), bld: C.walk('rgb(217,208,201)', C.fill),
        txtK: C.walk('#000000', C.textLight), halo: C.walk('#ffffff', C.halo),
        hsl: C.walk('hsl(47,26%,88%)', C.fill), expr: f(['interpolate', ['linear'], ['zoom'], 5, '#ffffff', 10, 'rgba(255,255,255,0.5)']),
        keep: f(['match', ['get', 'class'], 'park', '#ffffff', 'x']), named: C.walk('transparent', C.fill) };
    });
    assert.ok(lum(r.land) < 0.3, 'tanah → ' + r.land);
    assert.ok(lum(r.roadW) - lum(r.land) > 0.25, `jalan putih ${r.roadW} vs tanah ${r.land}`);   // dahulu hanya +0.045
    assert.ok(lum(r.roadO) - lum(r.land) > 0.2, `jalan oren ${r.roadO} vs tanah ${r.land}`);
    const sat = c => { const m = c.match(/[\d.]+/g).map(Number).slice(0, 3), mx = Math.max(...m); return (mx - Math.min(...m)) / mx; };
    assert.ok(sat(r.roadO) < 0.28, `jalan oren kurang keperangan (ketepuan ${sat(r.roadO).toFixed(2)}, dahulu 0.35): ${r.roadO}`);
    assert.ok(sat(r.roadW) < 0.02, 'jalan putih kekal neutral: ' + r.roadW);       // dahulu -0.077 (lebih gelap daripada tanah)
    ['park', 'water', 'bld'].forEach(k => assert.ok(lum(r[k]) < 0.3, k + ' → ' + r[k]));
    assert.ok(lum(r.txtK) > 0.8, 'tulisan hitam → ' + r.txtK);
    assert.ok(lum(r.halo) < 0.25, 'halo putih → ' + r.halo);
    assert.ok(lum(r.hsl) < 0.3, 'hsl → ' + r.hsl);
    assert.deepStrictEqual(r.expr.slice(0, 4), ['interpolate', ['linear'], ['zoom'], 5]);
    assert.ok(lum(r.expr[4]) < 0.3 && lum(r.expr[6]) < 0.3 && /0\.5\)$/.test(r.expr[6]), JSON.stringify(r.expr));   // alfa dikekalkan
    assert.strictEqual(r.keep[1][0], 'get'); assert.strictEqual(r.keep[2], 'park'); assert.strictEqual(r.keep[4], 'x');
    assert.strictEqual(r.named, 'transparent');
  } finally { await close(); }
});

test('mod malam vektor: kotak hak cipta ⓘ dimalapkan (bukan bulatan putih terang di atas peta gelap)', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true, dark: true });
  try {
    await ready(page);
    await page.waitForSelector('.maplibregl-ctrl-attrib', { timeout: 5000 });
    assert.notStrictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.maplibregl-ctrl-attrib')).filter), 'none');
  } finally { await close(); }
});

test('mod malam vektor: tiada penapis CSS pada kanvas; warna gaya digelapkan; siang memulihkan warna asal tepat', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true });
  try {
    await ready(page);
    const day = await page.evaluate(() => map._ml.getPaintProperty('bg', 'background-color'));
    await page.evaluate(() => { S.dark = 'always'; applyTheme(); });
    await page.waitForFunction(() => /rgba/.test(String(map._ml.getPaintProperty('bg', 'background-color'))), null, { timeout: 5000 });
    const night = await page.evaluate(() => ({ bg: map._ml.getPaintProperty('bg', 'background-color'), line: map._ml.getPaintProperty('u', 'line-color'),
      filter: getComputedStyle(document.querySelector('.maplibregl-canvas')).filter }));
    assert.strictEqual(night.filter, 'none');
    assert.ok(lum(night.bg) < 0.3, `${day} → ${night.bg}`);   // siang #e8e4d8 ≈ 0.89
    assert.ok(lum(night.line) < lum('rgb(51,102,170)'), night.line);
    await page.evaluate(() => { S.dark = 'never'; applyTheme(); });
    await page.waitForFunction(d => map._ml.getPaintProperty('bg', 'background-color') === d, day, { timeout: 5000 });
  } finally { await close(); }
});

test('mod malam vektor: tetapan gelap dari awal (sebelum gaya dimuat) dipakai; garis laluan kekal terang (ungu Penglihatan tinggi)', async () => {
  const { page, close } = await open('IndexUji.html', null, { vector: true, dark: true });
  try {
    await ready(page);
    await page.waitForFunction(() => /rgba/.test(String(map._ml.getPaintProperty('bg', 'background-color'))), null, { timeout: 5000 });
    await page.evaluate(async () => {
      state.manualLoc = false;
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() });
      await new Promise(x => setTimeout(x, 50));
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 });
      await new Promise(x => setTimeout(x, 600));
    });
    const cols = await page.evaluate(() => map._ml.getStyle().layers.filter(l => /^jkl/.test(l.id)).map(l => l.paint['line-color']));
    assert.ok(cols.length >= 2);
    assert.ok(cols.includes('#b366ff'), JSON.stringify(cols));
  } finally { await close(); }
});

for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: kegagalan vektor diingat 24 jam sahaja — 1 jam lalu = peta lama, 25 jam lalu = vektor semula`, async () => {
  for (const [jam, vektor] of [[1, false], [25, true]]) {
    const { page, close } = await open(file, null, { vector: true });
    try {
      await ready(page);
      await page.evaluate(h => { localStorage.setItem('jk_glfail', String(Date.now() - h * 3600e3)); sessionStorage.clear(); window.name = ''; }, jam);
      await page.reload();
      await page.waitForFunction(() => window.__appStarted === true, null, { timeout: 15000 });
      assert.strictEqual(await page.evaluate(() => !!window.__GL), vektor, `gagal ${jam} jam lalu`);
    } finally { await close(); }
  }
});

test('Tetapan: menghidupkan semula "Peta vektor" membersihkan kegagalan lama dan memuat vektor', async () => {
  const { page, close } = await open('Index.html', null, { vector: true });
  try {
    await ready(page);
    await page.evaluate(() => { localStorage.setItem('jk_engine', 'raster'); localStorage.setItem('jk_glfail', String(Date.now())); });
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true, null, { timeout: 15000 });
    assert.strictEqual(await page.evaluate(() => !!window.__GL), false);
    await page.evaluate(() => openSet('mapd'));
    await page.waitForSelector('[data-toggle="vecMap"]', { timeout: 3000 });
    await Promise.all([page.waitForNavigation(), page.click('[data-toggle="vecMap"]')]);
    await ready(page);
    assert.strictEqual(await page.evaluate(() => window.__GL), true);
    assert.strictEqual(await page.evaluate(() => [localStorage.getItem('jk_engine'), localStorage.getItem('jk_glfail')].join('|')), '|');
  } finally { await close(); }
});

// ---- Garis laluan mesti di ATAS jalan jejantas (rakaman iPhone 30 Nov 2026: garis biru putus di persimpangan).
// Gaya liberty sebenar: simbol pertama = road_one_way_arrow (indeks 64, anak panah sehala); 20 lapisan bridge_* (74-93) datang SELEPAS itu.
for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: garis laluan diselit sebelum lapisan TULISAN pertama (bukan sebarang simbol), supaya jejantas tidak menutupnya`, async () => {
  const { page, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    const r = await page.evaluate(() => {
      const f = window.__glColor.routeSlot;
      const L = (id, type, layout) => ({ id, type, layout: layout || {} });
      return {
        liberty: f([L('road', 'line'), L('arrow', 'symbol', { 'icon-image': 'oneway' }), L('bridge_motorway', 'line'), L('label', 'symbol', { 'text-field': '{name}' })]),
        tiadaTulisan: f([L('road', 'line'), L('arrow', 'symbol', { 'icon-image': 'oneway' })]),
        kosong: f([]) };
    });
    assert.strictEqual(r.liberty, 'label', 'dahulu: arrow (jejantas menutup garis)');
    assert.strictEqual(r.tiadaTulisan, undefined);
    assert.strictEqual(r.kosong, undefined);
  } finally { await close(); }
});

// ---- Peta condong semasa navigasi (2026.12.22-a, saluran uji sahaja; 45° ialah tekaan, belum diuji di telefon)
const driveNav = async (page, opts) => page.evaluate(async o => {
  const w = ms => new Promise(r => setTimeout(r, ms));
  if (o && o.tilt === false) setS('tilt', false);
  state.manualLoc = false;
  setMe({ lat: 3.1, lng: 101.7, heading: 90, speed: 0, t: Date.now() }); await w(50);
  planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(400);
  startNav(); await w(100);
  let t = Date.now();
  for (let i = 0; i < 5; i++) { t += 1000; setMe({ lat: state.me.lat + 0.0003, lng: 101.7, heading: 90, speed: 60, t, acc: 5 }); await w(30); }
  await w(1000);
}, opts);
const tiltState = page => page.evaluate(() => {
  const ml = map._ml, h = map.getContainer().clientHeight, p = ml.project([state.me.lng, state.me.lat]);
  return { pitch: ml.getPitch(), padTop: ml.getPadding().top, h: h, carY: p.y / h };
});

for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: vektor: navigasi condong 45° dan kereta ~18% di bawah tengah; rata semula selepas navigasi tamat`, async () => {
  const { page, errors, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    await driveNav(page);
    const a = await tiltState(page);
    assert.ok(Math.abs(a.pitch - 45) < 1, 'condong ' + a.pitch);
    assert.ok(Math.abs(a.carY - 0.68) < 0.03, 'kereta pada ' + a.carY + ' daripada tinggi peta (jangka ~0.68)');
    await page.evaluate(() => cancelRoute());
    await page.waitForTimeout(1000);
    const b = await page.evaluate(() => ({ pitch: map._ml.getPitch(), padTop: map._ml.getPadding().top }));
    assert.ok(Math.abs(b.pitch) < 0.5 && b.padTop === 0, 'selepas tamat: ' + JSON.stringify(b));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: vektor: fitBounds (paparan laluan penuh) sentiasa rata walaupun peta sedang condong`, async () => {
  const { page, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    await driveNav(page);
    assert.ok((await tiltState(page)).pitch > 40);
    const r = await page.evaluate(() => { map.fitBounds([[3.1, 101.7], [3.2, 101.71]], { padding: [20, 20] });
      return { pitch: map._ml.getPitch(), padTop: map._ml.getPadding().top }; });
    assert.ok(Math.abs(r.pitch) < 0.5, 'condong selepas fitBounds ' + r.pitch);
    assert.ok(r.padTop <= 20, 'padding atas ' + r.padTop);   // hanya padding fitBounds, bukan 2x anjakan kereta
  } finally { await close(); }
});

for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: vektor: suis "Peta condong" dimatikan → navigasi kekal rata, kereta tidak dianjak`, async () => {
  const { page, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    await driveNav(page, { tilt: false });
    const a = await tiltState(page);
    assert.ok(Math.abs(a.pitch) < 0.5, 'condong ' + a.pitch);
    assert.ok(Math.abs(a.carY - 0.5) < 0.2, 'kereta pada ' + a.carY);   // anjakan lama (koordinat), bukan padding
    assert.strictEqual(a.padTop, 0);
  } finally { await close(); }
});

for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: Tetapan > Paparan peta: suis "Peta condong semasa navigasi" ada pada peta vektor (lalai hidup), tiada pada peta lama`, async () => {
  const v = await open(file, null, { vector: true });
  try {
    await ready(v.page);
    await v.page.evaluate(() => openSet('mapd'));
    const sw = '[data-toggle="tilt"] .switch';
    await v.page.waitForSelector(sw, { timeout: 3000 });
    assert.ok((await v.page.getAttribute(sw, 'class')).includes('on'), 'lalai mesti hidup');
    assert.doesNotMatch(await v.page.textContent('#setBody'), /Paparan 3D tidak tersedia/);
    await v.page.click('[data-toggle="tilt"]');
    assert.strictEqual(await v.page.evaluate(() => S.tilt), false);
  } finally { await v.close(); }
  const r = await open(file);
  try {
    await r.page.evaluate(() => openSet('mapd'));
    await r.page.waitForSelector('#setBody', { timeout: 3000 });
    assert.strictEqual(await r.page.$('[data-toggle="tilt"]'), null);
  } finally { await r.close(); }
});
