// Ujian pelayar (Chromium) — dijalankan oleh CI pada setiap PR: npm run test:browser
// Nota: lulus di Chromium TIDAK menjamin Safari iPhone (lihat CLAUDE.md) — saluran uji masih perlu.
const test = require('node:test');
const assert = require('node:assert');
const { open } = require('./harness');

const FILES = ['Index.html', 'IndexUji.html'];
const wait = (page, ms) => page.waitForTimeout(ms);

/** Tetapkan lokasi, rancang laluan & mula navigasi. */
async function startNav(page) {
  await page.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    state.manualLoc = false;
    setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
    planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(300);
    startNav(); await w(100);
  });
}
/** Memandu ke utara: n bacaan GPS, satu sesaat (masa olok-olok). */
async function drive(page, n, speed) {
  await page.evaluate(async ([n, speed]) => {
    let t = Date.now();
    for (let i = 0; i < n; i++) {
      t += 1000;
      setMe({ lat: state.me.lat + 0.0003, lng: 101.7, heading: 0, speed, t, acc: 5 });
      await new Promise(r => setTimeout(r, 5));
    }
  }, [n, speed]);
}

for (const file of FILES) {
  test(`${file}: bermula tanpa ralat, dalam BM & English`, async () => {
    const { page, errors, close } = await open(file);
    try {
      assert.strictEqual(await page.evaluate(() => !!document.getElementById('fatal')), false);
      await page.evaluate(() => setVoiceLang('en'));
      await wait(page, 100);
      assert.match(await page.textContent('#home'), /Where to\?/);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });

  test(`${file}: setiap halaman tetapan & pilihan dibuka tanpa ralat (BM & English)`, async () => {
    const { page, errors, close } = await open(file);
    try {
      const bad = await page.evaluate(async () => {
        const out = [];
        for (const lang of ['ms', 'en']) {
          setVoiceLang(lang);
          const ids = Object.keys(PAGES).concat(Object.keys(CHOICES).map(k => 'choice:' + k));
          for (const id of ids) {
            try { openSet(id); if (!$('setTitle').textContent.trim()) out.push(lang + ':' + id + ' tiada tajuk'); }
            catch (e) { out.push(lang + ':' + id + ' ' + e.message); }
          }
          closeSettings();
          openDrawer(); closeDrawer();
        }
        return out;
      });
      assert.deepStrictEqual(bad, []);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });

  test(`${file}: navigasi — laluan pada Canvas, banner & panel dikemas kini`, async () => {
    const { page, errors, close } = await open(file);
    try {
      await startNav(page);
      await drive(page, 20, 60);
      const r = await page.evaluate(() => ({
        nav: state.navigating, canvas: state.routeLayers[0].options.renderer === lineRenderer,
        banner: $('navTop').textContent, left: $('navLeft').textContent
      }));
      assert.ok(r.nav && r.canvas);
      assert.match(r.banner, /Jalan Dua/);
      assert.match(r.left, /min/);
      await page.evaluate(() => cancelRoute());
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });

  if (file === 'IndexUji.html') test(`${file}: laluan dipilih ada sarung di bawah (jelas di atas jalan merah peta)`, async () => {
    const { page, errors, close } = await open(file);
    try {
      await startNav(page);
      const r = await page.evaluate(() => state.routeLayers.map(l => [l.options.color, l.options.weight]));
      assert.ok(r.some(([c, w]) => c === '#5b21b6' && w > 8), JSON.stringify(r));   // Penglihatan tinggi (lalai): sarung ungu gelap
      await page.evaluate(() => cancelRoute());
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });

  test(`${file}: pratonton, bila bertolak, mod buta warna & ETA ikut cara sendiri`, async () => {
    const { page, errors, close } = await open(file);
    try {
      await page.evaluate(async () => {
        setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() });
        planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await new Promise(r => setTimeout(r, 300));
      });
      await page.click('[onclick="startPreview()"]');
      await page.waitForFunction(() => state.preview && $('pvRoad'));
      await page.click('[onclick="stopPreview(true)"]');
      await page.waitForFunction(() => !state.preview && document.querySelector('#panel .plan-btn'));
      assert.strictEqual(await page.evaluate(() => !!$('arriveAt')), false);   // tertutup: panel tidak bertambah tinggi
      await page.click('#panel .plan-btn'); await page.waitForSelector('#arriveAt');
      await page.evaluate(() => { state.arriveHhmm = '23:59'; return planDeparture(); });
      await page.waitForFunction(() => /Bertolak/.test($('panel').textContent));
      await page.evaluate(() => { setS('colorSafe', true); setS('etaCar', [1.2, 1.2, 1.2]); renderRouteChoices(); setVoiceLang('en'); });
      await wait(page, 100);
      assert.match(await page.textContent('#panel'), /Preview[\s\S]*Time adjusted to your driving/);
      await page.evaluate(() => cancelRoute());
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });

  test(`${file}: lapor pantas → dihantar, kemudian Batal memadam`, async () => {
    const { page, errors, close } = await open(file);
    try {
      await page.evaluate(async () => {
        setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() });
        openReport(); await new Promise(r => setTimeout(r, 30));
        document.querySelector('[data-quick="POLIS"]').click();
      });
      await page.waitForFunction(() => $('askCard').style.display === 'block');
      await page.click('#askYes');
      await page.waitForFunction(() => __calls.includes('deleteMyReport'));
      assert.ok(await page.evaluate(() => __calls.includes('submitReports')));
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });

  test(`${file}: cari sepanjang laluan (server gagal → Overpass dari telefon)`, async () => {
    const { page, errors, close } = await open(file);
    try {
      await startNav(page);
      const text = await page.evaluate(async () => {
        window.__override = { alongRoute: () => { throw new Error('Carian sepanjang laluan tidak tersedia sekarang. Cuba lagi sebentar.'); } };
        window.fetch = url => (/overpass/.test(url)
          ? Promise.resolve({ ok: true, status: 200, json: async () => ({ elements: [{ lat: 3.15, lon: 101.7001, tags: { name: 'Petronas Ujian' } }] }) })
          : /github\.io/.test(url) ? Promise.resolve({ ok: false, status: 404 })      // fail statik belum ada → sandaran
          : new Promise(() => {}));
        searchAlong('fuel');
        for (let i = 0; i < 100 && !/Petronas/.test($('alongList').textContent); i++) await new Promise(r => setTimeout(r, 50));
        return $('alongList').textContent;
      });
      assert.match(text, /Petronas Ujian/);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });

  test(`${file}: had laju automatik & kamera laju dari OpenStreetMap`, async () => {
    const { page, errors, close } = await open(file);
    try {
      await page.evaluate(() => {
        window.__said = []; window.speak = t => __said.push(t);
        const line = (a, b, n) => Array.from({ length: n }, (_, i) => ({ lat: a[0] + (b[0] - a[0]) * i / (n - 1), lon: a[1] + (b[1] - a[1]) * i / (n - 1) }));
        window.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => ({ elements: [
          { type: 'way', tags: { highway: 'primary', maxspeed: '90' }, geometry: line([3.1, 101.7], [3.2, 101.7], 11) },
          { type: 'node', id: 7, lat: 3.13, lon: 101.7001, tags: { highway: 'speed_camera' } }] }) });
        S.speedLimit = -1;
        if (S.alertTypes.indexOf('KAMERA') < 0) S.alertTypes.push('KAMERA');
      });
      await startNav(page);
      await drive(page, 90, 100);              // kamera di 3.13 (~3.3 km); amaran ≤ 1 km sebelum
      const r = await page.evaluate(() => ({ sign: $('speedSign').textContent, over: $('speedo').classList.contains('over'), said: __said }));
      assert.strictEqual(r.sign, '90');
      assert.ok(r.over);
      assert.ok(r.said.some(x => /Kamera laju/.test(x)), r.said.join(' | '));
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

for (const file of FILES) test(`${file}: anggaran kos minyak pada pilihan laluan & halaman Kongsi JomRoute`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      state.manualLoc = false;
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() });
      S.fuelL100 = 7; S.fuelPrice = 2;
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 });
      await new Promise(r => setTimeout(r, 300));
      const card = $('panel').textContent;
      openSet('invite');
      const img = document.querySelector('.qr-box img'), box = document.querySelector('.qr-box');
      const a = img.getBoundingClientRect(), b = box.getBoundingClientRect();
      return { card, qr: img.src || '', fits: a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5 };
    });
    assert.match(r.card, /⛽ ~RM 1\.55/);          // 11.1 km × 7 L/100 km × RM 2
    assert.match(decodeURIComponent(r.qr), /create-qr-code.*data=https:\/\/s-k84\.github\.io\/JOMROUTE\/#pasang$/);   // pautan pendek dengan ikon
    assert.ok(r.fits, 'gambar QR terkeluar dari kotak putih');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const [file, row, url] of [['Index.html', 'ujiOn', /\?uji=1$/], ['IndexUji.html', 'ujiOff', /\/exec$/]]) {
  test(`${file}: pemilik boleh bertukar antara versi biasa & versi uji dari menu`, async () => {
    const { page, errors, close } = await open(file);
    try {
      const r = await page.evaluate(row => {
        state.isOwner = true; let opened = null; window.open = u => { opened = u; };
        openDrawer();
        const b = document.querySelector(`#drawerPane [data-do="${row}"]`);
        if (b) b.click();
        const notOwner = (() => { state.isOwner = false; renderDrawer(); return !!document.querySelector('[data-do^="uji"]'); })();
        return { found: !!b, opened, notOwner };
      }, row);
      assert.ok(r.found);
      assert.match(r.opened || '', url);
      assert.strictEqual(r.notOwner, false);          // pengguna biasa tidak nampak butang ini
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

for (const file of FILES) test(`${file}: tekan lama pada peta → Pergi ke sini / Simpan sebagai Rumah (lokasi tepat)`, async () => {
  const { page, errors, close } = await open(file, { hasTouch: true });
  try {
    await page.evaluate(() => { setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); map.setView([3.1, 101.7], 16, { animate: false }); });
    const box = await page.locator('#map').boundingBox();
    const x = box.x + box.width / 2 + 40, y = box.y + 300;
    // tekan lama (≥ 550 ms tanpa bergerak)
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
    await page.waitForSelector('.leaflet-popup [data-lp="home"]');
    const expected = await page.evaluate(([x, y]) => { const ll = map.containerPointToLatLng(L.point(x - map.getContainer().getBoundingClientRect().left, y - map.getContainer().getBoundingClientRect().top)); return { lat: ll.lat, lng: ll.lng }; }, [x, y]);
    await page.click('.leaflet-popup [data-lp="home"]');
    const home = await page.evaluate(() => places().home);
    assert.ok(home && Math.abs(home.lat - expected.lat) < 1e-5 && Math.abs(home.lng - expected.lng) < 1e-5, JSON.stringify([home, expected]));
    // tekan sekejap (klik biasa) tidak membuka menu
    await page.mouse.click(x - 80, y + 40); await page.waitForTimeout(900);
    assert.strictEqual(await page.locator('.leaflet-popup [data-lp]').count(), 0);
    assert.strictEqual(await page.locator('.lp-pin').count(), 0);           // pin dibuang bila menu ditutup
    // tekan lama lagi → Pergi ke sini → laluan dirancang
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
    await page.click('.leaflet-popup [data-lp="go"]');
    await page.waitForFunction(() => state.dest && state.routes.length > 0);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: pulang ke Rumah → tawar "Beritahu keluarga" (WhatsApp dengan masa tiba)`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      let opened = ''; window.open = u => { opened = u; };
      S.prayerRemind = false;      // jangan biar kad waktu solat (bergantung pada jam CI) muncul dahulu
      const p = places(); p.home = { title: 'Rumah', lat: 3.2, lng: 101.7 }; savePlaces(p);
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Rumah', lat: 3.2, lng: 101.7 }); await w(300); startNav(); await w(100);
      const card = $('askText').textContent; $('askYes').click();
      return { card, opened: decodeURIComponent(opened) };
    });
    assert.strictEqual(r.card, 'Beritahu keluarga?');
    assert.match(r.opened, /wa\.me.*perjalanan pulang, anggaran tiba/);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: laluan dengan kemalangan dilaporkan — laluan lain disyorkan ("Elak sesak") & amaran ditunjuk`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      const enc = v => { v = Math.round(v * 1e5); v = v < 0 ? ~(v << 1) : v << 1; let o = ''; while (v >= 0x20) { o += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return o + String.fromCharCode(v + 63); };
      const poly = pts => { let s = '', a = 0, b = 0; pts.forEach(([la, lg]) => { s += enc(la - a) + enc(lg - b); a = la; b = lg; }); return s; };
      const main = JSON.parse(JSON.stringify(__route));
      const alt = Object.assign({}, main, { summary: 'Jalan Lencong', durationSec: 700,
        polyline: poly([[3.1, 101.7], [3.1, 101.72], [3.2, 101.72], [3.2, 101.7]]) });
      window.__override = { getRoute: () => [JSON.parse(JSON.stringify(main)), alt] };
      window.__reports = [{ id: 'acc-1', type: 'KEMALANGAN', lat: 3.15, lng: 101.7001, desc: '', name: 'X', up: 1, down: 0, heading: null }];
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      await refresh();
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(300);
      return { sel: state.selRoute, cards: [...document.querySelectorAll('.route-card')].map(c => c.innerText.replace(/\s+/g, ' ')) };
    });
    assert.strictEqual(r.sel, 1, JSON.stringify(r));
    assert.match(r.cards[0], /⚠️ 1 kemalangan/);
    assert.match(r.cards[1], /Elak sesak/);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Kad laluan memberitahu jika laluan ada feri (maneuver 'ferry' dari Google).
for (const file of FILES) test(`${file}: kad laluan dengan langkah feri memaparkan "Termasuk feri"; laluan tanpa feri tidak`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      const main = JSON.parse(JSON.stringify(__route));
      const ferry = JSON.parse(JSON.stringify(__route));
      ferry.summary = 'Jalan Feri'; ferry.durationSec = 700;
      ferry.steps.splice(1, 0, { text: 'Naik feri', road: '', exit: '', distText: '130 m', distM: 130, lat: 3.12, lng: 101.7, maneuver: 'ferry' });
      window.__override = { getRoute: () => [main, ferry] };
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(300);
      return [...document.querySelectorAll('.route-card')].map(c => c.innerText.replace(/\s+/g, ' '));
    });
    assert.strictEqual(r.length, 2, JSON.stringify(r));
    assert.doesNotMatch(r[0], /feri/i, r[0]);
    assert.match(r[1], /⛴️ Termasuk feri/, r[1]);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Kad soalan ("Ke tempat kerja?") terpotong di atas bila lembaran "Mahu ke mana?" tinggi (8 tempat Terkini) + teks Besar (rakaman pemilik 2 Dis 2026).
for (const file of FILES) test(`${file}: kad soalan tidak terpotong di atas skrin (teks Besar, banyak tempat Terkini)`, async () => {
  const { page, errors, close } = await open(file, { viewport: { width: 428, height: 747 } });
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      document.body.classList.add('big-text');
      savePlaces({ home: null, work: null, favs: [], recent: Array.from({ length: 8 }, (_, i) => ({ title: 'Tempat ' + i, sub: 'Alamat tempat ' + i, lat: 3 + i / 100, lng: 101.7 })) });
      await w(300);
      showAsk({ icon: '💼', text: 'Ke tempat kerja?', sub: 'Start navigation on the recommended route', yes: 'Mula', no: 'Tidak', ms: 600000 });
      await w(300);
      const c = document.getElementById('askCard').getBoundingClientRect();
      return { top: Math.round(c.top), bottom: Math.round(c.bottom), vh: innerHeight };
    });
    assert.ok(r.top >= 0 && r.bottom <= r.vh, JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Kad "Masih memandu ke…?" & "Anda telah tiba" juga tidak boleh terpotong di atas dalam landskap (lembaran tinggi di mod idle).
for (const file of FILES) test(`${file}: landskap: kad soalan, "Masih memandu" & "Tiba" tidak terpotong di atas skrin`, async () => {
  const { page, errors, close } = await open(file, { viewport: { width: 844, height: 360 } });
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      savePlaces({ home: null, work: null, favs: [], recent: Array.from({ length: 8 }, (_, i) => ({ title: 'Tempat ' + i, sub: 'Alamat ' + i, lat: 3 + i / 100, lng: 101.7 })) });
      await w(300);
      const rect = id => { const b = document.getElementById(id).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
      const out = { vh: innerHeight };
      showAsk({ icon: '💼', text: 'Ke tempat kerja?', sub: 'Start navigation on the recommended route', yes: 'Mula', no: 'Tidak', ms: 600000 }); await w(200);
      out.ask = rect('askCard'); hideAsk();
      store.set('jk_active', JSON.stringify({ dest: { title: 'Ujian', lat: 3.2, lng: 101.7 }, t: Date.now() })); checkResume(); await w(200);
      out.resume = rect('resumeCard'); document.getElementById('resumeCard').style.display = 'none';
      state.dest = { title: 'Ujian', lat: 3.2, lng: 101.7 }; arrive(); await w(200);
      out.arrive = rect('arriveCard');
      return out;
    });
    for (const k of ['ask', 'resume', 'arrive']) assert.ok(r[k].top >= 0 && r[k].bottom <= r.vh, k + ' ' + JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Lembaran "Mahu ke mana?" dalam landskap: separuh lebar (peta kelihatan di sebelah) dan tidak melebihi skrin walaupun teks Besar (rakaman pemilik 2 Dis 2026).
for (const file of FILES) test(`${file}: landskap: lembaran utama tidak memenuhi skrin (separuh lebar, tidak melebihi tinggi)`, async () => {
  const { page, errors, close } = await open(file, { viewport: { width: 844, height: 360 } });
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      document.body.classList.add('big-text');
      savePlaces({ home: null, work: null, favs: [], recent: Array.from({ length: 8 }, (_, i) => ({ title: 'Tempat ' + i, sub: 'Alamat ' + i, lat: 3 + i / 100, lng: 101.7 })) });
      await w(400);
      const b = document.getElementById('home').getBoundingClientRect(), sp = document.getElementById('speedo').getBoundingClientRect();
      return { top: Math.round(b.top), width: Math.round(b.width), right: Math.round(b.right), speedoTop: Math.round(sp.top), speedoLeft: Math.round(sp.left), vw: innerWidth, vh: innerHeight };
    });
    assert.ok(r.top >= 0, 'melebihi skrin: ' + JSON.stringify(r));
    assert.ok(r.width <= r.vw * 0.6, 'terlalu lebar: ' + JSON.stringify(r));
    assert.ok(r.speedoTop >= 0 && r.speedoLeft >= r.right, 'meter laju terpotong/bertindih: ' + JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Panel pilihan laluan dalam landskap: separuh lebar dan laluan dipadankan ke sebelah kanan panel (rakaman pemilik 2 Dis 2026: laluan tidak kelihatan).
for (const file of FILES) test(`${file}: landskap: panel pilihan laluan separuh lebar dan peta dipadankan ke sebelah kanan panel`, async () => {
  const { page, errors, close } = await open(file, { viewport: { width: 844, height: 360 } });
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      document.body.classList.add('big-text');
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      const fits = []; const orig = map.fitBounds.bind(map); map.fitBounds = (bd, op) => { fits.push(op); return orig(bd, op); };
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(600);
      const p = document.getElementById('panel').getBoundingClientRect(), last = fits[fits.length - 1] || {}, go = document.querySelector('#panel .route-foot .btn-accent').getBoundingClientRect(), list = document.querySelector('#panel .route-list');
      return { listH: Math.round(list.getBoundingClientRect().height), listScroll: list.scrollHeight, goTop: Math.round(go.top), goBottom: Math.round(go.bottom), vh: innerHeight, mode: document.body.dataset.mode, panelTop: Math.round(p.top), panelWidth: Math.round(p.width), panelRight: Math.round(p.right), vw: innerWidth, padLeft: (last.paddingTopLeft || [])[0] };
    });
    assert.strictEqual(r.mode, 'route', JSON.stringify(r));
    assert.ok(r.panelTop >= 0 && r.panelWidth <= r.vw * 0.6, 'panel terlalu besar: ' + JSON.stringify(r));
    assert.ok(r.listH >= r.listScroll - 4, 'kad laluan terpotong (perlu digulung): ' + JSON.stringify(r));
    assert.ok(r.goTop >= 0 && r.goBottom <= r.vh, 'butang Mula terpotong: ' + JSON.stringify(r));
    assert.ok(r.padLeft >= r.panelRight, 'padanan peta tidak beri ruang di kanan panel: ' + JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Landskap + teks Besar (zoom 1.18): panel navigasi melebar, meter laju tidak boleh tertutup di belakangnya (rakaman pemilik 1 Dis 2026).
for (const file of FILES) test(`${file}: landskap + teks Besar: meter laju tidak bertindih dengan panel navigasi`, async () => {
  const { page, errors, close } = await open(file, { viewport: { width: 926, height: 428 } });
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 5, t: Date.now() }); await w(50);
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(400);
      document.body.classList.add('big-text'); startNav(); await w(800);
      const b = id => document.getElementById(id).getBoundingClientRect();
      return { panelRight: Math.round(b('panel').right), speedoLeft: Math.round(b('speedo').left) };
    });
    assert.ok(r.speedoLeft >= r.panelRight, JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: 👍 baharu pada laporan anda → ucapan terima kasih sekali`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      store.set('jk_upseen', '2');
      window.__override = { getProfile: () => ({ points: 30, reports: 2, upReceived: 5, joined: Date.now() }) };
      await loadProfile(); await w(50);
      const first = $('toast').textContent;
      $('toast').textContent = '';
      await loadProfile(); await w(50);
      return { first, second: $('toast').textContent, seen: store.get('jk_upseen') };
    });
    assert.match(r.first, /3 pemandu berterima kasih atas laporan anda \(\+15 mata\)/);
    assert.ok(!/berterima kasih/.test(r.second));
    assert.strictEqual(r.seen, '5');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: halaman "Tambah ke skrin utama" ada butang ke halaman ikon (GitHub Pages)`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      openSet('homescreen');
      const a = document.getElementById('hsInstall');
      return { href: a ? a.href : '', target: a ? a.target : '', text: document.body.innerText };
    });
    assert.strictEqual(r.href, 'https://s-k84.github.io/JOMROUTE/#pasang');
    assert.strictEqual(r.target, '_top');
    assert.match(r.text, /guna Chrome/);
    assert.doesNotMatch(r.text, /iPhone · Safari/);
    // Langkah "Kongsi → Tambah ke Skrin Utama" tidak dipapar dalam aplikasi: jika diikut di sini, ikon jadi huruf "J"
    assert.doesNotMatch(r.text, /Pilih Tambah ke Skrin Utama/);
    assert.match(r.text, /Tekan butang biru dahulu/);
    assert.match(r.text, /ikon jadi huruf “J”/);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: pulang ke Rumah dalam waktu solat → kad "Beritahu keluarga" dahulu, kemudian kad solat`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.open = () => {};
      S.prayerRemind = true;
      const p = places(); p.home = { title: 'Rumah', lat: 3.2, lng: 101.7 }; savePlaces(p);
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      // Waktu Asar SEKARANG (seperti pemilik: 16:03), bukan bergantung pada jam CI.
      const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
      const now = new Date(), t = {}; PRAYERS.forEach(([k]) => { t[k] = new Date(now.getTime() + 864e5); }); t.asar = now;
      state.prayerCache = { day, lat: 3.1, lng: 101.7, t }; state.prayerSaid = new Set();
      planRoute({ title: 'Rumah', lat: 3.2, lng: 101.7 }); await w(300); startNav(); await w(100);
      const first = $('askText').textContent; $('askNo').click();
      onNavTick(); await w(50);
      return { first, second: $('askText').textContent, shown: $('askCard').style.display };
    });
    assert.strictEqual(r.first, 'Beritahu keluarga?');
    assert.strictEqual(r.second, 'Waktu Asar');
    assert.strictEqual(r.shown, 'block');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: kad lain sedang dipapar semasa mula ke Rumah → "Beritahu keluarga" menunggu giliran`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      S.prayerRemind = false;
      const p = places(); p.home = { title: 'Rumah', lat: 3.2, lng: 101.7 }; savePlaces(p);
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Rumah', lat: 3.2, lng: 101.7 }); await w(300);
      showAsk({ icon: 'ℹ️', text: 'Kad lain', yes: 'Ya', no: 'Tidak', ms: 60000 });
      startNav(); await w(100);
      const during = $('askText').textContent; $('askNo').click();
      onNavTick(); await w(50);
      return { during, after: $('askText').textContent };
    });
    assert.strictEqual(r.during, 'Kad lain');
    assert.strictEqual(r.after, 'Beritahu keluarga?');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: cadangan perjalanan — petang hari kerja "Pulang ke rumah?" → terus navigasi; sekali sehari; tiada pada hujung minggu`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      const realNow = Date.now;
      const at = iso => { const t = Date.parse(iso); Date.now = () => t; };
      try {
        const p = places(); p.home = { title: 'Rumah', lat: 3.2, lng: 101.7 }; p.work = { title: 'Kerja', lat: 3.0, lng: 101.6 }; savePlaces(p);
        S.prayerRemind = false; S.tripSuggest = true; state.manualLoc = false;
        const kinds = ['2026-11-05T09:30:00Z', '2026-11-05T00:30:00Z', '2026-11-05T05:00:00Z', '2026-11-07T09:30:00Z']
          .map(t => tripSuggestion(Date.parse(t)));                         // Khamis 17:30, Khamis 08:30, Khamis 13:00, Sabtu 17:30
        at('2026-11-07T09:30:00Z'); setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
        const weekend = $('askCard').style.display;
        at('2026-11-05T09:30:00Z'); setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
        const text = $('askText').textContent;
        Date.now = realNow;
        $('askYes').click(); await w(400);
        const nav = { navigating: state.navigating, dest: state.dest && state.dest.title };
        cancelRoute(); hideAsk(); await w(50);
        at('2026-11-05T10:00:00Z'); setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
        const again = $('askCard').style.display, mode = document.body.dataset.mode;
        store.del('jk_trip'); setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
        const nextDay = $('askText').textContent;                            // tanpa rekod "sudah ditanya" → ditanya lagi
        return { kinds, weekend, text, nav, again, mode, nextDay };
      } finally { Date.now = realNow; }
    });
    assert.deepStrictEqual(r.kinds, ['home', 'work', null, null]);
    assert.notStrictEqual(r.weekend, 'block');
    assert.strictEqual(r.text, 'Pulang ke rumah?');
    assert.deepStrictEqual(r.nav, { navigating: true, dest: 'Rumah' });
    assert.strictEqual(r.mode, 'idle');
    assert.notStrictEqual(r.again, 'block');                                // sekali sehari sahaja
    assert.strictEqual(r.nextDay, 'Pulang ke rumah?');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: jubin peta disimpan dalam telefon — selepas muat semula, kawasan sama tidak dimuat turun lagi`, async () => {
  const { page, errors, tiles, close } = await open(file, null, { tiles: true });
  try {
    await page.waitForFunction(async () => (await (await caches.open('jk-tiles-v1')).keys()).length >= 4, null, { timeout: 15000 });
    await page.waitForTimeout(500);
    const first = new Set(tiles.requests);
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true, null, { timeout: 15000 });
    await page.waitForFunction(() => tileStat.hit >= 4, null, { timeout: 15000 });
    await page.waitForTimeout(500);
    const again = tiles.requests.slice(first.size).filter(u => first.has(u));
    const blobs = await page.evaluate(() => [...document.querySelectorAll('.leaflet-tile')].filter(i => i.src.startsWith('blob:')).length);
    assert.deepStrictEqual(again, [], 'jubin yang sudah disimpan dimuat turun semula');
    assert.ok(blobs >= 4, 'jubin tidak dipapar dari simpanan telefon');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});


for (const file of FILES) test(`${file}: peta malam tidak lagi guna CARTO (perlu kunci API) & jubin CARTO lama dibuang dari telefon`, async () => {
  const { page, errors, tiles, close } = await open(file, null, { tiles: true });
  try {
    await page.evaluate(async () => {
      const c = await caches.open('jk-tiles-v1');
      await c.put('https:\/\/a.basemaps.cartocdn.com/dark_all/15/1/1@2x.png', new Response('x', { headers: { 'Content-Type': 'image/png' } }));
    });
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true, null, { timeout: 15000 });
    await page.evaluate(() => { S.dark = 'always'; applyTheme(); map.setView([3.2, 101.7], 15); });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(async () => ({
      carto: (await (await caches.open('jk-tiles-v1')).keys()).filter(k => /cartocdn/.test(k.url)).length,
      filter: getComputedStyle(document.querySelector('.leaflet-tile-pane')).filter }));
    assert.strictEqual(r.carto, 0, 'jubin CARTO lama masih disimpan');
    assert.ok(!tiles.requests.some(u => /cartocdn/.test(u)), 'masih memuat jubin CARTO');
    assert.match(r.filter, /brightness/);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: WhatsApp di telefon dibuka terus (whatsapp://, tiada tab kosong); wa.me hanya jika app tidak terbuka`, async () => {
  const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1';
  const { page, errors, close } = await open(file, { userAgent: ua });
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      const calls = []; window.open = (u, t) => { calls.push([u.split('?')[0], t]); };
      // 1) app WhatsApp dibuka → halaman tersembunyi → tiada wa.me
      openWhatsApp('hai');
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      await w(WA_FALLBACK_MS + 200);
      const opened = calls.splice(0);
      // 2) app tidak terbuka (halaman kekal kelihatan) → wa.me sebagai sandaran
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      openWhatsApp('hai');
      await w(WA_FALLBACK_MS + 200);
      return { opened, fallback: calls };
    });
    assert.deepStrictEqual(r.opened, [['whatsapp://send', '_top']]);
    assert.deepStrictEqual(r.fallback, [['whatsapp://send', '_top'], ['https://wa.me/', '_blank']]);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: setiap destinasi yang dinavigasi masuk "Terkini" (bukan Rumah) & "Terkini" dipulihkan dari server`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      S.prayerRemind = false;
      const p = places(); p.home = { title: 'Rumah', lat: 3.2, lng: 101.7 }; p.recent = []; savePlaces(p);
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      // Destinasi BUKAN dari carian (cth. tekan lama / pautan) → kini tetap dicatat
      planRoute({ title: 'Kedai Ujian', sub: 'Kuantan', lat: 3.15, lng: 101.7 }); await w(300); startNav(); await w(100);
      cancelRoute(); hideAsk(); await w(50);
      planRoute({ title: 'Rumah', lat: 3.2, lng: 101.7 }); await w(300); startNav(); await w(100);
      cancelRoute(); hideAsk(); await w(50);
      const afterNav = places().recent.map(x => x.title);
      const listText = $('recentList').textContent;
      // Telefon kehilangan storan → server memulangkan "Terkini"
      const q = places(); q.recent = []; savePlaces(q);
      applyPrefs({ t: Date.now(), settings: {}, places: { home: q.home, work: null, favs: [], recent: [{ title: 'Dari Server', sub: '', lat: 3.3, lng: 101.8 }] } });
      return { afterNav, listText, restored: places().recent.map(x => x.title), built: buildPrefs().places.recent.length };
    });
    assert.deepStrictEqual(r.afterNav, ['Kedai Ujian']);
    assert.match(r.listText, /Kedai Ujian/);
    assert.deepStrictEqual(r.restored, ['Dari Server']);
    assert.strictEqual(r.built, 1);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of ['Index.html', 'IndexUji.html']) {
  test(`${file}: kamera AES diberi amaran walaupun dilapor dari arah bertentangan; laporan lain arah bertentangan senyap`, async () => {
    const { page, errors, close } = await open(file);
    try {
      const r = await page.evaluate(async () => {
        const w = ms => new Promise(r => setTimeout(r, ms));
        const said = []; window.speechSynthesis && (window.speechSynthesis.speak = u => said.push(u.text));
        S.alertTypes = Object.keys(TYPES); state.manualLoc = false; state.alerted = new Set();
        // Memandu ke utara (heading 0); laporan 300 m di hadapan, dilapor oleh pemandu arah selatan (heading 180)
        state.reports = [
          { id: 'cam-x', type: 'KAMERA', lat: 3.1027, lng: 101.7, heading: 180, name: 'A', up: 1, down: 0, time: Date.now() },
          { id: 'pol-x', type: 'POLIS', lat: 3.1027, lng: 101.7001, heading: 180, name: 'B', up: 1, down: 0, time: Date.now() }];
        setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 25, t: Date.now() }); await w(50);
        checkHazards(); await w(50);
        return { alerted: [...state.alerted] };
      });
      assert.ok(r.alerted.includes('cam-x'), 'kamera AES arah bertentangan tidak diberi amaran');
      assert.ok(!r.alerted.includes('pol-x'), 'laporan polis arah bertentangan diberi amaran');
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

for (const file of ['Index.html', 'IndexUji.html']) {
  test(`${file}: kad lokasi muncul sebelum pertanyaan lokasi telefon; GPS hanya bermula selepas pengguna tekan Benarkan`, async () => {
    const { page, errors, close } = await open(file, null, { geoPerm: 'prompt' });
    try {
      await page.evaluate(() => {
        window.__geoCalls = 0;
        const w = navigator.geolocation.watchPosition.bind(navigator.geolocation);
        navigator.geolocation.watchPosition = (a, b, c) => { window.__geoCalls++; return w(a, b, c); };
      });
      await page.waitForSelector('#locModal', { state: 'visible' });
      assert.strictEqual(await page.textContent('#locTitle'), 'Benarkan lokasi');
      assert.strictEqual(await page.evaluate(() => window.__geoCalls), 0, 'GPS dimulakan sebelum pengguna setuju');
      await page.click('#locGo');
      await page.waitForSelector('#locModal', { state: 'hidden' });
      assert.ok(await page.evaluate(() => window.__geoCalls) >= 1, 'GPS tidak bermula selepas tekan Benarkan');
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

// Saluran uji (2026.12.02-f): Chrome iPhone melaporkan "prompt" setiap kali app dibuka walaupun lokasi sudah dibenarkan,
// jadi kad "Benarkan lokasi" muncul berulang. Selepas satu kedudukan GPS pernah diterima, kad tidak dipaparkan lagi.
test('IndexUji.html: selepas kedudukan GPS pernah diterima, kad lokasi tidak muncul lagi walaupun pelayar melapor "prompt"', async () => {
  const { page, errors, close } = await open('IndexUji.html', null, { geoPerm: 'prompt' });
  try {
    // GPS berfungsi (tidak gagal dengan kod 1 seperti pelayar ujian tanpa kebenaran): watchPosition tidak melakukan apa-apa
    await page.addInitScript(() => { navigator.geolocation.watchPosition = () => 1; });
    await page.reload();
    await page.waitForSelector('#locModal', { state: 'visible' });
    await page.click('#locGo');
    await page.waitForSelector('#locModal', { state: 'hidden' });
    await page.evaluate(() => onFix({ coords: { latitude: 3.1, longitude: 101.7, accuracy: 10, speed: null, heading: null }, timestamp: Date.now() }));
    await page.reload();
    await page.waitForTimeout(2500);   // initGeo menunggu sehingga 2 s untuk jawapan Permissions API
    assert.ok(!(await page.isVisible('#locModal')), 'kad lokasi muncul semula selepas GPS pernah berjaya');
    assert.ok(await page.evaluate(() => geoReady), 'GPS tidak bermula tanpa kad');
    const diag = await page.evaluate(() => (typeof geoDiagText === 'function' ? geoDiagText() : 'TIADA geoDiagText'));
    assert.match(diag, /kebenaran=prompt/, diag);
    assert.match(diag, /bendera semasa buka=ya/, diag);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Bukti telefon (2 Dis 2026 17:03): "bendera semasa buka=tiada" pada buka kedua walaupun storan boleh ditulis, jadi storan tempatan
// tidak kekal antara buka. Bendera dipulihkan daripada server (tetapan) sebelum kad lokasi diputuskan.
test('IndexUji.html: storan tempatan kosong tetapi server mencatat lokasi pernah dibenarkan (geoOk): kad lokasi tidak muncul', async () => {
  const { page, errors, close } = await open('IndexUji.html', null, { geoPerm: 'prompt' });
  try {
    await page.addInitScript(() => {
      navigator.geolocation.watchPosition = () => 1;
      window.__override = { loadPrefs: () => ({ t: 5, name: 'Ali', settings: {}, geoOk: true }) };
    });
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(3500);
    assert.ok(!(await page.isVisible('#locModal')), 'kad lokasi muncul walaupun server mencatat lokasi pernah dibenarkan');
    assert.ok(await page.evaluate(() => geoReady), 'GPS tidak bermula');
    assert.strictEqual(await page.evaluate(() => store.get('jk_geook')), '1');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Bukti telefon (2 Dis 2026 17:29, -h): kad masih muncul. getSession + loadPrefs ialah dua panggilan Apps Script berturutan (beberapa saat),
// jadi tempoh tunggu tetapan mesti melebihi kelewatan sebenar (dahulu 2.5 s, tamat sebelum tetapan sampai).
test('IndexUji.html: panggilan server perlahan (2 x 2 s): kad lokasi masih tidak muncul bila server mencatat lokasi pernah dibenarkan', async () => {
  const { page, errors, close } = await open('IndexUji.html', null, { geoPerm: 'prompt' });
  try {
    await page.addInitScript(() => {
      window.__lat = 2000;
      navigator.geolocation.watchPosition = () => 1;
      window.__override = { loadPrefs: () => ({ t: 5, name: 'Ali', settings: {}, geoOk: true }) };
    });
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(7000);
    assert.ok(!(await page.isVisible('#locModal')), 'kad lokasi muncul walaupun server mencatat lokasi pernah dibenarkan (server perlahan)');
    assert.ok(await page.evaluate(() => geoReady), 'GPS tidak bermula');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test('IndexUji.html: menekan "Benarkan lokasi" sahaja (tanpa bacaan GPS sempat tiba) sudah cukup supaya kad tidak muncul pada buka seterusnya', async () => {
  const { page, errors, close } = await open('IndexUji.html', null, { geoPerm: 'prompt' });
  try {
    await page.addInitScript(() => { navigator.geolocation.watchPosition = () => 1; });
    await page.reload();
    await page.waitForSelector('#locModal', { state: 'visible' });
    await page.click('#locGo');
    await page.reload();
    await page.waitForTimeout(2500);
    assert.ok(!(await page.isVisible('#locModal')), 'kad muncul semula walaupun pengguna sudah menekan Benarkan');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of ['Index.html', 'IndexUji.html']) {
  test(`${file}: lokasi disekat → kad langkah tetapan; lokasi sudah dibenarkan → tiada kad`, async () => {
    let t = await open(file, null, { geoPerm: 'denied' });
    try {
      await t.page.waitForSelector('#locModal', { state: 'visible' });
      assert.strictEqual(await t.page.textContent('#locTitle'), 'Lokasi disekat');
      assert.ok(await t.page.isVisible('#locDenied'));
      await t.page.click('#locManual');
      await t.page.waitForSelector('#locModal', { state: 'hidden' });
      assert.ok(await t.page.evaluate(() => state.manualLoc), 'pilihan peta tidak menetapkan lokasi manual');
      assert.deepStrictEqual(t.errors, []);
    } finally { await t.close(); }
    t = await open(file);
    try {
      await t.page.waitForTimeout(500);
      assert.ok(!(await t.page.isVisible('#locModal')), 'kad lokasi muncul walaupun lokasi sudah dibenarkan');
    } finally { await t.close(); }
  });
}

for (const file of ['Index.html', 'IndexUji.html']) {
  test(`${file}: kad lokasi ditutup sendiri bila pengguna membenarkan lokasi dari tempat lain`, async () => {
    const { page, errors, close } = await open(file, null, { geoPerm: 'prompt' });
    try {
      await page.waitForSelector('#locModal', { state: 'visible' });
      await page.evaluate(() => window.__setGeoPerm('granted'));
      await page.waitForSelector('#locModal', { state: 'hidden' });
      assert.ok(await page.evaluate(() => geoReady));
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

for (const file of ['Index.html', 'IndexUji.html']) {
test(`${file}: lampu isyarat OSM dilukis di atas laluan (bukan yang jauh), dua lorong bersebelahan jadi satu, dan dibuang bila navigasi tamat`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      const line = (a, b, n) => Array.from({ length: n }, (_, i) => ({ lat: a[0] + (b[0] - a[0]) * i / (n - 1), lon: a[1] + (b[1] - a[1]) * i / (n - 1) }));
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => ({ elements: [
        { type: 'way', tags: { highway: 'primary', maxspeed: '90' }, geometry: line([3.1, 101.7], [3.2, 101.7], 11) },
        { type: 'node', id: 11, lat: 3.12, lon: 101.70003, tags: { highway: 'traffic_signals' } },
        { type: 'node', id: 12, lat: 3.12, lon: 101.70012, tags: { highway: 'traffic_signals' } },   // lorong sebelah (~13 m)
        { type: 'node', id: 13, lat: 3.14, lon: 101.7005, tags: { highway: 'traffic_signals' } },    // ~55 m dari laluan: bukan di laluan
        { type: 'node', id: 14, lat: 3.16, lon: 101.70002, tags: { highway: 'traffic_signals' } }] }) });
      S.speedLimit = -1;
      window.__toasts = []; const t0 = window.toast; window.toast = (m, ...a) => { __toasts.push(m); return t0(m, ...a); };
    });
    await startNav(page);
    await drive(page, 90, 30);
    const r = await page.evaluate(() => ({ ids: (state.sigs || []).map(x => x.id), drawn: document.querySelectorAll('.sig').length,
      layers: sigLayer.getLayers().length }));
    assert.deepStrictEqual(r.ids, ['sig-11', 'sig-14']);
    assert.ok(r.drawn >= 1 && r.drawn === r.layers, `lampu dilukis: ${r.drawn}, lapisan: ${r.layers}`);
    await page.evaluate(() => cancelRoute());
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.sig').length), 0);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test(`${file}: lampu isyarat & kamera dibaca dari fail statik walaupun semua pelayan Overpass gagal`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.fetch = u => (/titik\.json/.test(String(u))
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ v: 1, c: [[3.13, 101.70001, 31]],
          s: [[3.12, 101.70003, 11], [3.16, 101.70002, 14], [3.14, 101.7005, 13]] }) })
        : Promise.resolve({ ok: false, status: 504 }));
      S.speedLimit = -1;
    });
    await startNav(page);
    await page.waitForFunction(() => (state.sigs || []).length === 2, null, { timeout: 20000 });
    assert.deepStrictEqual(await page.evaluate(() => [state.sigs.map(x => x.id), state.cams.map(x => x.id)]),
      [['sig-11', 'sig-14'], ['cam-31']]);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test(`${file}: lampu isyarat & kamera dimuat walaupun pertanyaan jalan ber-had laju gagal (dua pertanyaan berasingan)`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.fetch = (u, o) => (/maxspeed/.test(decodeURIComponent(String(o && o.body)))
        ? Promise.resolve({ ok: false, status: 504 })
        : Promise.resolve({ ok: true, status: 200, json: async () => ({ elements: [
          { type: 'node', id: 11, lat: 3.12, lon: 101.70003, tags: { highway: 'traffic_signals' } },
          { type: 'node', id: 14, lat: 3.16, lon: 101.70002, tags: { highway: 'traffic_signals' } }] }) }));
      S.speedLimit = -1;
    });
    await startNav(page);
    await page.waitForFunction(() => (state.sigs || []).length === 2, null, { timeout: 20000 });
    assert.deepStrictEqual(await page.evaluate(() => state.sigs.map(x => x.id)), ['sig-11', 'sig-14']);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

for (const file of FILES) {
  test(`${file}: menu ☰ — pemilik nampak tarikh & bilangan data titik, pengguna biasa tidak; English diterjemah`, async () => {
    const { page, errors, close } = await open(file);
    try {
      await page.evaluate(() => {
        window.fetch = u => (/titik\.json/.test(String(u))
          ? Promise.resolve({ ok: true, status: 200, json: async () => ({ v: 1, t: '2026-11-13', c: [[3, 101, 1], [3, 102, 2]], s: [[3, 101, 3]] }) })
          : Promise.resolve({ ok: false, status: 504 }));
        state.isOwner = true; renderDrawer();
      });
      await page.waitForFunction(() => /Data titik: 2026-11-13 · 2 kamera, 1 lampu isyarat/.test(($('titikInfo') || {}).textContent || ''), null, { timeout: 5000 });
      await page.evaluate(() => { setVoiceLang('en'); renderDrawer(); });
      await page.waitForFunction(() => /Point data: 2026-11-13 · 2 cameras, 1 traffic lights/.test(($('titikInfo') || {}).textContent || ''), null, { timeout: 5000 });
      const other = await page.evaluate(() => { state.isOwner = false; renderDrawer(); return !!$('titikInfo'); });
      assert.strictEqual(other, false);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

for (const file of ['Index.html', 'IndexUji.html']) {
test(`${file}: had laju jalan dibaca dari fail statik kawasan walaupun semua pelayan Overpass gagal`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      const json = o => Promise.resolve({ ok: true, status: 200, json: async () => o });
      const line = (a, b, n) => Array.from({ length: n }, (_, i) => [a[0] + (b[0] - a[0]) * i / (n - 1), a[1] + (b[1] - a[1]) * i / (n - 1)]).flat();
      window.__hadCalls = [];
      window.fetch = u => {
        u = String(u);
        if (/titik\.json/.test(u)) return json({ v: 1, c: [], s: [] });
        if (/data\/had\//.test(u)) {
          window.__hadCalls.push(u.split('/').pop());
          if (/indeks\.json/.test(u)) return json({ v: 1, k: ['12_406', '9_999'] });
          if (/12_406\.json/.test(u)) return json({ v: 1, w: [[90, line([3.1, 101.7], [3.2, 101.7], 11)], [50, [4.9, 100.1, 4.95, 100.1]]] });
        }
        return Promise.resolve({ ok: false, status: 504 });    // Overpass gagal
      };
      S.speedLimit = -1;
    });
    await startNav(page);
    await page.waitForFunction(() => (state.slInt || []).length >= 1, null, { timeout: 20000 });
    assert.strictEqual(await page.evaluate(() => state.slInt[0].v), 90);
    const calls = await page.evaluate(() => __hadCalls);
    assert.ok(calls.includes('indeks.json') && calls.includes('12_406.json'), calls.join());
    assert.ok(!calls.includes('9_999.json'), 'kawasan di luar laluan tidak sepatutnya dimuat');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

for (const file of ['Index.html', 'IndexUji.html']) {
test(`${file}: menu ☰ — pemilik nampak tarikh & bilangan kawasan data had laju; English diterjemah; pengguna biasa tidak`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.fetch = u => (/had\/indeks\.json/.test(String(u))
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ v: 1, t: '2026-11-14', k: ['12_406', '12_407', '13_406'] }) })
        : /poi\/indeks\.json/.test(String(u))
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ v: 1, t: '2026-11-14', k: { fuel: ['12_406', '12_407'], food: ['12_406'] } }) })
        : Promise.resolve({ ok: false, status: 404 }));
      state.isOwner = true; renderDrawer();
    });
    await page.waitForFunction(() => /Data had laju: 2026-11-14 · 3 kawasan/.test(($('hadInfo') || {}).textContent || ''), null, { timeout: 5000 });
    await page.waitForFunction(() => /Data tempat: 2026-11-14 · 3 kawasan/.test(($('poiInfo') || {}).textContent || ''), null, { timeout: 5000 });
    await page.evaluate(() => { setVoiceLang('en'); renderDrawer(); });
    await page.waitForFunction(() => /Speed limit data: 2026-11-14 · 3 areas/.test(($('hadInfo') || {}).textContent || ''), null, { timeout: 5000 });
    await page.waitForFunction(() => /Places data: 2026-11-14 · 3 areas/.test(($('poiInfo') || {}).textContent || ''), null, { timeout: 5000 });
    assert.strictEqual(await page.evaluate(() => { state.isOwner = false; renderDrawer(); return !!$('hadInfo'); }), false);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

for (const file of ['Index.html', 'IndexUji.html']) {
test(`${file}: cari sepanjang laluan & berdekatan dari fail statik walaupun server & Overpass gagal`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await startNav(page);
    const r = await page.evaluate(async () => {
      const json = o => Promise.resolve({ ok: true, status: 200, json: async () => o });
      window.__urls = [];
      window.__override = { alongRoute: () => { throw new Error('server gagal'); }, nearbyPlaces: () => { throw new Error('server gagal'); } };
      window.fetch = u => {
        u = String(u); __urls.push(u.replace(/^.*data\/poi\//, ''));
        if (/poi\/indeks\.json/.test(u)) return json({ v: 1, t: '2026-11-14', k: { fuel: ['12_406', '9_999'], atm: ['12_406'] } });
        if (/poi\/fuel\/12_406\.json/.test(u)) return json({ v: 1, p: [[3.15, 101.7001, 'Petronas Statik', 'Petronas · Jalan A'], [4.9, 100.1, 'Jauh', '']] });
        if (/poi\/atm\/12_406\.json/.test(u)) return json({ v: 1, p: [[3.1, 101.7, 'ATM Statik', '']] });
        return Promise.resolve({ ok: false, status: 504 });      // Overpass dll. gagal
      };
      searchAlong('fuel');
      for (let i = 0; i < 100 && !/Petronas Statik/.test($('alongList').textContent); i++) await new Promise(r => setTimeout(r, 50));
      const along = $('alongList').textContent;
      document.querySelector('#searchSheet') && $('searchSheet').classList.add('open');
      nearbySearch('atm');
      for (let i = 0; i < 100 && !/ATM Statik/.test($('searchBody').textContent); i++) await new Promise(r => setTimeout(r, 50));
      return { along, near: $('searchBody').textContent, urls: __urls };
    });
    assert.match(r.along, /Petronas Statik/);
    assert.ok(!/Jauh/.test(r.along));
    assert.match(r.near, /ATM Statik/);
    assert.ok(r.urls.includes('indeks.json') && r.urls.includes('fuel/12_406.json'), r.urls.join());
    assert.ok(!r.urls.includes('fuel/9_999.json'), 'kawasan di luar laluan tidak sepatutnya dimuat');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

for (const file of ['Index.html', 'IndexUji.html']) {
test(`${file}: fail had laju & semua kategori tempat di sepanjang laluan dimuat awal bila navigasi bermula (tanpa carian)`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      const json = o => Promise.resolve({ ok: true, status: 200, json: async () => o });
      window.__urls = [];
      window.fetch = u => {
        u = String(u);
        if (/data\/(had|poi)\//.test(u)) __urls.push(u.replace(/^.*data\//, ''));
        if (/had\/indeks\.json/.test(u)) return json({ v: 1, k: ['12_406', '9_999'] });
        if (/poi\/indeks\.json/.test(u)) return json({ v: 1, k: { fuel: ['12_406'], food: ['12_406', '9_999'], atm: ['9_999'] } });
        if (/had\/12_406\.json/.test(u)) return json({ v: 1, w: [] });
        if (/poi\/(fuel|food)\/12_406\.json/.test(u)) return json({ v: 1, p: [] });
        return Promise.resolve({ ok: false, status: 404 });
      };
      S.speedLimit = -1;
    });
    await startNav(page);
    await page.waitForFunction(() => __urls.includes('poi/food/12_406.json'), null, { timeout: 15000 });
    const urls = await page.evaluate(() => __urls);
    ['had/12_406.json', 'poi/fuel/12_406.json', 'poi/food/12_406.json'].forEach(u => assert.ok(urls.includes(u), u + ' | ' + urls.join()));
    assert.ok(!urls.some(u => /9_999\.json/.test(u)), 'kawasan di luar laluan tidak sepatutnya dimuat');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

for (const file of ['Index.html', 'IndexUji.html']) {
test(`${file}: cari sepanjang laluan berfungsi TANPA liputan selepas muat awal (kes mod kapal terbang)`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      const json = o => Promise.resolve({ ok: true, status: 200, json: async () => o });
      window.fetch = u => {
        u = String(u);
        if (/had\/indeks\.json/.test(u)) return json({ v: 1, k: [] });
        if (/poi\/indeks\.json/.test(u)) return json({ v: 1, k: { fuel: ['12_406'], food: ['12_406'] } });
        if (/poi\/(fuel|food)\/12_406\.json/.test(u)) return json({ v: 1, p: [[3.15, 101.7001, 'Petronas Muat Awal', '']] });
        return Promise.resolve({ ok: false, status: 404 });
      };
    });
    await startNav(page);
    await page.waitForFunction(() => poiOk >= 2, null, { timeout: 15000 });      // muat awal selesai
    const text = await page.evaluate(async () => {
      window.fetch = () => Promise.reject(new TypeError('Failed to fetch'));       // mod kapal terbang
      window.__override = { alongRoute: () => { throw new Error('Failed to fetch'); } };
      searchAlong('fuel');
      for (let i = 0; i < 100 && !/Petronas Muat Awal|Tiada liputan/.test($('alongList').textContent); i++) await new Promise(r => setTimeout(r, 50));
      return $('alongList').textContent;
    });
    assert.match(text, /Petronas Muat Awal/);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

for (const file of ['Index.html', 'IndexUji.html']) {
test(`${file}: amaran suara "melebihi had laju" tidak serta-merta, sekali sahaja (bukan setiap minit); had laju tidak disebut serta-merta`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__said = []; window.speak = t => __said.push(t);
      const line = (a, b, n) => Array.from({ length: n }, (_, i) => ({ lat: a[0] + (b[0] - a[0]) * i / (n - 1), lon: a[1] + (b[1] - a[1]) * i / (n - 1) }));
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => ({ elements: [
        { type: 'way', tags: { highway: 'primary', maxspeed: '90' }, geometry: line([3.1, 101.7], [3.2, 101.7], 11) }] }) });
      S.speedLimit = -1;
    });
    await startNav(page);
    await drive(page, 40, 100);                 // 100 km/j > 90 + 3, tetapi baru beberapa ms sebenar
    const said = () => page.evaluate(() => __said.filter(x => /melebihi/.test(x)).length);
    assert.strictEqual(await said(), 0, 'amaran terlalu awal');
    assert.strictEqual(await page.evaluate(() => $('speedSign').textContent), '90');
    assert.strictEqual(await page.evaluate(() => __said.filter(x => /Had laju/.test(x)).length), 0, 'had laju disebut sebelum kekal 6 s');
    await page.evaluate(() => { state.overSince = Date.now() - 9000; state.limSince = Date.now() - 7000; });   // simulasi: melebihi 9 s, had kekal 7 s
    await drive(page, 3, 100);
    assert.strictEqual(await said(), 1);
    assert.strictEqual(await page.evaluate(() => __said.filter(x => /Had laju/.test(x)).length), 1);
    await page.evaluate(() => { state.speedWarnAt = Date.now() - 61000; });     // lama: 60 s sudah cukup untuk ulang
    await drive(page, 5, 100);
    assert.strictEqual(await said(), 1, 'diulang selepas 61 s');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

// ---- Cadang kamera di sini (saluran uji sahaja dahulu): butang dalam helaian laporan + senarai semakan dalam panel pentadbir
for (const file of FILES) test(`${file}: "Cadang kamera di sini" menghantar lokasi semasa; pemilik nampak & boleh salin/buang cadangan`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__sent = [];
      window.__override = {
        suggestCamera: a => { __sent.push(a[1]); return { ok: true, merged: false }; },
        adminOverview: () => ({ activeUsers: 1, usersHour: 1, reports: 0, reportsDay: 0, shares: 0, byType: {}, quota: [], recent: [], banned: [],
          camSug: [{ id: 'abcdef12-0001', name: 'Ali', lat: 3.1, lng: 101.7, note: '', time: Date.now(), count: 2 }] }),
        adminResolveCamera: () => ({ ok: true })
      };
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() });
      openReport();
    });
    await page.click('#btnSuggestCam');
    await page.waitForFunction(() => window.__sent.length === 1);
    const sent = await page.evaluate(() => window.__sent[0]);
    assert.strictEqual(sent.lat, 3.1); assert.strictEqual(sent.lng, 101.7);
    await page.evaluate(() => { state.isOwner = true; openAdmin(); });
    await page.waitForFunction(() => /Cadangan kamera/.test($('adminBody').textContent) && /3\.10000, 101\.70000/.test($('adminBody').textContent));
    assert.match(await page.textContent('#adminBody'), /👥2/);
    await page.click('[data-adm="cdone"]');
    await page.click('[data-adm="cdone"]');   // tekan kedua mengesahkan ("Pasti?")
    await page.waitForFunction(() => __calls.indexOf('adminResolveCamera') >= 0);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Bahasa: storan kosong → jangan tunjuk BM dahulu sebelum bertukar ke English (saluran uji)
for (const file of FILES) test(`${file}: storan kosong — skrin ditutup sehingga bahasa dari server diketahui, kemudian English; dibuka juga jika server gagal`, async () => {
  const { page, errors, close } = await open(file);
  const spy = 'new MutationObserver(() => { if (document.getElementById("langWait")) { window.__sawWait = true; window.__waitText = document.getElementById("langWait").textContent; } }).observe(document, { childList: true, subtree: true });';
  try {
    // 1) server berjaya dengan English: penutup pernah wujud, kemudian dibuka dan teks sudah English
    await page.addInitScript(spy + 'localStorage.clear(); window.__override = { loadPrefs: () => ({ t: 1, name: "Ali", voice: "en", settings: {} }) };');
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true);
    await page.waitForFunction(() => !document.getElementById('langWait'), null, { timeout: 3000 });
    assert.strictEqual(await page.evaluate(() => window.__sawWait === true), true, 'skrin tidak ditutup');
    assert.strictEqual(await page.evaluate(() => window.__waitText), 'JomRoute');
    assert.strictEqual(await page.evaluate(() => document.getElementById('locTitle').textContent), 'Allow location');
    // 2) server gagal: skrin tetap dibuka (tidak tersekat)
    await page.addInitScript('localStorage.clear(); window.__override = { loadPrefs: () => { throw new Error("gagal"); } };');
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true);
    await page.waitForFunction(() => !document.getElementById('langWait'), null, { timeout: 6000 });
    // 3) storan ada bahasa: tiada penutup langsung
    await page.addInitScript('localStorage.setItem("jk_voice", "en"); window.__sawWait = false;');
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true);
    await page.waitForTimeout(300);
    assert.strictEqual(await page.evaluate(() => window.__sawWait === true), false);
  } finally { await close(); }
});

// ---- Storan kosong + server lambat (> 4 s): teka bahasa dari telefon, jangan tunjuk BM kepada pengguna English
for (const file of FILES) test(`${file}: storan kosong, server lambat — telefon English kekal English; telefon BM kekal BM`, async () => {
  for (const [lang, want] of [['en-US', 'Allow location'], ['ms-MY', 'Benarkan lokasi']]) {
    const { page, errors, close } = await open(file);
    try {
      await page.addInitScript(`localStorage.clear(); Object.defineProperty(navigator, "language", { get: () => "${lang}" }); window.__override = { loadPrefs: () => new Promise(() => {}) };`);
      await page.reload();
      await page.waitForFunction(() => window.__appStarted === true);
      await page.waitForFunction(() => !document.getElementById('langWait'), null, { timeout: 13000 });
      assert.strictEqual(await page.evaluate(() => document.getElementById('locTitle').textContent), want, lang);
    } finally { await close(); }
  }
});

// ---- Server menjawab selepas ~6 s (rakaman pemilik): penutup masih ada, kad lokasi tidak sempat terpapar cerah/BM
for (const file of FILES) test(`${file}: storan kosong, server jawab selepas 6 s — penutup kekal sehingga tetapan sampai`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.addInitScript('localStorage.clear(); window.__override = { loadPrefs: () => new Promise(r => setTimeout(() => r({ t: 1, name: "Ali", voice: "en", settings: { dark: "always" } }), 6000)) };');
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true);
    await page.waitForTimeout(5500);
    assert.strictEqual(await page.evaluate(() => !!document.getElementById('langWait')), true, 'penutup dibuka terlalu awal');
    await page.waitForFunction(() => !document.getElementById('langWait'), null, { timeout: 4000 });
    assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  } finally { await close(); }
});

// ---- Saiz teks Besar: kekal selepas storan dibuang (dari server) dan laci menu tidak menutup seluruh skrin
for (const file of FILES) test(`${file}: saiz teks Besar dari server dipakai bila storan kosong; laci ☰ meninggalkan ruang peta untuk ditutup`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.addInitScript('localStorage.clear(); window.__override = { loadPrefs: () => ({ t: 1, name: "Ali", voice: "en", settings: { textSize: "large" } }) };');
    await page.reload();
    await page.waitForFunction(() => window.__appStarted === true);
    await page.waitForFunction(() => document.body.classList.contains('big-text'), null, { timeout: 4000 });
    const gap = await page.evaluate(() => {
      openDrawer();
      const r = document.getElementById('drawerPane').getBoundingClientRect();
      return window.innerWidth - r.right;
    });
    assert.ok(gap > 20, 'laci menutup seluruh skrin, baki ' + gap);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Mesej WhatsApp mengikut bahasa tetapan (saluran uji)
for (const file of FILES) test(`${file}: mesej WhatsApp ikut bahasa tetapan (English / BM)`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const out = await page.evaluate(() => {
      const got = [];
      window.openWhatsApp = t => got.push(t);
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now(), acc: 12 });
      voiceLang = 'en'; sosShare(); shareMyLocation();
      voiceLang = 'ms'; sosShare();
      return got;
    });
    assert.match(out[0], /EMERGENCY — I need help/);
    assert.match(out[1], /I am here/);
    assert.doesNotMatch(out[0] + out[1], /KECEMASAN|Saya di sini|Buka dengan/);
    assert.match(out[2], /KECEMASAN — saya perlukan bantuan/);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Tekan lama pada peta → "Pergi ke sini": "Terkini" menyimpan nama jalan walaupun jawapannya lewat (saluran uji)
for (const file of FILES) test(`${file}: tekan lama → Pergi ke sini terus selepas itu — Terkini menyimpan nama jalan, bukan "Lokasi dipilih"`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__override = { whereAmI: () => ({ road: 'Jalan Ujian' }) };
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() });
      onLongPress({ lat: 3.2, lng: 101.7 });
      document.querySelector('[data-lp="go"]').click();   // sebelum jawapan server sampai
    });
    await page.waitForFunction(() => (places().recent || []).length > 0, null, { timeout: 5000 });
    assert.strictEqual(await page.evaluate(() => places().recent[0].title), 'Jalan Ujian');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Amaran cuaca menunggu kad soalan ("Beritahu keluarga?") hilang: tidak bertindih (saluran uji)
for (const file of FILES) test(`${file}: amaran ribut tidak muncul semasa kad soalan dipaparkan; muncul selepas kad hilang`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await startNav(page);
    const shown = await page.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      const hourly = { hourly: { time: [new Date(Date.now() - 3600e3).toISOString().slice(0, 16)], precipitation: [0], weather_code: [95] } };
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => [hourly, hourly, hourly, hourly] });
      const r = state.routes[state.selRoute];
      const reset = () => { state.rainAt = 0; state.rainSaid = null; state.rainBusy = false; state.rainRoute = null; $('toast').style.display = 'none'; };
      reset(); showAsk({ icon: '🏠', text: 'Soalan', sub: '', yes: 'Ya', no: 'Tidak', ms: 60000 });
      checkRain(r, 0); await w(300);
      const during = $('toast').style.display === 'block';
      hideAsk(); checkRain(r, 0); await w(300);
      return { during, after: $('toast').style.display === 'block' && /Ribut petir/.test($('toast').textContent) };
    });
    assert.strictEqual(shown.during, false, 'amaran bertindih dengan kad soalan');
    assert.strictEqual(shown.after, true, 'amaran tidak muncul selepas kad hilang');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Menu ☰: bahagian "Pemilik" di bawah, selepas Tetapan; pengguna biasa tidak nampak (saluran uji)
for (const file of FILES) test(`${file}: menu ☰ — Panel pentadbir dalam bahagian "Pemilik" selepas Tetapan; bukan pemilik tiada bahagian itu`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      state.isOwner = true; renderDrawer();
      const t = $('drawerPane').textContent, own = {
        label: t.indexOf('Pemilik'), settings: t.indexOf('Tetapan'), admin: t.indexOf('Panel pentadbir'), invite: t.indexOf('Kongsi JomRoute') };
      state.isOwner = false; renderDrawer();
      return { own, user: { label: $('drawerPane').textContent.indexOf('Pemilik'), admin: $('drawerPane').textContent.indexOf('Panel pentadbir') } };
    });
    assert.ok(r.own.settings > 0 && r.own.label > r.own.settings && r.own.admin > r.own.label, JSON.stringify(r.own));
    assert.ok(r.own.invite < r.own.settings, 'Kongsi JomRoute patut sebelum Tetapan');
    assert.deepStrictEqual(r.user, { label: -1, admin: -1 });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Menu ☰: ikon garisan (SVG) untuk semua baris kecuali SOS & Mood yang kekal emoji (saluran uji)
for (const file of FILES) test(`${file}: menu ☰ guna ikon garisan SVG; SOS dan Mood kekal emoji`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      state.isOwner = true; renderDrawer();
      const rows = [...document.querySelectorAll('#drawerPane .srow')].filter(x => x.querySelector('.sic'));
      return rows.map(x => ({ svg: !!x.querySelector('.sic svg'), txt: x.querySelector('.sic').textContent.trim() }));
    });
    assert.strictEqual(r.length, 13);
    assert.strictEqual(r.filter(x => x.svg).length, 11, JSON.stringify(r));
    assert.strictEqual(r.filter(x => !x.svg).length, 2);          // SOS dan Mood
    assert.ok(r.filter(x => !x.svg).some(x => x.txt === '🆘'));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Skrin tetapan: semua ikon baris guna SVG garisan, tiada emoji (saluran uji)
for (const file of FILES) test(`${file}: semua halaman tetapan guna ikon garisan SVG pada baris berikon`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const bad = await page.evaluate(() => {
      const out = [];
      Object.keys(PAGES).filter(k => !['repTypes', 'alertTypes', 'mood', 'audio'].includes(k)).forEach(k => {   // jenis laporan, mood & pautan audio kekal
        const box = document.createElement('div'); box.innerHTML = PAGES[k]().html;
        box.querySelectorAll('.sic').forEach(e => { if (!e.querySelector('svg')) out.push(k + ':' + e.textContent.trim()); });
      });
      return out;
    });
    assert.deepStrictEqual(bad, []);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Selepas melepasi kamera yang diamaran: kad "Kamera tadi masih ada?"; "Tiada" dihantar kepada pemilik (saluran uji)
for (const file of FILES) test(`${file}: kad "Kamera tadi masih ada?" selepas melepasi kamera; "Tiada" lapor ke server; tidak ditanya lagi dalam 7 hari`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await startNav(page);
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(x => setTimeout(x, ms));
      window.__sent = []; window.__override = { suggestCamera: a => { __sent.push(a[1]); return { ok: true }; } };
      localStorage.removeItem('jk_camasked'); hideAsk();
      const add = () => state.camPass = [{ id: 'cam-77', a: 1000, lat: 3.15, lng: 101.7, navId: state.navId }];
      add(); checkCamGone(1050);                                    // belum 80 m
      const early = $('askCard').style.display === 'block';
      checkCamGone(1100);
      const shown = $('askCard').style.display === 'block' && /Kamera tadi masih ada/.test($('askText').textContent);
      $('askNo').click(); await w(100);
      hideAsk(); add(); checkCamGone(1200);                         // tanya lagi dalam 7 hari: tidak
      return { early, shown, again: $('askCard').style.display === 'block', sent: __sent };
    });
    assert.strictEqual(r.early, false); assert.strictEqual(r.shown, true); assert.strictEqual(r.again, false);
    assert.strictEqual(r.sent.length, 1);
    assert.strictEqual(r.sent[0].gone, true); assert.strictEqual(r.sent[0].camId, 'cam-77');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Panel pentadbir: butang Terima pada cadangan kamera baharu (bukan laporan "tiada") (saluran uji)
for (const file of FILES) test(`${file}: panel pentadbir — butang Terima hanya pada cadangan baharu; tekan dua kali memanggil adminAcceptCamera`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__acc = [];
      window.__override = {
        adminOverview: () => ({ activeUsers: 1, usersHour: 1, reports: 0, reportsDay: 0, shares: 0, byType: {}, quota: [], recent: [], banned: [],
          camSug: [{ id: 'abcdef12-0001', name: 'Ali', lat: 3.1, lng: 101.7, note: '', time: Date.now(), count: 1, gone: false },
                   { id: 'abcdef12-0002', name: 'Ali', lat: 3.2, lng: 101.7, note: 'cam-5', time: Date.now(), count: 1, gone: true }] }),
        adminAcceptCamera: a => { __acc.push(a[1]); return { ok: true }; }
      };
      state.isOwner = true; openAdmin();
    });
    await page.waitForFunction(() => /Cadangan kamera/.test($('adminBody').textContent) && $('adminBody').querySelector('[data-adm="caccept"]'));
    assert.strictEqual(await page.evaluate(() => $('adminBody').querySelectorAll('[data-adm="caccept"]').length), 1);
    await page.click('[data-adm="caccept"]');
    await page.click('[data-adm="caccept"]');   // tekan kedua mengesahkan ("Pasti?")
    await page.waitForFunction(() => window.__acc.length === 1);
    assert.strictEqual(await page.evaluate(() => window.__acc[0]), 'abcdef12-0001');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Zon kerap ada polis/kamera: amaran suara sekali, hanya di hadapan, ikut tetapan jenis amaran (saluran uji)
for (const file of FILES) test(`${file}: zon kerap ada polis — diamaran sekali di hadapan; tidak bila di belakang, perlahan, jenis dimatikan atau laporan semasa sudah ada`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      const me = { lat: 3.1, lng: 101.7, heading: 0, speed: 60 };
      const shown = () => $('toast').style.display === 'block' && /Kawasan sering ada polis/.test($('toast').textContent);
      const run = (extra, mut) => {
        $('toast').style.display = 'none'; state.hotSaid = {}; state.reports = [];
        state.hot = [Object.assign({ lat: 3.1036, lng: 101.7, type: 'P' }, extra || {})];   // ~400 m utara
        if (mut) mut(); checkHotspots(Object.assign({}, me, (mut && mut.me) || {}), true); return shown();
      };
      const out = {};
      out.depan = run();
      checkHotspots(me, true); $('toast').style.display = 'none'; checkHotspots(me, true);
      out.sekaliSahaja = shown();                                                           // 30 minit: tidak diulang
      out.belakang = run({ lat: 3.0964 });
      state.hot = [{ lat: 3.1036, lng: 101.7, type: 'P' }]; state.hotSaid = {}; $('toast').style.display = 'none'; checkHotspots(Object.assign({}, me, { speed: 10 }), true);
      out.perlahan = shown();
      const old = S.alertTypes.slice(); S.alertTypes = S.alertTypes.filter(x => x !== 'POLIS'); out.dimatikan = run(); S.alertTypes = old;
      out.laporanSemasa = run({}, () => { state.reports = [{ type: 'POLIS', lat: 3.1034, lng: 101.7 }]; });
      return out;
    });
    assert.deepStrictEqual(r, { depan: true, sekaliSahaja: false, belakang: false, perlahan: false, dimatikan: false, laporanSemasa: false });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Halaman "Privasi & data" dalam Tetapan (saluran uji)
for (const file of FILES) test(`${file}: Tetapan ada "Privasi & data" (BM & English); mod halimunan dan pautan padam data ada di dalamnya`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      const out = {};
      out.root = PAGES.root().html.includes('Privasi &amp; data') || PAGES.root().html.includes('Privasi & data');
      voiceLang = 'ms'; const ms = PAGES.privacy(); out.ms = ms.html.includes('dikaburkan ~100 m') && ms.html.includes('data-toggle="hidden"') && ms.html.includes('data-go="account"');
      voiceLang = 'en'; const en = PAGES.privacy(); out.en = en.html.includes('blurred to ~100 m') && !/dikaburkan/.test(en.html);
      return out;
    });
    assert.deepStrictEqual(r, { root: true, ms: true, en: true });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Carian nama: tekaan jalan dilabel jujur (saluran uji)
for (const file of FILES) test(`${file}: carian nama yang hanya memberi tekaan jalan memaparkan "tidak dijumpai" + tip tampal pautan; hasil biasa tidak berubah`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(x => setTimeout(x, ms));
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); openSearch('go');
      const run = async (q, res) => {
        window.__override = { searchPlaces: () => res };
        $('q').value = q; await doSearch(); await w(200);
        return $('searchBody').textContent;
      };
      return {
        tekaan: await run('Darul Iman training center', [{ title: 'Jalan Pupuk', sub: 'Anggaran · Kampung Teluk Kalong', lat: 4.2, lng: 103.4, src: 'alamat' }]),
        biasa: await run('Darul Iman', [{ title: 'Darul Iman', sub: 'Kuala Lumpur', lat: 3.11, lng: 101.71, src: 'osm' }]),
        jauh: await run('Darul Iman', [{ title: 'Darul Iman', sub: 'Kemaman', lat: 4.2, lng: 103.4, src: 'osm' }])   // > 50 km: petua juga (Alpro Kuantan, 3 Dis 2026)
      };
    });
    assert.match(r.tekaan, /Tempat "Darul Iman training center" tidak dijumpai/);
    assert.match(r.tekaan, /Jalan Pupuk/); assert.match(r.tekaan, /tampal di sini/);
    assert.doesNotMatch(r.biasa, /tidak dijumpai|tampal di sini/); assert.match(r.biasa, /Darul Iman/);
    assert.match(r.jauh, /Darul Iman[\s\S]*tampal di sini/);   // > 50 km: petua juga (Alpro Kuantan, 3 Dis 2026)
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Tempat tambahan pemilik (docs/data/tempat-tambahan.csv): tempat yang tiada dalam OSM dijumpai mengikut nama (17 Dis 2026)
for (const file of FILES) test(`${file}: carian nama memaparkan "Tempat tambahan" pemilik dahulu; tanpa fail, carian biasa tidak berubah`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(x => setTimeout(x, ms));
      setMe({ lat: 3.8, lng: 103.33, heading: 0, speed: 0, t: Date.now() }); openSearch('go');
      const run = async (q, res) => {
        window.__override = { searchPlaces: () => res };
        $('q').value = q; await doSearch(); await w(300);
        return $('searchBody').textContent;
      };
      const kemaman = [{ title: 'Farmasi Alpro', sub: 'Kemaman', lat: 4.5, lng: 103.42, src: 'osm' }];   // ~78 km (> 50 km: petua allFar); tiada Alpro Kuantan dalam OSM
      tempatP = Promise.resolve(null);                              // fail tidak dapat dimuat
      const tanpa = await run('farmasi alpro', kemaman);
      tempatP = Promise.resolve(parseTempat('3.8077,103.3260,Farmasi Alpro Jalan Beserah'));
      const dengan = await run('farmasi alpro', kemaman);
      const lain = await run('klinik gigi', [{ title: 'Klinik Gigi', sub: 'KL', lat: 3.81, lng: 103.33, src: 'osm' }]);
      return { tanpa, dengan, lain };
    });
    assert.doesNotMatch(r.tanpa, /Tempat tambahan/); assert.match(r.tanpa, /Kemaman/); assert.match(r.tanpa, /tampal di sini/);   // petua allFar kekal
    assert.match(r.dengan, /Farmasi Alpro Jalan Beserah[\s\S]*Kemaman/);                   // tempat pemilik (dekat) dahulu
    assert.match(r.dengan, /Tempat tambahan/); assert.doesNotMatch(r.dengan, /tampal di sini/);   // ada hasil dekat: petua tidak perlu
    assert.doesNotMatch(r.lain, /Tempat tambahan/);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Carian nama: Photon dari telefon bila server tiada hasil yang mengandungi semua perkataan (17 Dis 2026: "watson kuantan" hanya dapat alamat Google)
for (const file of FILES) test(`${file}: carian nama — Photon dari telefon bila server tiada padanan penuh; tidak dipanggil bila ada; gagal = hasil server kekal`, async () => {
  const { page, errors, close } = await open(file);
  try {
    let hits = 0, mode = 'ok';
    const feat = (name, street, lat, lng, id) => ({ properties: { osm_type: 'N', osm_id: id, name, street, city: 'Kuantan', state: 'Pahang' }, geometry: { coordinates: [lng, lat] } });
    await page.route('https://photon.komoot.io/**', route => {
      hits++;
      if (mode === 'fail') return route.abort();
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ features: [feat('Watsons', 'Lorong Tun Ismail 5', 3.8108874, 103.3242007, 1), feat('Watsons', 'Jalan Pandan Damai 3', 3.7697551, 103.2316921, 2)] }) });
    });
    const alamat = [{ title: 'Unit G49 & G50 Ground Floor', sub: 'Kuantan Parade, Jalan Sehala', lat: 3.8200, lng: 103.3300, src: 'alamat' }];
    const run = async (q, res) => page.evaluate(async ([q, res]) => {
      const w = ms => new Promise(x => setTimeout(x, ms));
      setMe({ lat: 3.8, lng: 103.33, heading: 0, speed: 0, t: Date.now() }); openSearch('go');
      tempatP = Promise.resolve(null); window.__override = { searchPlaces: () => res };
      $('q').value = q; await doSearch(); await w(500);
      return $('searchBody').textContent;
    }, [q, res]);
    const ada = await run('watson kuantan', alamat);
    assert.equal(hits, 1);
    assert.match(ada, /Watsons[\s\S]*Lorong Tun Ismail 5[\s\S]*Watsons[\s\S]*Jalan Pandan Damai 3/);   // dekat dahulu
    assert.ok(ada.indexOf('Watsons') < ada.indexOf('Unit G49'));                                       // padanan penuh mendahului alamat
    assert.doesNotMatch(ada, /tampal di sini/);                                                           // ada padanan penuh: petua tidak perlu
    hits = 0;
    const penuh = await run('watson kuantan', [{ title: 'Watsons', sub: 'Kuantan', lat: 3.81, lng: 103.33, src: 'osm' }]);
    assert.equal(hits, 0); assert.match(penuh, /Watsons/);                                                // server sudah ada padanan penuh: Photon tidak ditanya
    mode = 'fail'; hits = 0;
    const gagal = await run('watson kuantan', alamat);
    assert.equal(hits, 1); assert.match(gagal, /Unit G49/); assert.match(gagal, /tampal di sini/);     // Photon gagal: hasil server + petua kekal
    assert.deepStrictEqual(errors.filter(e => !/photon\.komoot\.io|ERR_FAILED|Failed to load resource/i.test(e)), []);
  } finally { await close(); }
});

// ---- Panel pentadbir: "Buang kamera ini" hanya pada laporan kamera tiada (saluran uji)
for (const file of FILES) test(`${file}: panel pentadbir — Buang kamera ini hanya pada laporan "tiada"; tekan dua kali memanggil adminRemoveCamera`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__rm = [];
      window.__override = {
        adminOverview: () => ({ activeUsers: 1, usersHour: 1, reports: 0, reportsDay: 0, shares: 0, byType: {}, quota: [], recent: [], banned: [],
          camSug: [{ id: 'abcdef12-0001', name: 'Ali', lat: 3.1, lng: 101.7, note: '', time: Date.now(), count: 1, gone: false },
                   { id: 'abcdef12-0002', name: 'Ali', lat: 3.2, lng: 101.7, note: 'cam-5', time: Date.now(), count: 1, gone: true }] }),
        adminRemoveCamera: a => { __rm.push(a[1]); return { ok: true, hidden: true }; }
      };
      state.isOwner = true; openAdmin();
    });
    await page.waitForFunction(() => $('adminBody').querySelector('[data-adm="cremove"]'));
    assert.strictEqual(await page.evaluate(() => $('adminBody').querySelectorAll('[data-adm="cremove"]').length), 1);
    await page.click('[data-adm="cremove"]'); await page.click('[data-adm="cremove"]');
    await page.waitForFunction(() => window.__rm.length === 1);
    assert.strictEqual(await page.evaluate(() => window.__rm[0]), 'abcdef12-0002');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Menu ☰ (saluran uji, pemilik): baris "Skrin: lebar …" untuk siasat halaman terpotong di Android; tiada di app biasa
test('IndexUji.html: menu ☰ pemilik ada ukuran skrin; app biasa tiada', async () => {
  for (const [file, ada] of [['IndexUji.html', true], ['Index.html', false]]) {
    const { page, errors, close } = await open(file);
    try {
      const t = await page.evaluate(() => { state.isOwner = true; renderDrawer(); const e = $('skrinInfo'); return e ? e.textContent : null; });
      if (ada) assert.match(t, /^Skrin: lebar \d+, halaman \d+, skala [\d.]+, dpr [\d.]+, fizikal \d+/, String(t));
      else assert.strictEqual(t, null);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  }
});

// ---- Saluran uji: halaman terlebih lebar/dizum dicatat pada telefon dan dipaparkan dalam baris "Skrin" (siasat Android terpotong)
test('IndexUji.html: noteSkrin mencatat bila halaman lebih lebar daripada skrin, dan baris Skrin memaparkannya', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    const r = await page.evaluate(() => {
      localStorage.removeItem('jk_skrin'); memStore.jk_skrin = undefined; delete memStore.jk_skrin;
      noteSkrin();
      const normal = store.get('jk_skrin');
      Object.defineProperty(window, 'innerWidth', { value: 3000, configurable: true });
      noteSkrin();
      state.isOwner = true; renderDrawer();
      return { normal, rec: store.get('jk_skrin'), txt: ($('skrinInfo') || {}).textContent };
    });
    assert.strictEqual(r.normal, null);
    assert.match(r.rec, /^\d\d:\d\d lebar 3000, halaman \d+, skala /);
    assert.ok(r.txt.includes('terpotong/dizum terakhir: ' + r.rec), r.txt);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Nama jalan panjang di pil bawah peta muat dalam 2 baris (tidak dipotong "…") (saluran uji)
test('IndexUji.html: nama jalan panjang dibungkus dua baris dalam pil, tidak terpotong', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    const r = await page.evaluate(() => {
      const el = $('street'); setStreet('Lorong Sungai Karang Damai 15');
      const cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight);
      return { nowrap: cs.whiteSpace === 'nowrap', lines: Math.round(el.getBoundingClientRect().height / lh), clipped: el.scrollHeight > el.clientHeight + 1 };
    });
    assert.strictEqual(r.nowrap, false);
    assert.strictEqual(r.clipped, false, JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Pil kosong tidak wujud dalam susun atur (iPhone melukis kotak hitam bersegi bila ia cuma disorok), butang lain tidak beralih
test('IndexUji.html: pil nama jalan kosong = display:none; butang Lapor & meter laju tidak beralih', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    const r = await page.evaluate(() => ['idle', 'nav'].map(mode => {
      setMode(mode);
      const pos = () => ['speedWrap', 'btnReport'].map(id => { const b = $(id).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; });
      setStreet(''); const kosong = getComputedStyle($('street')).display, a = pos();
      setStreet('Route 32'); const cs = getComputedStyle($('street'));
      return { mode, kosong, isi: cs.display, padding: cs.paddingLeft, a, b: pos() };
    }));
    for (const x of r) {
      assert.strictEqual(x.kosong, 'none', x.mode);
      assert.notStrictEqual(x.isi, 'none', x.mode);
      assert.strictEqual(x.padding, '16px', x.mode);
      assert.deepStrictEqual(x.b, x.a, x.mode);
    }
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- ⭐ pada baris "Terkini": simpan / buang kegemaran tanpa membuka laluan (saluran uji)
test('IndexUji.html: ⭐ pada baris Terkini menyimpan dan membuang kegemaran, tanpa memulakan laluan', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    const r = await page.evaluate(() => {
      localStorage.removeItem('jk_places');
      addRecent({ title: 'Klinik Uji', sub: 'Kuantan', lat: 3.86, lng: 103.37 });
      const star = () => document.querySelector('#recentList .fav-star');
      star().click();
      const afterOn = { favs: places().favs.length, on: star().classList.contains('on'), chip: $('chips').textContent.includes('Klinik Uji') };
      star().click();
      return { afterOn, favsOff: places().favs.length, onOff: star().classList.contains('on'), routes: state.routes.length, navigating: !!state.navigating };
    });
    assert.deepStrictEqual(r.afterOn, { favs: 1, on: true, chip: true });
    assert.strictEqual(r.favsOff, 0);
    assert.strictEqual(r.onOff, false);
    assert.strictEqual(r.routes, 0);
    assert.strictEqual(r.navigating, false);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Senarai Terkini tidak boleh tergelongsor mendatar (⭐ tidak melebihi kotak senarai) — kedua-dua fail
for (const file of FILES) test(`${file}: senarai Terkini dengan ⭐ tidak melebihi lebar kotaknya (tiada gelongsor mendatar)`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.setViewportSize({ width: 428, height: 926 });
    const r = await page.evaluate(() => {
      localStorage.removeItem('jk_places');
      ['Tempat panjang untuk ujian lebar', 'B', 'C'].forEach((t, i) => addRecent({ title: t, sub: 'alamat panjang alamat panjang alamat panjang', lat: 3.1 + i, lng: 101.7 }));
      renderHome();
      const el = $('recentList');
      return { sw: el.scrollWidth, cw: el.clientWidth, stars: el.querySelectorAll('.fav-star').length };
    });
    assert.ok(r.stars >= 3, JSON.stringify(r));
    assert.ok(r.sw <= r.cw, JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- "Cari di sepanjang laluan": butang ✕ kekal kelihatan walaupun senarai panjang digulung, dan menutup lembaran (saluran uji)
for (const file of FILES) test(`${file}: lembaran Cari di sepanjang laluan ada butang ✕ melekat yang menutupnya`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.setViewportSize({ width: 390, height: 700 });
    const r = await page.evaluate(() => {
      state.navigating = true; openAlong();
      $('alongList').innerHTML = Array.from({ length: 40 }, (_, i) => `<div class="place-row"><span class="tx"><div class="tt">Tempat ${i}</div></span></div>`).join('');
      const sheet = document.querySelector('#alongModal .sheet'); sheet.scrollTop = sheet.scrollHeight;
      const b = $('alongClose').getBoundingClientRect(), s = sheet.getBoundingClientRect();
      const visible = b.height >= 40 && b.top >= s.top - 1 && b.bottom <= s.top + 80;
      const scrolled = sheet.scrollTop > 100;
      $('alongClose').click();
      return { visible, scrolled, closed: $('alongModal').style.display === 'none' };
    });
    assert.deepStrictEqual(r, { visible: true, scrolled: true, closed: true });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- "Cari di sepanjang laluan": pilih kategori → hanya hasil; butang ‹ kembali ke senarai kategori (saluran uji)
for (const file of FILES) test(`${file}: Cari di sepanjang laluan — ‹ kembali dari hasil ke senarai kategori`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      state.navigating = true; openAlong();
      const vis = id => getComputedStyle($(id)).display !== 'none';
      const start = { cats: vis('alongCats'), back: vis('alongBack') };
      document.querySelector('#alongCats [data-along="fuel"]').click();
      const detail = { cats: vis('alongCats'), back: vis('alongBack') };
      $('alongList').innerHTML = '<div class="hint">hasil</div>';
      $('alongBack').click();
      const after = { cats: vis('alongCats'), back: vis('alongBack'), list: $('alongList').textContent, open: $('alongModal').style.display !== 'none',
        sel: document.querySelectorAll('#alongCats .rbtn.sel').length };
      return { start, detail, after };
    });
    assert.deepStrictEqual(r.start, { cats: true, back: false });
    assert.deepStrictEqual(r.detail, { cats: false, back: true });
    assert.deepStrictEqual(r.after, { cats: true, back: false, list: 'Pilih apa yang anda cari di hadapan.', open: true, sel: 0 });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Teks Besar (zoom 1.18): lembaran modal tidak melebihi skrin, jadi tajuk & ✕ tidak terkeluar di atas (saluran uji)
for (const file of FILES) test(`${file}: dalam teks Besar lembaran modal (Cari di sepanjang laluan) kekal dalam skrin`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.setViewportSize({ width: 390, height: 700 });
    const r = await page.evaluate(() => {
      document.body.classList.add('big-text');
      state.navigating = true; openAlong();
      $('alongList').innerHTML = Array.from({ length: 40 }, (_, i) => `<div class="place-row"><span class="tx"><div class="tt">Tempat ${i}</div></span></div>`).join('');
      const s = document.querySelector('#alongModal .sheet').getBoundingClientRect(), b = $('alongClose').getBoundingClientRect();
      return { top: s.top, height: s.height, closeTop: b.top, vh: innerHeight };
    });
    assert.ok(r.top >= 0 && r.height <= r.vh, JSON.stringify(r));
    assert.ok(r.closeTop >= 0, JSON.stringify(r));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Menu ☰ pemilik: baris "Pembersihan terakhir" (amaran bila > 3 jam) dan terjemahan English (saluran uji)
for (const file of FILES) test(`${file}: menu ☰ pemilik memaparkan "Pembersihan terakhir" dan memberi amaran bila lama`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      state.isOwner = true;
      state.cleanupAt = Date.now() - 36e5; renderDrawer();
      const ok = { t: $('cleanupInfo').textContent, red: $('cleanupInfo').style.color };
      state.cleanupAt = Date.now() - 5 * 36e5; renderDrawer();
      const lama = { t: $('cleanupInfo').textContent, red: $('cleanupInfo').style.color };
      state.isOwner = false; renderDrawer();
      return { ok, lama, userBiasa: !!$('cleanupInfo') };
    });
    assert.match(r.ok.t, /^Pembersihan terakhir: \d+\/\d+ \d\d:\d\d$/);
    assert.strictEqual(r.ok.red, '');
    assert.match(r.lama.t, /^⚠️ Pembersihan terakhir: .+\(lebih 3 jam, semak pencetus\)$/);
    assert.ok(r.lama.red, 'amaran patut berwarna');
    assert.strictEqual(r.userBiasa, false);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Sasaran sentuhan >= 44 px: pemegang panel bawah (kawasan sentuh), pautan "Tukar nama", kotak carian; touch-action (saluran uji)
for (const file of FILES) test(`${file}: sasaran sentuhan 44 px pada pemegang panel, pautan Tukar nama dan kotak carian`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const r = await page.evaluate(() => {
      const h = $('homeHandle').getBoundingClientRect(), cx = h.left + h.width / 2, cy = h.top + h.height / 2;
      const hit = dy => document.elementFromPoint(cx, cy + dy) === $('homeHandle');
      const hitUp = hit(-20), hitDown = hit(8);                  // mesti diukur sebelum menu/carian menutupi peta
      state.isOwner = true; openDrawer();
      const link = [...document.querySelectorAll('#drawerPane .link')].map(e => e.getBoundingClientRect().height);
      $('drawer').classList.remove('open');
      openSearch('go');
      const q = $('q').getBoundingClientRect().height;
      return { visual: Math.round(h.height), hitUp, hitDown, link: Math.min(...link), q: Math.round(q), ta: getComputedStyle(document.body).touchAction };
    });
    assert.strictEqual(r.visual, 5);                           // garisan kekal nipis
    assert.ok(r.hitUp && r.hitDown, JSON.stringify(r));        // tetapi boleh ditekan ~20 px di atas dan 8 px di bawah
    assert.ok(r.link >= 44, JSON.stringify(r));
    assert.ok(r.q >= 44, JSON.stringify(r));
    assert.strictEqual(r.ta, 'manipulation');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Peta berputar licin (aduan 20 Nov 2026: "berkedip" di selekoh) — dahulu setBearing melompat sekali sesaat
for (const file of FILES) test(`${file}: putaran peta mengikut arah kereta licin dalam satu saat, bukan melompat serta-merta`, async () => {
  const { page, close } = await open(file);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(x => setTimeout(x, ms));
      state.manualLoc = false; state.headingUp = true;
      setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(300);
      startNav(); await w(300);
      let t = Date.now();
      // satu bacaan dengan arah 0 → 40° (> 3°), kemudian sampel sudut peta pada setiap bingkai
      t += 1000; setMe({ lat: 3.1002, lng: 101.7, heading: 0, speed: 21, t, acc: 5 }); await w(1300);
      const mula = mapBearing();
      t += 1000; setMe({ lat: 3.1004, lng: 101.7, heading: 40, speed: 21, t, acc: 5 });
      const vals = [];
      await new Promise(done => { const t0 = performance.now(); const f = () => { vals.push(mapBearing()); if (performance.now() - t0 < 1500) requestAnimationFrame(f); else done(); }; f(); });
      return { mula, akhir: vals[vals.length - 1], bezaBerbeza: new Set(vals.map(v => Math.round(v * 10))).size, vals };
    });
    assert.ok(r.bezaBerbeza >= 5, 'sudut melompat: hanya ' + r.bezaBerbeza + ' nilai berbeza ' + JSON.stringify(r.vals.slice(0, 8)));
    assert.ok(Math.abs(((r.akhir - r.mula + 540) % 360) - 180) >= 3, 'peta tidak berputar: ' + r.mula + ' → ' + r.akhir);
  } finally { await close(); }
});

// Tukar nama tempat tersimpan (kegemaran) — dahulu hanya boleh dibuang (21 Nov 2026)
for (const file of FILES) test(`${file}: tempat tersimpan boleh ditukar nama (Rumah & kerja > Kegemaran), nama baharu dipaparkan pada chip & disimpan; Buang masih berfungsi`, async () => {
  const { page, close } = await open(file);
  try {
    await page.evaluate(() => {
      store.set('jk_places', JSON.stringify({ home: null, work: null, recent: [],
        favs: [{ title: 'Jalan 1', sub: '2.85856, 101.67733', lat: 2.85856, lng: 101.67733 }, { title: '1', sub: 'x', lat: 2.9, lng: 101.7 }] }));
      renderHome(); openSet('places');
    });
    await wait(page, 200);
    // tekan baris pertama → tetingkap tukar nama dengan nama semasa
    await page.click('#setSheet [data-do="editfav|0"]');
    assert.strictEqual(await page.inputValue('#favInput'), 'Jalan 1');
    await page.evaluate(() => setVoiceLang('en')); await wait(page, 200);
    assert.strictEqual((await page.textContent('#btnFavDel')).trim(), 'Remove');
    assert.strictEqual((await page.textContent('#btnFavSave')).trim(), 'Save name');
    await page.evaluate(() => setVoiceLang('ms')); await wait(page, 200);
    await page.fill('#favInput', '  Rumah Mak <b>  ');
    await page.click('#btnFavSave');
    await wait(page, 200);
    const t = await page.evaluate(() => ({ favs: places().favs.map(f => f.title), chips: [...document.querySelectorAll('#chips .chip .t')].map(e => e.textContent),
      html: document.getElementById('chips').innerHTML.includes('<b>') }));
    assert.deepStrictEqual(t.favs, ['Rumah Mak <b>', '1']);
    assert.ok(t.chips.includes('Rumah Mak <b>'), JSON.stringify(t.chips));
    assert.strictEqual(t.html, false, 'nama mesti di-escape, bukan HTML');
    // nama kosong tidak menggantikan nama lama
    await page.click('#setSheet [data-do="editfav|1"]');
    await page.fill('#favInput', '   ');
    await page.click('#btnFavSave');
    assert.deepStrictEqual(await page.evaluate(() => places().favs.map(f => f.title)), ['Rumah Mak <b>', '1']);
    // Buang
    await page.click('#setSheet [data-do="editfav|1"]');
    await page.click('#btnFavDel');
    assert.deepStrictEqual(await page.evaluate(() => places().favs.map(f => f.title)), ['Rumah Mak <b>']);
  } finally { await close(); }
});

// ---- Peringatan anak pada kad "Sampai" mesti ikut bahasa (rakaman iPhone 30 Nov 2026: app English memaparkan teks Melayu)
for (const file of FILES) test(`${file}: kad tiba dalam English memaparkan peringatan anak dalam English`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => setVoiceLang('en'));
    await wait(page, 150);
    const txt = await page.evaluate(async () => {
      S.childReminder = true; state.dest = { title: 'Ujian', lat: 3.2, lng: 101.7 };
      arrive(); await new Promise(r => setTimeout(r, 200));
      return document.getElementById('arriveChild').textContent;
    });
    assert.doesNotMatch(txt, /Jangan lupa/, txt);
    assert.match(txt, /back seat/i, txt);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Peta ikut kereta: selepas pengguna seret peta, butang "Pusatkan" muncul dan peta kembali ikut dalam 5 saat (kedua-dua fail)
for (const file of FILES) test(`${file}: seret peta semasa navigasi → butang Pusatkan muncul; tekan = peta ikut semula; tanpa navigasi tiada butang`, async () => {
  const { page, errors, close } = await open(file);
  try {
    const noNav = await page.evaluate(() => { map.fire('dragstart'); return document.getElementById('recenterPill').classList.contains('on'); });
    assert.strictEqual(noNav, false, 'butang tidak patut muncul tanpa navigasi');
    await startNav(page);
    const r = await page.evaluate(async () => {
      map.fire('dragstart');
      const p = document.getElementById('recenterPill');
      const shown = p.classList.contains('on'), followOff = state.follow === false;
      p.click(); await new Promise(x => setTimeout(x, 100));
      return { shown, followOff, followOn: state.follow === true, hidden: !p.classList.contains('on') };
    });
    assert.deepStrictEqual(r, { shown: true, followOff: true, followOn: true, hidden: true });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: peta kembali ikut kereta sendiri dalam 5 saat selepas diseret (dahulu 8 saat)`, async () => {
  const { page, close } = await open(file);
  try {
    await startNav(page);
    await page.evaluate(() => map.fire('dragstart'));
    await wait(page, 5600);
    const r = await page.evaluate(() => ({ follow: state.follow, shown: document.getElementById('recenterPill').classList.contains('on') }));
    assert.deepStrictEqual(r, { follow: true, shown: false });
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: butang Pusatkan diterjemah dalam English`, async () => {
  const { page, close } = await open(file);
  try {
    await page.evaluate(() => setVoiceLang('en'));
    await wait(page, 200);
    assert.match(await page.evaluate(() => document.getElementById('recenterPill').textContent), /Re-center/);
  } finally { await close(); }
});

// 2 Dis 2026 (rakaman pemilik): kiraan semula pertama memberi laluan yang bermula DI BELAKANG kereta (Google tak tahu arah kereta).
// Kereta terus ke hadapan 11-15 km/j; arahan beku "160 m" ~21 s kerana "keluar laluan" perlu > 60 m dan jeda 20 s.
// Jam olok-olok: Date.now() maju 1 s bagi setiap bacaan GPS. `behind` = laluan baharu menuju ke selatan, kereta ke utara.
async function rerouteAfterFixes(file, behind, fixes) {
  const { page, errors, close } = await open(file);
  try {
    await startNav(page);
    const r = await page.evaluate(async ([behind, fixes]) => {
      const real = Date.now.bind(Date); let off = 0; Date.now = () => real() + off;
      const here = state.me, lat0 = here.lat;
      const dir = behind ? -1 : 1, r0 = state.routes[state.selRoute];
      const pts = [{ lat: lat0, lng: 101.7 }, { lat: lat0 + dir * 0.0015, lng: 101.7 }];
      const steps = [{ text: 'Belok kanan', road: 'Jalan Baluk', lat: lat0, lng: 101.7, maneuver: 'turn-right', distM: 166 },
        { text: 'Destinasi', road: 'Destinasi', lat: pts[1].lat, lng: 101.7, maneuver: '', distM: 0 }];
      state.routes = [prepRoute(Object.assign({}, r0, { pts, steps }))]; state.selRoute = 0;
      resetNavRoute(); state.lastReroute = Date.now();            // baru sahaja dikira semula
      const before = __calls.filter(c => c === 'getRoute').length;
      let first = null;
      for (let i = 1; i <= fixes; i++) {
        off += 1000;
        setMe({ lat: state.me.lat + 0.000035, lng: 101.7, heading: 0, speed: 14, t: Date.now(), acc: 5 });   // ~3.9 m/s ke utara
        await new Promise(r => setTimeout(r, 5));
        if (first === null && __calls.filter(c => c === 'getRoute').length > before) first = i;
      }
      state.isOwner = true; renderDrawer(); const e = $('skrinInfo');
      return { first, info: e ? e.textContent : '' };
    }, [behind, fixes]);
    assert.deepStrictEqual(errors, []);
    return r;
  } finally { await close(); }
}
for (const file of FILES) {
  test(`${file}: laluan baharu di BELAKANG kereta → kira semula dalam <= 12 s (dahulu ~21 s)`, async () => {
    const { first } = await rerouteAfterFixes(file, true, 12);
    assert.ok(first !== null && first <= 12, 'kiraan semula pertama pada bacaan ke-' + first);
  });
  test(`${file}: memandu MENGIKUT laluan → tiada kiraan semula (app biasa & uji)`, async () => {
    const { first } = await rerouteAfterFixes(file, false, 30);
    assert.strictEqual(first, null);
  });
}
for (const file of ['IndexUji.html']) {   // baris "Skrin:" hanya ada pada versi (uji)
  test(`${file}: baris "Skrin:" pemilik mencatat kiraan semula (sebab, jarak dari garisan, tunggu, masa jawab)`, async () => {
    const { info } = await rerouteAfterFixes(file, true, 14);
    assert.match(info, /kira semula: [\d:]+ \S+ salah-arah off=\d+m\/\d+m acc=\d+ 14km\/j tunggu=\d+ jawab=\d+\.\ds/);
  });
  test(`${file}: memandu MENGIKUT laluan → tiada kiraan semula palsu`, async () => {
    const { first, info } = await rerouteAfterFixes(file, false, 30);
    assert.strictEqual(first, null);
    assert.match(info, /kira semula: tiada/);
  });
}

// 17 Dis 2026: had kiraan semula berturut-turut (kuota G_maps). Pemandu yang terus mengabaikan laluan mencetuskan satu kiraan
// semula setiap 10 s (~6 seminit). Selepas 3 dalam 60 s, jeda jadi 20 s. `planRoute` diganti supaya laluan TIDAK berubah
// (kereta kekal di luar laluan, jadi setiap bacaan GPS mahukan kiraan semula). Jam olok-olok: 1 s bagi setiap bacaan.
async function ignoreRouteCalls(file, seconds) {
  const { page, errors, close } = await open(file);
  try {
    await startNav(page);
    const r = await page.evaluate(async seconds => {
      const real = Date.now.bind(Date); let off = 0; Date.now = () => real() + off;
      const lat0 = state.me.lat, r0 = state.routes[state.selRoute];
      const pts = [{ lat: lat0, lng: 101.7 }, { lat: lat0 - 0.0015, lng: 101.7 }];   // laluan ke selatan, kereta ke utara
      const steps = [{ text: 'Belok kanan', road: 'Jalan Baluk', lat: lat0, lng: 101.7, maneuver: 'turn-right', distM: 166 },
        { text: 'Destinasi', road: 'Destinasi', lat: pts[1].lat, lng: 101.7, maneuver: '', distM: 0 }];
      state.routes = [prepRoute(Object.assign({}, r0, { pts, steps }))]; state.selRoute = 0;
      resetNavRoute(); state.lastReroute = 0;
      const times = []; planRoute = async () => { times.push(Math.round(off / 1000)); };
      for (let i = 1; i <= seconds; i++) {
        off += 1000;
        setMe({ lat: state.me.lat + 0.000035, lng: 101.7, heading: 0, speed: 14, t: Date.now(), acc: 5 });
        await new Promise(r => setTimeout(r, 3));
      }
      return times;
    }, seconds);
    assert.deepStrictEqual(errors, []);
    return r;
  } finally { await close(); }
}
for (const file of FILES) {
  test(`${file}: pemandu mengabaikan laluan → selepas 3 kiraan semula dalam 60 s, jeda 20 s (jimat kuota Maps)`, async () => {
    const times = await ignoreRouteCalls(file, 100);
    const in60 = times.filter(t => t <= 60).length;
    assert.ok(in60 >= 3, 'tiga kiraan semula pertama masih pantas (10 s): ' + times);
    assert.ok(in60 <= 4, 'tidak lebih 4 dalam 60 s (dahulu 6): ' + times);
    for (let i = 3; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 20, 'jeda 20 s selepas yang ketiga: ' + times);
  });
}

// 3 Dis 2026 (2 rakaman pemilik): laluan belok kanan di persimpangan, kereta terus LURUS 10 m/s. Banner beku ~9 s (toast pada
// ~70-90 m selepas selekoh) kerana "keluar laluan" perlu > 60 m. Laluan: 90 m ke utara kemudian ke timur; kereta mula 45 m sebelum selekoh.
async function straightPastTurn(file) {
  const { page, errors, close } = await open(file);
  try {
    await startNav(page);
    const r = await page.evaluate(async () => {
      const real = Date.now.bind(Date); let off = 0; Date.now = () => real() + off;
      const lat0 = state.me.lat, r0 = state.routes[state.selRoute], corner = lat0 + 0.0008;
      const pts = [{ lat: lat0, lng: 101.7 }, { lat: corner, lng: 101.7 }, { lat: corner, lng: 101.7018 }];
      const steps = [{ text: 'Belok kanan', road: 'Jalan Baluk', lat: corner, lng: 101.7, maneuver: 'turn-right', distM: 90 },
        { text: 'Destinasi', road: 'Destinasi', lat: corner, lng: 101.7018, maneuver: '', distM: 0 }];
      state.routes = [prepRoute(Object.assign({}, r0, { pts, steps }))]; state.selRoute = 0;
      resetNavRoute(); state.lastReroute = Date.now() - 60000;
      const before = __calls.filter(c => c === 'getRoute').length;
      let first = null, cornerFix = null, dimmed = false;
      for (let i = 1; i <= 16; i++) {
        off += 1000;
        const lat = lat0 + 0.0004 + i * 0.00009;                  // ~10 m/s ke utara, melepasi selekoh pada bacaan ke-5
        if (cornerFix === null && lat > corner) cornerFix = i;
        setMe({ lat, lng: 101.7, heading: 0, speed: 36, t: Date.now(), acc: 8 });
        await new Promise(r => setTimeout(r, 5));
        if (state.navTopKey && document.getElementById('navTop').classList.contains('off')) dimmed = true;
        if (first === null && __calls.filter(c => c === 'getRoute').length > before) first = i;
      }
      return { first, cornerFix, dimmed };
    });
    assert.deepStrictEqual(errors, []);
    return r;
  } finally { await close(); }
}
for (const file of FILES) {
  test(`${file}: terus lurus pada selekoh → kira semula dalam <= 5 bacaan selepas selekoh (dahulu ~8-10)`, async () => {
    const { first, cornerFix } = await straightPastTurn(file);
    assert.ok(first !== null && first - cornerFix <= 5, 'kiraan semula pada bacaan ' + first + ', selekoh dilepasi pada ' + cornerFix);
  });
  test(`${file}: banner dimalapkan bila kereta menyimpang dari laluan`, async () => {
    const { dimmed } = await straightPastTurn(file);
    assert.strictEqual(dimmed, true);
  });
}

// 3 Dis 2026 (tangkapan pemilik): tekan lama pada peta semasa panel pilihan laluan dibuka. Pop-up (Pergi ke sini / Rumah / Kerja / Kegemaran)
// diletakkan ikut tepi PETA, tetapi panel menutup bahagian bawah peta, jadi butang di bawah terpotong di belakang panel.
for (const file of FILES) for (const vector of [false, true]) test(`${file}: tekan lama semasa panel laluan tinggi — keempat-empat butang pop-up boleh ditekan (${vector ? 'peta vektor' : 'peta lama'})`, async () => {
  const { page, errors, close } = await open(file, { viewport: { width: 428, height: 747 } }, vector ? { vector: true } : undefined);
  try {
    const r = await page.evaluate(async () => {
      const w = ms => new Promise(x => setTimeout(x, ms));
      state.manualLoc = false; setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
      planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(600);
      document.getElementById('panel').style.minHeight = '560px'; await w(200);   // 2-3 kad laluan: panel > separuh skrin
      const c = map.getContainer().getBoundingClientRect();
      onLongPress(map.mouseEventToLatLng({ clientX: c.left + c.width * 0.5, clientY: c.top + 120 })); await w(500);   // tengah ruang peta di atas panel (panel bermula ~187 px)
      document.getElementById('toast').style.display = 'none';   // mesej sementara (hilang sendiri) bukan sebahagian daripada ujian
      const hit = [...document.querySelectorAll('[data-lp]')].map(b => {
        const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return b.dataset.lp + ':' + (e === b || b.contains(e));
      });
      map.closePopup(); await w(200);
      return { hit, panelBack: getComputedStyle(document.getElementById('panel')).visibility };
    });
    // Saluran uji: butang kelima "Laluan biasa" muncul semasa panel pilihan laluan
    assert.deepStrictEqual(r.hit, ['go:true', 'home:true', 'work:true', 'fav:true'].concat(file === 'IndexUji.html' ? ['biasa:true'] : []), JSON.stringify(r));
    assert.strictEqual(r.panelBack, 'visible');      // panel kembali bila pop-up ditutup
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Pemilik: pindah data dari ID lama (saluran uji sahaja dahulu). Bila Google menukar ID dan storan telefon kosong,
// token lama tiada dan "Pulihkan data anda?" tidak muncul; pemilik memilih ID lamanya dalam panel pentadbir.
for (const file of ['IndexUji.html']) test(`${file}: panel pentadbir — "Cari ID lama" menyenaraikan ID, pindah (tekan dua kali) memulihkan nama & Terkini serta-merta`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__moved = [];
      window.__override = {
        adminOverview: () => ({ activeUsers: 1, usersHour: 1, reports: 0, reportsDay: 0, shares: 0, byType: {}, quota: [], recent: [], banned: [], camSug: [] }),
        adminListIds: () => [{ id: 'g_JlbimLama12345', name: 'Suffian <b>X</b>', points: 41, reports: 27, last: Date.now() - 3600e3, hasPrefs: true }],
        adminMoveData: a => { __moved.push(a[1]); return { ok: true, points: 41 }; },
        loadPrefs: () => ({ t: Date.now() + 5000, name: 'Ali Lama', settings: {}, voice: 'ms', sound: true, hidden: false, tol: false, headup: true,
          places: { home: null, work: null, favs: [], recent: [{ title: 'Tempat Terkini Lama', sub: '', lat: 3.1, lng: 101.7 }] } })
      };
      state.isOwner = true; openAdmin();
    });
    await page.waitForSelector('[data-adm="ids"]');
    await page.click('[data-adm="ids"]');
    await page.waitForSelector('[data-adm="move"]');
    const txt = await page.textContent('#adminBody');
    assert.match(txt, /41 mata/); assert.match(txt, /27 laporan/);
    assert.ok(!(await page.$('#admIds b')), 'nama pengguna mesti melalui esc(), bukan HTML');
    await page.click('[data-adm="move"]');                       // tekan pertama: "Pasti?"
    assert.strictEqual(await page.evaluate(() => __moved.length), 0);
    await page.click('[data-adm="move"]');                       // kedua: pindah
    await page.waitForFunction(() => __moved.length === 1);
    assert.strictEqual(await page.evaluate(() => __moved[0]), 'g_JlbimLama12345');
    await page.waitForFunction(() => userName === 'Ali Lama' && places().recent.some(x => x.title === 'Tempat Terkini Lama'));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// ---- Kod pemulihan (pengguna biasa, bukan pemilik): Tetapan > Akaun > Kod pemulihan, dan pautan pada kad "Selamat datang".
// Bila ID Google bertukar dan storan telefon kosong, token lama tiada dan "Pulihkan data anda?" tidak muncul.
for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: kod pemulihan — Tetapan > Akaun memaparkan kod, memasukkan kod memulihkan nama & Terkini`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__redeemed = [];
      window.__override = {
        getRecoveryCode: () => ({ code: 'ABCD-EFGH-JKMN' }),
        redeemRecoveryCode: a => { __redeemed.push(a[1]); return { ok: true, points: 41 }; },
        loadPrefs: () => ({ t: Date.now() + 5000, name: 'Ali Lama', settings: {}, voice: 'ms', sound: true, hidden: false, tol: false, headup: true,
          places: { home: null, work: null, favs: [], recent: [{ title: 'Tempat Terkini Lama', sub: '', lat: 3.1, lng: 101.7 }] } })
      };
      state.profile = { signedIn: true, name: 'x', points: 0 };
      openSet('account');
    });
    await page.click('[data-do="recovery"]');
    await page.waitForFunction(() => document.getElementById('rcCode').textContent === 'ABCD-EFGH-JKMN');
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.getElementById('rcModal')).display), 'flex');
    await page.fill('#rcInput', 'abcd efgh jkmn');
    await page.click('#btnRcGo');
    await page.waitForFunction(() => __redeemed.length === 1);
    assert.strictEqual(await page.evaluate(() => __redeemed[0]), 'abcd efgh jkmn');   // server yang menormalkan
    await page.waitForFunction(() => userName === 'Ali Lama' && places().recent.some(x => x.title === 'Tempat Terkini Lama'));
    assert.strictEqual(await page.evaluate(() => document.getElementById('rcModal').style.display), 'none');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of ['Index.html', 'IndexUji.html']) test(`${file}: kod pemulihan — pautan pada kad "Selamat datang" membuka tetingkap kod di atasnya, dan kad ditutup selepas berjaya`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await page.evaluate(() => {
      window.__override = {
        getRecoveryCode: () => ({ code: 'ABCD-EFGH-JKMN' }),
        redeemRecoveryCode: () => ({ ok: true, points: 5 }),
        loadPrefs: () => ({ t: Date.now() + 5000, name: 'Ali Lama', settings: {}, voice: 'ms', sound: true, hidden: false, tol: false, headup: true, places: null })
      };
      userName = ''; document.getElementById('nameModal').style.display = 'flex';
    });
    await page.click('#btnNameRc');
    await page.waitForFunction(() => document.getElementById('rcCode').textContent === 'ABCD-EFGH-JKMN');
    // tetingkap kod mesti di ATAS kad "Selamat datang" (boleh disentuh)
    assert.ok(await page.evaluate(() => {
      const r = document.getElementById('btnRcGo').getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!el && !!el.closest('#rcModal');
    }));
    await page.fill('#rcInput', 'ABCD-EFGH-JKMN');
    await page.click('#btnRcGo');
    await page.waitForFunction(() => userName === 'Ali Lama' && document.getElementById('nameModal').style.display === 'none');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: "Malam sahaja" dikira semula sebaik lokasi pertama diperoleh (matahari di lokasi, bukan 7 mlm)`, async () => {
  const { page, errors, close } = await open(file, { timezoneId: 'Asia/Kuala_Lumpur' });
  try {
    const r = await page.evaluate(() => {
      Date.now = () => Date.UTC(2026, 11, 24, 11, 5);   // 7:05 mlm di KL: matahari belum terbenam (~7:12)
      S.dark = 'night'; state.me = null; applyTheme();
      const before = document.body.classList.contains('dark-map');
      setMe({ lat: 3.14, lng: 101.69, heading: null, speed: 0 });
      return { before, after: document.body.classList.contains('dark-map') };
    });
    assert.deepStrictEqual(r, { before: true, after: false });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const file of FILES) test(`${file}: kad kamera besar (jarak berkurang, hilang selepas dilepasi) & butang disorok semasa memandu`, async () => {
  const { page, errors, close } = await open(file);
  try {
    await startNav(page);
    const r = await page.evaluate(() => {
      const shown = () => getComputedStyle(document.getElementById('camCard')).display;
      showCamCard({ a: 500 }, 100);
      const a = [shown(), document.getElementById('camDist').textContent];
      updateCamCard(600);
      const b = shown();
      S.hideBtns = true; state.touchAt = 0; state.me.speed = 40; calmButtons();
      const calm = document.body.classList.contains('calm');
      state.me.speed = 0; calmButtons();
      return { a, b, calm, stopped: document.body.classList.contains('calm') };
    });
    assert.deepStrictEqual(r, { a: ['flex', '400 m'], b: 'none', calm: true, stopped: false });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// 1 Jan 2027 (tangkap skrin pemilik): kad "Selamat datang" muncul pada pengguna lama semasa membuka versi uji.
test('IndexUji.html: "Selamat datang" tidak muncul bila muat gagal; nama dipulihkan dari server', async () => {
  const { page, errors, close } = await open('IndexUji.html');
  try {
    const r = await page.evaluate(async () => {
      const kad = () => getComputedStyle(document.getElementById('nameModal')).display !== 'none';
      const cuba = async (loadPrefs) => {
        window.__override = { loadPrefs };
        prefsReady = false; userName = null; document.getElementById('nameModal').style.display = 'none';
        await loadPrefsNow();
        clearTimeout(prefsRetry);
        return [kad(), userName];
      };
      localStorage.setItem('jk_prefs_t', '100');
      return {
        gagal: await cuba(() => { throw new Error('Lambat'); }),
        baharu: await cuba(() => null),
        namaHilang: await cuba(() => ({ t: 1, name: 'Ali Lama', settings: {} }))
      };
    });
    assert.deepStrictEqual(r, { gagal: [false, null], baharu: [true, null], namaHilang: [false, 'Ali Lama'] });
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
