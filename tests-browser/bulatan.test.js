// Rakaman iPhone 27 Dis 2026 (saluran uji dahulu; disalin ke app biasa 29 Dis): arahan bulatan hilang sebaik kereta masuk, nombor susur keluar tidak
// ditunjuk, kad solat menutup peta 80 m sebelum belok, dan pil nama jalan dua baris menutup kereta.
const test = require('node:test');
const assert = require('node:assert');
const { open, polyline } = require('./harness');

const LNG = 101.7, C = 3.14518, R = 0.00018;   // bulatan jejari ~20 m, masuk di lat 3.145, keluar di 3.14536 (terus ke utara)
const ring = Array.from({ length: 13 }, (_, i) => {
  const a = (270 - i * 15) * Math.PI / 180;   // ikut arah jam (Malaysia): bawah → barat → atas
  return [C + R * Math.sin(a), LNG + R * Math.cos(a)];
});
const straight = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => [from + (to - from) * i / n, LNG]);
const PTS = straight(3.144, 3.145, 5).concat(ring.slice(1), straight(3.14536, 3.17, 100).slice(1));
const step = (text, road, lat, lng, maneuver, distM) => ({ text, road, here: road, exit: '', distText: distM + ' m', distM, lat, lng, maneuver });
const ROUTE = (text, road = 'Persiaran Negeri') => ({
  summary: 'Jalan Ujian', polyline: polyline(PTS), distanceM: 2960, distanceText: '3.0 km', durationSec: 300, durationText: '5 min', delaySec: 0,
  steps: [step('Terus ke utara', 'Persiaran Pusat Bandar', 3.144, LNG, '', 111),
    step(text, road, 3.145, LNG, 'roundabout-left', 1900),
    step('Belok kanan', 'Jalan Dua', 3.162, LNG, 'turn-right', 900),
    step('Destinasi', 'Destinasi', 3.17, LNG, '', 0)]
});

async function drive(page, text, lang, road) {
  await page.evaluate(async ([route, lang]) => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    setVoiceLang(lang); setS('prayerRemind', false); hideAsk();
    window.__route = route; state.manualLoc = false;
    setMe({ lat: 3.144, lng: 101.7, heading: 0, speed: 0, t: Date.now() }); await w(50);
    planRoute({ title: 'Ujian', lat: 3.17, lng: 101.7 }); await w(500);
    startNav(); await w(300);
  }, [ROUTE(text, road), lang]);
}
const at = (page, lat, lng) => page.evaluate(async ([lat, lng]) => {
  setMe({ lat, lng, heading: 0, speed: 8, t: Date.now(), acc: 5 });
  await new Promise(r => setTimeout(r, 400));
  const top = $('navTop'), badge = top.querySelector('.exit-badge');
  return { road: top.querySelector('.nav-road').textContent, dist: top.querySelector('.nav-dist').textContent,
    badge: badge ? badge.textContent : '' };
}, [lat, lng]);

