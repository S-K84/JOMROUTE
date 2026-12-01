// Simpanan jubin vektor dalam telefon (Cache API) & sandaran ke peta lama bila jubin gagal berulang — kedua-dua fail (app biasa sejak 2026.12.01-b).
// Jubin/gaya sebenar tidak boleh dicapai dari persekitaran pembangunan: harness memalsukan gaya + jubin raster 1x1 (lihat harness.js, vnet).
const test = require('node:test');
const assert = require('node:assert');
const { open } = require('./harness');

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
    await page.waitForFunction(async () => map._ml.areTilesLoaded() && (await (await caches.open('jk-vtiles-v1')).keys()).length >= 2, null, { timeout: 10000 });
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
