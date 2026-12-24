// Naik taraf 24 Dis 2026 (saluran uji, kemudian app biasa): butang navigasi di bawah, Penglihatan tinggi, peta kurang serabut semasa memandu.
const test = require('node:test');
const assert = require('node:assert');
const { open } = require('./harness');

const drive = page => page.evaluate(async () => {
  const w = ms => new Promise(r => setTimeout(r, ms));
  state.manualLoc = false;
  setMe({ lat: 3.1, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
  planRoute({ title: 'Ujian', lat: 3.2, lng: 101.7 }); await w(500);
  startNav(); await w(300);
});

for (const FILE of ['Index.html', 'IndexUji.html']) {
for (const [w, h, big] of [[390, 844, false], [360, 740, false], [390, 844, true], [320, 568, false]]) {
  test(`${FILE}: navigasi potret ${w}x${h}${big ? ' teks Besar' : ''}: butang dalam satu baris di bawah, tiada bertindih`, async () => {
    const { page, errors, close } = await open(FILE, { viewport: { width: w, height: h } });
    try {
      await page.waitForFunction(() => window.__appStarted === true);
      // Peringatan solat ikut jam sebenar: dimatikan supaya ujian susun atur tidak bergantung pada masa CI (gagal di CI 24 Dis 2026)
      await page.evaluate(() => { setS('prayerRemind', false); hideAsk(); });
      if (big) await page.evaluate(() => setS('textSize', 'large'));
      await drive(page);
      await page.evaluate(() => hideAsk());
      await page.evaluate(async () => {
        $('street').textContent = 'Lebuhraya Putrajaya - Cyberjaya'; layout();
        await new Promise(r => setTimeout(r, 200));
      });
      const r = await page.evaluate(() => {
        const box = id => { const b = document.getElementById(id).getBoundingClientRect(); return { id, l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        return { items: ['btnCompass', 'btnSound', 'btnAlong', 'btnShareTrip', 'btnReport', 'speedo', 'street'].map(box),
          panel: box('panel'), nav: box('navTop'), H: innerHeight, W: innerWidth,
          hit: ['btnCompass', 'btnSound', 'btnAlong', 'btnShareTrip', 'btnReport'].map(id => {
            const b = document.getElementById(id).getBoundingClientRect();
            const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
            return document.getElementById(id).contains(el) || (el && (el.closest('[id]') || {}).id);
          }) };
      });
      const row = r.items.slice(0, 4);
      row.forEach(b => {
        assert.ok(b.t > r.H / 2, b.id + ' di bahagian bawah skrin: ' + b.t);
        assert.ok(Math.abs(b.t - row[0].t) < 1, b.id + ' sebaris');
      });
      assert.deepStrictEqual(r.hit, [true, true, true, true, true], 'semua butang boleh ditekan');
      r.items.forEach((a, i) => {
        assert.ok(a.l >= 0 && a.r <= r.W, a.id + ' dalam skrin');
        assert.ok(a.b <= r.panel.t + 1, a.id + ' di atas panel ETA: ' + a.b + ' / ' + r.panel.t);
        assert.ok(a.t >= r.nav.b, a.id + ' di bawah papan tanda');
        r.items.slice(i + 1).forEach(b => assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, a.id + ' bertindih ' + b.id));
      });
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

test(FILE + ': Penglihatan tinggi: laluan dan kereta ungu; dimatikan = biru semula; tetapan diingat', async () => {
  const { page, errors, close } = await open(FILE);
  try {
    await page.waitForFunction(() => window.__appStarted === true);
    await drive(page);
    const look = () => page.evaluate(() => ({ route: state.routeLayers[0].options.color,
      car: document.querySelector('.me-arrow svg').innerHTML }));
    let r = await look();
    assert.strictEqual(r.route, '#b366ff');
    assert.match(r.car, /#9333ea/);
    await page.evaluate(() => setS('hiVis', false));
    r = await look();
    assert.strictEqual(r.route, '#33ccff');
    assert.match(r.car, /#33ccff/);
    assert.strictEqual(await page.evaluate(() => buildPrefs().settings.hiVis), false);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

const bg = page => page.evaluate(() => String(map._ml.getPaintProperty('bg', 'background-color')));
const lum = c => { const v = c.match(/[\d.]+/g).map(Number); return (0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]) / 255; };

test(FILE + ': vektor Penglihatan tinggi: siang kelabu lembut, malam hampir hitam, dimatikan = warna asal', async () => {
  const { page, errors, close } = await open(FILE, null, { vector: true });
  try {
    await page.waitForFunction(() => window.__glReady === true, null, { timeout: 15000 });
    await page.evaluate(() => setS('dark', 'never'));
    const day = await bg(page);
    assert.ok(lum(day) > 0.6 && lum(day) < 0.87, 'kelabu lembut: ' + day);
    await page.evaluate(() => setS('dark', 'always'));
    const night = await bg(page);
    assert.ok(lum(night) < 0.12, 'hampir hitam: ' + night);
    await page.evaluate(() => { setS('hiVis', false); setS('dark', 'never'); });
    assert.strictEqual(await bg(page), '#e8e4d8');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test(FILE + ': vektor memandu: label kedai & kampung disorok, nama jalan besar tebal; tamat navigasi = asal', async () => {
  const { page, errors, close } = await open(FILE, null, { vector: true, labels: true });
  try {
    await page.waitForFunction(() => window.__glReady === true, null, { timeout: 15000 });
    const look = () => page.evaluate(() => {
      const m = map._ml, vis = id => m.getLayoutProperty(id, 'visibility') || 'visible';
      return { poi: vis('poi_r1'), village: vis('label_village'), city: vis('label_city'), road: vis('highway-name-major'),
        size: m.getLayoutProperty('highway-name-major', 'text-size'), font: m.getLayoutProperty('highway-name-major', 'text-font') };
    });
    const before = await look();
    await drive(page);
    const on = await look();
    assert.deepStrictEqual([on.poi, on.village, on.city, on.road], ['none', 'none', 'visible', 'visible']);
    assert.ok(on.size[4] > before.size[4] && on.size[6] > before.size[6], 'nama jalan lebih besar');
    assert.deepStrictEqual(on.font, ['Noto Sans Bold']);
    await page.evaluate(() => setS('lessClutter', false));
    assert.deepStrictEqual(await look(), before);
    await page.evaluate(() => setS('lessClutter', true));
    await page.evaluate(() => cancelRoute());
    await page.waitForTimeout(100);
    assert.deepStrictEqual(await look(), before);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

for (const big of [false, true]) {
  test(`${FILE}: navigasi potret${big ? ' teks Besar' : ''}: kad soalan (cth. waktu solat) tidak menutup baris butang`, async () => {
    const { page, errors, close } = await open(FILE, { viewport: { width: 390, height: 844 } });
    try {
      await page.waitForFunction(() => window.__appStarted === true);
      if (big) await page.evaluate(() => setS('textSize', 'large'));
      await drive(page);
      const r = await page.evaluate(async () => {
        showAsk({ icon: '🕌', text: 'Masuk waktu Maghrib', sub: 'Cari masjid berdekatan?', yes: 'Cari masjid', no: 'Tutup', ms: 60000 });
        await new Promise(x => setTimeout(x, 200));
        return { top: $('askCard').getBoundingClientRect().top, hit: ['btnCompass', 'btnSound', 'btnAlong', 'btnShareTrip', 'btnReport'].map(id => {
          const b = $(id).getBoundingClientRect();
          return $(id).contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
        }) };
      });
      assert.deepStrictEqual(r.hit, [true, true, true, true, true]);
      assert.ok(r.top >= 0, 'kad dalam skrin: ' + r.top);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

// Tangkapan iPhone pemilik 24 Dis 2026: anak panah kereta tersorok di belakang label nama jalan yang dinaikkan
for (const [name, extra, street] of [['peta lama', undefined, 'Jalan IK 3/2A'], ['peta vektor condong', { vector: true }, 'Jalan IK 3/2A'],
  ['nama jalan dua baris', { vector: true }, 'Lebuhraya Kuala Lumpur - Karak / Jalan Kuantan']]) {
  test(`${FILE}: navigasi potret (${name}): kereta di atas label nama jalan, tidak tersorok`, async () => {
    const { page, errors, close } = await open(FILE, { viewport: { width: 428, height: 748 } }, extra);
    try {
      await page.waitForFunction(() => window.__appStarted === true && (!window.__GL || window.__glReady === true), null, { timeout: 15000 });
      await page.evaluate(() => { setS('prayerRemind', false); hideAsk(); });
      await drive(page);
      await page.evaluate(async s => {
        const w = ms => new Promise(r => setTimeout(r, ms));
        hideAsk(); $('street').textContent = s;
        $('panel').style.paddingBottom = '34px'; layout();   // jalur bawah iPhone meninggikan panel ETA
        followMe(true); await w(1500);
      }, street);
      const r = await page.evaluate(() => {
        const car = document.querySelector('.me-arrow svg').getBoundingClientRect(), st = $('street').getBoundingClientRect();
        return { carTop: car.top, carBottom: car.bottom, street: st.top, H: innerHeight };
      });
      assert.ok(r.carBottom <= r.street, 'bawah kereta ' + r.carBottom + ' mesti di atas label ' + r.street);
      assert.ok(r.carTop > r.H / 2, 'kereta masih di separuh bawah: ' + r.carTop);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}
}