for (const FILE of ['Index.html', 'IndexUji.html']) {

for (const [lang, text, badge] of [['ms', 'Di bulatan, ambil susur keluar ke-2 ke Persiaran Negeri', 'Keluar ke-2'],
  ['en', 'At the roundabout, take the 2nd exit onto Persiaran Negeri', '2nd exit']]) {
  test(`${FILE} (${lang}): arahan bulatan dan nombor susur keluar kekal sehingga kereta keluar bulatan`, async () => {
    const { page, errors, close } = await open(FILE);
    try {
      await drive(page, text, lang);
      let r = await at(page, 3.1445, LNG);
      assert.deepStrictEqual([r.road, r.badge], ['Persiaran Negeri', badge], 'sebelum masuk');
      for (const [la, lg] of [ring[3], ring[6], ring[9]]) {
        r = await at(page, la, lg);
        assert.deepStrictEqual([r.road, r.badge], ['Persiaran Negeri', badge], 'dalam bulatan ' + la + ': ' + r.dist);
      }
      r = await at(page, 3.1460, LNG);
      assert.deepStrictEqual([r.road, r.badge], ['Jalan Dua', ''], 'selepas keluar');
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

test(FILE + ': kad waktu solat tunggu bila belokan atau bulatan dekat, keluar selepas jauh', async () => {
  const { page, errors, close } = await open(FILE);
  try {
    await drive(page, 'Di bulatan, ambil susur keluar ke-2', 'ms');
    const card = (lat, lng) => page.evaluate(async ([lat, lng]) => {
      hideAsk(); state.prayerSaid = new Set();
      const now = Date.now(), jauh = new Date(now + 100 * 3600e3), t = {};
      ['subuh', 'zohor', 'asar', 'maghrib', 'isyak'].forEach(k => { t[k] = jauh; });
      t.asar = new Date(now);
      state.prayerCache = { day: new Date(now + 8 * 3600e3).toISOString().slice(0, 10), lat, lng, t };
      setS('prayerRemind', true);
      setMe({ lat, lng, heading: 0, speed: 8, t: now, acc: 5 });
      await new Promise(r => setTimeout(r, 200));
      const shown = $('askCard').style.display !== 'none' && /Asar/.test($('askCard').textContent);
      setS('prayerRemind', false); hideAsk();
      return shown;
    }, [lat, lng]);
    assert.strictEqual(await card(3.1445, LNG), false, '55 m sebelum bulatan');
    assert.strictEqual(await card(ring[6][0], ring[6][1]), false, 'dalam bulatan');
    assert.strictEqual(await card(3.1480, LNG), true, '1.5 km sebelum belokan seterusnya');
    assert.strictEqual(await card(3.1612, LNG), false, '90 m sebelum belok kanan');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

test(FILE + ': pil nama jalan bertukar jadi dua baris TIDAK menutup kereta (tanpa menunggu bacaan GPS seterusnya)', async () => {
  const { page, errors, close } = await open(FILE, { viewport: { width: 428, height: 747 } });   // kawasan web iPhone pemilik
  try {
    await drive(page, 'Di bulatan', 'ms');
    const r = await page.evaluate(async () => {
      const w = () => new Promise(r => setTimeout(r, 900));
      hideAsk();
      const look = () => ({ car: document.querySelector('.me-arrow').getBoundingClientRect().bottom,
        pill: $('street').getBoundingClientRect().top, h: $('street').offsetHeight });
      setStreet('Jalan A'); followMe(false); await w();
      const short = look();
      setStreet('Persiaran Pusat Bandar Seri Putra'); await w();
      return { short, long: look() };
    });
    assert.ok(r.long.h > r.short.h + 10, 'pil jadi dua baris: ' + r.short.h + ' → ' + r.long.h);
    assert.ok(r.short.car <= r.short.pill + 6, 'kereta di atas pil pendek: ' + JSON.stringify(r.short));
    assert.ok(r.long.car <= r.long.pill + 6, 'kereta di atas pil dua baris: ' + JSON.stringify(r.long));
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Rakaman 4: had 90 dalam peta tamat 749 m sebelum bulatan, lalu tanda hilang pada 450 m walaupun masih jalan yang sama.
test(FILE + ': tanda had laju kekal di jalan yang sama (maks 1 km selepas data tamat), hilang selepas belok / bulatan', async () => {
  const { page, errors, close } = await open(FILE);
  try {
    await drive(page, 'Di bulatan, ambil susur keluar ke-2', 'ms');
    const limit = (lat, lng) => page.evaluate(async ([lat, lng]) => {
      setS('speedLimit', -1);
      state.slRoute = state.routes[state.selRoute]; state.slBusy = true;   // jangan muat data had laju sebenar
      for (let la = Math.max(state.me.lat, 3.1454); ; la += 0.0008) {   // ~89 m setiap bacaan: kedudukan tidak boleh melompat jauh
        setMe({ lat: Math.min(la, lat), lng, heading: 0, speed: 20, t: Date.now(), acc: 5 });
        await new Promise(r => setTimeout(r, 30));
        if (la >= lat) break;
      }
      return state.roadLimit;
    }, [lat, lng]);
    // Data 90 hanya 100 m selepas masuk bulatan (kemudian kosong), dan sekali lagi sebelum belok kanan di 3.162
    await page.evaluate(() => {
      const r = state.routes[state.selRoute];
      state.slRoute = r;
      state.slInt = [{ s: r.steps[1].at + 100, e: r.steps[1].at + 200, v: 90, off: 0 }]; state.slBusy = true;
    });
    assert.strictEqual(await limit(3.14620, LNG), 90, 'ada data');
    assert.strictEqual(await limit(3.15200, LNG), 90, '~580 m selepas data tamat, jalan sama');
    assert.strictEqual(await limit(3.15900, LNG), 0, '> 1 km selepas data tamat');
    await page.evaluate(() => { const r = state.routes[state.selRoute]; state.slInt = [{ s: r.steps[2].at - 300, e: r.steps[2].at - 200, v: 90, off: 0 }]; });
    assert.strictEqual(await limit(3.15980, LNG), 90, 'ada data sebelum belok');
    assert.strictEqual(await limit(3.16160, LNG), 90, '~200 m selepas data tamat');
    assert.strictEqual(await limit(3.16350, LNG), 0, 'selepas belok: peraturan 300 m');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Rakaman 27 Dis 2026 petang (2026.12.27-e): Google tiada nama jalan → ayat penuh di sebelah lencana jadi 5 baris,
// dan jarak melompat 10 m → 100 m sebaik masuk bulatan.
for (const [lang, text, label, now] of [['ms', 'Di bulatan, ambil susur keluar ke-2', 'Bulatan', 'Sekarang'],
  ['en', 'At the roundabout, take the 2nd exit', 'Roundabout', 'Now']]) {
  test(`${FILE} (${lang}): bulatan tanpa nama jalan = banner pendek; dalam bulatan jarak "${now}", tidak melompat`, async () => {
    const { page, errors, close } = await open(FILE);
    try {
      await drive(page, text, lang, '');
      let r = await at(page, 3.1445, LNG);
      assert.strictEqual(r.road, label, 'sebelum masuk');
      assert.match(r.dist, /^\d+ m$/);
      for (const [la, lg] of [[3.14495, LNG], ring[3], ring[9]]) {
        r = await at(page, la, lg);
        assert.deepStrictEqual([r.road, r.dist], [label, now], 'di bulatan ' + la);
      }
      r = await at(page, 3.1460, LNG);
      assert.match(r.dist, /km$/, 'selepas keluar: jarak ke belokan seterusnya');
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

// Rakaman 27 Dis 2026 petang: "Kamera tadi masih ada?" menutup kereta 60–80 m sebelum belok.
test(FILE + ': soalan "kamera masih ada?" tunggu bila belokan dekat; dibatalkan jika sudah > 1 km', async () => {
  const { page, errors, close } = await open(FILE);
  try {
    await drive(page, 'Di bulatan, ambil susur keluar ke-2', 'ms');
    const card = (lat, lng, lepas) => page.evaluate(async ([lat, lng, lepas]) => {
      for (let la = Math.min(state.me.lat + 0.0008, lat); ; la = Math.min(la + 0.0008, lat)) {   // ~89 m setiap bacaan
        setMe({ lat: la, lng, heading: 0, speed: 8, t: Date.now(), acc: 5 });
        await new Promise(r => setTimeout(r, 30));
        if (la >= lat) break;
      }
      hideAsk();
      if (lepas) state.camPass = [{ id: 'c' + lepas, a: state.meAlong - lepas, lat, lng, navId: state.navId }];
      checkCamGone(state.meAlong);
      const shown = $('askCard').style.display !== 'none' && /Kamera/.test($('askCard').textContent);
      hideAsk();
      return shown;
    }, [lat, lng, lepas]);
    assert.strictEqual(await card(3.1445, LNG, 100), false, '55 m sebelum bulatan');
    assert.strictEqual(await card(3.1480, LNG, 0), true, 'soalan yang sama keluar selepas jauh dari belokan');
    assert.strictEqual(await card(3.1500, LNG, 1100), false, 'sudah 1.1 km selepas kamera');
    assert.strictEqual(await page.evaluate(() => state.camPass.length), 0);
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}

for (const FILE of ['Index.html', 'IndexUji.html']) {
// Rakaman 29 Dis 2026: had 90 jalan besar masih terpapar selepas belok ke jalan kecil (saluran uji dahulu; disalin ke app biasa).
test(FILE + ': tanda had laju hilang TERUS selepas belok / masuk bulatan ke bahagian tanpa data', async () => {
  const { page, errors, close } = await open(FILE);
  try {
    await drive(page, 'Di bulatan, ambil susur keluar ke-2', 'ms');
    const data = (k, from, to) => page.evaluate(([k, from, to]) => {
      setS('speedLimit', -1);
      const r = state.routes[state.selRoute];
      state.slRoute = r; state.slBusy = true;   // jangan muat data had laju sebenar
      state.slInt = [{ s: r.steps[k].at + from, e: r.steps[k].at + to, v: 90, off: 0 }];
    }, [k, from, to]);
    const limit = async (lat, lng = LNG) => { await at(page, lat, lng); return page.evaluate(() => state.roadLimit); };
    // Data tamat betul-betul di mulut bulatan
    await data(1, -90, 0);
    assert.strictEqual(await limit(3.1445), 90, 'sebelum bulatan');
    assert.strictEqual(await limit(...ring[4]), 90, '~20 m ke dalam: hujung data');
    assert.strictEqual(await limit(3.14560), 0, 'sudah melepasi bulatan');
    // Data tamat 100 m sebelum belok kanan (3.162)
    for (let la = 3.1464; la < 3.1603; la += 0.0008) await limit(la);
    await data(2, -200, -100);
    assert.strictEqual(await limit(3.16040), 90, 'ada data');
    for (const la of [3.1611, 3.1616]) assert.strictEqual(await limit(la), 90, 'sebelum belok, jalan sama');
    assert.strictEqual(await limit(3.16220), 0, '~20 m selepas belok');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}
