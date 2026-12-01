// Simpanan jubin vektor dalam telefon (Cache API) & sandaran ke peta lama bila jubin gagal berulang — kedua-dua fail (app biasa sejak 2026.12.01-b).
// Jubin/gaya sebenar tidak boleh dicapai dari persekitaran pembangunan: harness memalsukan gaya + jubin raster 1x1 (lihat harness.js, vnet).
const test = require('node:test');
const assert = require('node:assert');
const { open } = require('./harness');

/** Tunggu sehingga fn(arg) dalam halaman benar. JANGAN guna page.waitForFunction dengan fungsi async: Promise dianggap benar serta-merta. */
const until = async (page, fn, arg, ms = 10000) => {
  const t = Date.now();
  for (;;) { if (await page.evaluate(fn, arg)) return true; if (Date.now() - t > ms) throw new Error('until: tamat masa'); await page.waitForTimeout(200); }
};
const FILES = ['Index.html', 'IndexUji.html'];
const ready = page => page.waitForFunction(() => window.__glReady === true, null, { timeout: 15000 });
const U = n => `jkc:\/\/https:\/\/tiles.openfreemap.org/t/${n}.png`;   // protokol simpanan + alamat jubin palsu
/** Panggil pengendali simpanan terus (macam MapLibre); pulangkan 'ok' atau status/nama ralat. */
const get = (page, url, onl) => page.evaluate(async ([u]) => {
  if (!window.__glCache || typeof window.__glCache.fetch !== 'function') return 'TIADA __glCache';
  try { const r = await window.__glCache.fetch({ url: u, type: 'arrayBuffer' }, { signal: new AbortController().signal }, false); return r.data.byteLength > 0 ? 'ok' : 'kosong'; }
  catch (e) { return e.status ? 'status ' + e.status : 'rangkaian'; }
}, [url]);
/** Luar talian sebenar: setOffline Playwright TIDAK menghalang permintaan yang dikendalikan page.route, jadi putuskan peta (vnet.block) + navigator.onLine=false. */
const goOffline = async (page, vnet, off) => { vnet.block = off; await page.evaluate(o => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => !o }), off); };
const fellBack = page => page.waitForFunction(() => window.__appStarted === true && !window.__GL && !!document.querySelector('.leaflet-tile-pane'), null, { timeout: 15000, polling: 200 });
const staysVector = async page => { await page.waitForTimeout(600); return page.evaluate(() => window.__GL === true && !window.__glFailed); };

