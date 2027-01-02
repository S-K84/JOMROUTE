// "Laluan biasa saya" (29 Dis 2026, saluran uji): satu titik jalan pintas disimpan bagi satu destinasi, ditawarkan sebagai kad.
const test = require('node:test');
const assert = require('node:assert');
const { open, ROUTE } = require('./harness');

async function start(page) {
  await page.evaluate(async route => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    setS('prayerRemind', false); hideAsk();
    window.__via = [];
    window.__override = { getRoute: a => {
      const via = a[3].via; window.__via.push(via);
      return [Object.assign(JSON.parse(JSON.stringify(route)), via ? { summary: 'Jalan Pintas' } : {})];
    } };
    state.manualLoc = false;
    setMe({ lat: route.steps[0].lat, lng: route.steps[0].lng, speed: 0, t: Date.now() }); await w(50);
    planRoute({ title: 'Rumah Ujian', lat: 3.2, lng: 101.8 }); await w(400);
  }, ROUTE);
}

test('IndexUji.html: tekan lama → simpan → kad laluan biasa; Mula guna titik itu secara senyap', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    await start(page);
    await page.evaluate(() => onLongPress({ lat: 3.17, lng: 101.75 }));
    await page.click('[data-lp="biasa"]');
    await page.waitForSelector('.route-card:nth-child(2)');
    const r = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.route-card')].map(c => c.textContent);
      const dipilih = state.selRoute, tanpaPilih = !!state.via;
      pickRoute(1); startNav();
      const pill = $('viaPill').textContent, via = routeOpts().via, penanda = !!state.viaMarker;
      reachedVia();
      return { cards, dipilih, tanpaPilih, pill, via, penanda, selepas: state.via };
    });
    assert.ok(r.cards[1].includes('Laluan biasa saya'), r.cards.join(' | '));
    assert.deepStrictEqual([r.dipilih, r.tanpaPilih, r.penanda, r.selepas], [0, false, false, null]);
    assert.strictEqual(r.pill, '⭐ Laluan biasa ✕');
    assert.deepStrictEqual(r.via, { lat: 3.17, lng: 101.75 });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test('IndexUji.html: tidak ikut laluan biasa → titik dilepaskan; boleh dipadam', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    await start(page);
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      saveBiasa({ lat: 3.17, lng: 101.75 }); await w(500);
      pickRoute(1); startNav(); await w(100);
      const awal = !!state.via, me = state.me;
      setMe({ lat: me.lat - 0.02, lng: me.lng - 0.02, speed: 40, t: Date.now() }); await w(400);
      const lepas = state.via;
      cancelRoute();
      planRoute({ title: 'Rumah Ujian', lat: 3.2, lng: 101.8 }); await w(500);
      const ada = state.routes.length;
      delBiasa();
      return { awal, lepas, ada, tinggal: state.routes.length, simpan: biasaList().length };
    });
    assert.deepStrictEqual(r, { awal: true, lepas: null, ada: 2, tinggal: 1, simpan: 0 });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// 31 Dis 2026 (rakaman pemilik): tekan lama semasa memandu tidak memberi butang. Kini ditawarkan bila sampai.
for (const [nama, ubah, ada] of [['ikut jalan lain → ditawarkan dan disimpan', 0.006, true], ['ikut cadangan → tidak ditawarkan', 0, false]]) {
  test('IndexUji.html: bila sampai, ' + nama, async () => {
    const { page, errors, close } = await open('IndexUji.html');
    try {
      await start(page);
      const r = await page.evaluate(async ubah => {
        const w = ms => new Promise(r => setTimeout(r, ms));
        startNav(); await w(100);
        const garis = state.routes[0].pts;
        state.jejak.dest = { lat: 3.2, lng: 101.8 };
        state.jejak.pts = [{ lat: garis[0].lat - 0.01, lng: garis[0].lng }, { lat: garis[0].lat + ubah, lng: garis[0].lng - ubah }];
        const lama = window.setTimeout; let auto = false;
        window.setTimeout = (f, ms, ...a) => { if (ms === 60000) auto = true; return lama(f, ms, ...a); };
        arrive();
        window.setTimeout = lama;
        const nampak = getComputedStyle($('arriveBiasa')).display !== 'none';
        if (nampak) $('arriveBiasa').click();
        return { nampak, simpan: biasaList().length, auto };
      }, ubah);
      assert.deepStrictEqual(r, { nampak: ada, simpan: ada ? 1 : 0, auto: !ada });
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

// 1 Jan 2027 (rakaman Preview): titik "paling jauh" jatuh sebelum belokan, jadi laluan biasa terus ke selatan.
// Kini titik = tempat kiraan semula tiba-tiba jadi jauh lebih pendek (3.7 km → 540 m dalam tiga perjalanan).
for (const [nama, lebih, ada] of [['jauh lebih pendek → titik di situ', 3000, true], ['lebih kurang sama → tiada', 100, false]]) {
  test('IndexUji.html: kiraan semula ' + nama, async () => {
    const { page, errors, close } = await open('IndexUji.html');
    try {
      await start(page);
      const r = await page.evaluate(async lebih => {
        const w = ms => new Promise(r => setTimeout(r, ms));
        startNav(); await w(100);
        const me = { lat: state.me.lat, lng: state.me.lng };
        state.jejak.baki = state.routes[0].total + lebih;
        await planRoute(state.dest, true);
        state.jejak.dest = { lat: 3.2, lng: 101.8 };
        state.jejak.pts = [me];
        const t = titikJalanTadi();
        return !!t && t.lat === me.lat && t.lng === me.lng;
      }, lebih);
      assert.strictEqual(r, ada);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

// 2 Jan 2027 (rakaman pemilik): disimpan pagi, hilang petang kerana iPhone membuang storan bila app ditutup.
test('IndexUji.html: laluan biasa dihantar ke server dan dipulihkan bila storan telefon kosong', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    await start(page);
    const r = await page.evaluate(async () => {
      prefsReady = true;
      setBiasa(state.dest, { lat: 3.17, lng: 101.75 });
      const dihantar = buildPrefs().biasa;
      localStorage.removeItem('jk_biasa'); delete memStore.jk_biasa;
      localStorage.removeItem('jk_prefs_t'); delete memStore.jk_prefs_t;
      applyPrefs({ t: 5, name: 'Ali', settings: {}, biasa: dihantar });
      return { dihantar: dihantar && dihantar.length, pulih: !!biasaFor(state.dest) };
    });
    assert.deepStrictEqual(r, { dihantar: 1, pulih: true });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