for (const file of FILES) test(`${file}: gaya & jubin disimpan: selepas dimuat sekali, muat semula TANPA rangkaian peta masih berjaya dari simpanan`, async () => {
  const { page, vnet, errors, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    await until(page, async () => map._ml.areTilesLoaded() && (await (await caches.open('jk-vtiles-v1')).keys()).length >= 2);
    vnet.block = true;
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true, null, { timeout: 15000 });
    await ready(page);
    await page.waitForFunction(() => map._ml.areTilesLoaded(), null, { timeout: 10000 });
    assert.strictEqual(await page.evaluate(() => window.__GL), true, 'tidak patut beralih ke peta lama');
    assert.ok(await page.evaluate(() => window.__glStat.hit) >= 2, 'gaya + jubin dari simpanan');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: 12 kegagalan rangkaian berturut-turut, dalam talian, tiada simpanan: beralih ke peta lama dan ingat 24 jam`, async () => {
  const { page, vnet, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    vnet.block = true;
    for (let i = 0; i < 12; i++) assert.strictEqual(await get(page, U(`9/${i}/1`)), 'rangkaian');
    await fellBack(page);
    assert.ok(Date.now() - await page.evaluate(() => Number(localStorage.getItem('jk_glfail'))) < 60000);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: satu kejayaan menetapkan semula bilangan: 11 gagal + 1 berjaya + 11 gagal = kekal vektor`, async () => {
  const { page, vnet, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    vnet.block = true;
    for (let i = 0; i < 11; i++) await get(page, U(`8/${i}/2`));
    vnet.block = false; assert.strictEqual(await get(page, U('8/50/2')), 'ok');
    vnet.block = true;
    for (let i = 0; i < 11; i++) await get(page, U(`7/${i}/3`));
    assert.strictEqual(await staysVector(page), true);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: jubin 404 (kawasan kosong) bukan kegagalan rangkaian: 20 kali 404 kekal vektor; ralat membawa status 404`, async () => {
  const { page, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    for (let i = 0; i < 20; i++) assert.strictEqual(await get(page, U(`404/${i}/4`)), 'status 404');
    assert.strictEqual(await staysVector(page), true);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: tanpa rangkaian sebenar (navigator.onLine = false): 15 kegagalan tidak mencetuskan peralihan (peta lama pun tak boleh dimuat)`, async () => {
  const { page, vnet, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    await goOffline(page, vnet, true);
    for (let i = 0; i < 15; i++) assert.strictEqual(await get(page, U(`6/${i}/5`)), 'rangkaian');
    assert.strictEqual(await staysVector(page), true);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: simpanan luput (8 hari) tetap dipakai bila tiada rangkaian, dan disegarkan bila ada rangkaian`, async () => {
  const { page, vnet, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    const url = 'https:\/\/tiles.openfreemap.org/t/5/5/6.png';
    await page.evaluate(async u => {
      const c = await caches.open('jk-vtiles-v1');
      await c.put(u, new Response(new Uint8Array([1, 2, 3]), { headers: { 'X-JK-Time': String(Date.now() - 8 * 864e5) } }));
    }, url);
    await goOffline(page, vnet, true);
    assert.strictEqual(await get(page, U('5/5/6')), 'ok', 'luput + tiada rangkaian = pakai simpanan');
    await goOffline(page, vnet, false);
    const before = await page.evaluate(() => window.__glStat.net);
    assert.strictEqual(await get(page, U('5/5/6')), 'ok');
    assert.ok(await page.evaluate(() => window.__glStat.net) > before, 'dalam talian: disegarkan dari rangkaian');
  } finally { await close(); }
});

// ---- Muat turun awal jubin sepanjang laluan (kedua-dua fail): kawasan di hadapan ada walaupun isyarat putus.
const tileOf = (lat, lng, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lng + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; };
const line = (lat0, lat1, n) => Array.from({ length: n + 1 }, (_, i) => ({ lat: lat0 + (lat1 - lat0) * i / n, lng: 101.7 }));
const keysOf = page => page.evaluate(async () => (await (await caches.open('jk-vtiles-v1')).keys()).map(r => r.url).filter(u => /\/t\/14\//.test(u)));
const pre = (page, pts) => page.evaluate(p => (typeof window.__glPrefetch === 'function' ? window.__glPrefetch(p) : 'TIADA __glPrefetch'), pts);
const T = (x, y) => `https:\/\/tiles.openfreemap.org/t/14/${x}/${y}.png`;

for (const file of FILES) test(`${file}: jubin sepanjang laluan 11 km disimpan: tiga jubin lebar (jubin di tengah dan jirannya)`, async () => {
  const { page, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    const n = await pre(page, line(3.10, 3.20, 100));
    assert.ok(typeof n === 'number' && n >= 15 && n <= 90, 'jubin dimuat: ' + n);
    const keys = await keysOf(page), [x, y] = tileOf(3.15, 101.7, 14);
    assert.ok(keys.includes(T(x, y)), 'jubin di tengah laluan');
    assert.ok(keys.includes(T(x + 1, y)) && keys.includes(T(x - 1, y)), 'jubin jiran kiri dan kanan');
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: laluan sangat panjang (330 km): dihadkan 250 jubin, bermula dari awal laluan`, async () => {
  const { page, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    const n = await pre(page, line(3.0, 6.0, 3000));
    assert.ok(typeof n === 'number' && n <= 250 && n >= 200, 'jubin dimuat: ' + n);
    const keys = await keysOf(page), [sx, sy] = tileOf(3.0, 101.7, 14), [ex, ey] = tileOf(6.0, 101.7, 14);
    assert.ok(keys.includes(T(sx, sy)), 'awal laluan ada');
    assert.ok(!keys.includes(T(ex, ey)), 'hujung laluan (di luar had) tiada');
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: kegagalan muat awal TIDAK mencetuskan peralihan ke peta lama dan tidak mengira sebagai kegagalan peta`, async () => {
  const { page, vnet, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    vnet.block = true;
    const n = await pre(page, line(3.10, 3.20, 100));
    assert.strictEqual(n, 0);
    assert.ok(await page.evaluate(() => window.__glStat.run === 0 && window.__glStat.fail === 0), 'bilangan kegagalan peta tidak berubah');
    assert.strictEqual(await staysVector(page), true);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: jubin yang sudah disimpan tidak dimuat semula (jimat data)`, async () => {
  const { page, vnet, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    const first = await pre(page, line(3.10, 3.15, 50));
    assert.ok(typeof first === 'number' && first > 5, 'kali pertama memuat jubin: ' + first);
    const before = vnet.n;
    assert.strictEqual(await pre(page, line(3.10, 3.15, 50)), first, 'kiraan sama (dari simpanan)');
    assert.strictEqual(vnet.n, before, 'tiada permintaan rangkaian kali kedua');
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: luar talian (navigator.onLine = false): tiada permintaan langsung`, async () => {
  const { page, vnet, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    await goOffline(page, vnet, false);
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
    const before = vnet.n;
    assert.ok(await page.evaluate(() => typeof window.__glPrefetch === 'function'), '__glPrefetch wujud');
    assert.strictEqual(await pre(page, line(3.10, 3.20, 100)), 0);
    assert.strictEqual(vnet.n, before);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: mula navigasi memuat awal jubin laluan; laluan baharu (kira semula) memuat awal jubin laluan itu pula`, async () => {
  const { page, close } = await open(file, null, { vector: true });
  try {
    await ready(page);
    await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      state.manualLoc = false;
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(400);
      startNav(); await w(100);
    });
    await until(page, async () => (await (await caches.open('jk-vtiles-v1')).keys()).filter(r => /\/t\/14\//.test(r.url)).length >= 15);
    await page.evaluate(() => { state.routes[state.selRoute].pts = [{ lat: 4.0, lng: 101.7 }, { lat: 4.05, lng: 101.7 }]; resetNavRoute(); });
    const [x, y] = tileOf(4.02, 101.7, 14);
    await until(page, async u => (await (await caches.open('jk-vtiles-v1')).keys()).some(r => r.url === u), T(x, y));
  } finally { await close(); }
});
