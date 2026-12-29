// Rakaman iPhone 28 Dis 2026 (saluran uji dahulu; disalin ke app biasa 29 Dis): laluan bermula DI BELAKANG kereta. Banner hanya pudar dengan "belok kiri"
// yang jaraknya makin jauh (740 m → 1.0 km), tidak pernah menyuruh pusing balik, dan pil kekal nama jalan lama.
const test = require('node:test');
const assert = require('node:assert');
const { open, polyline } = require('./harness');

const LNG = 101.7;
const line = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
// Laluan: dari kereta ke SELATAN 1.1 km, kemudian belok ke timur
const PTS = line([3.150, LNG], [3.140, LNG], 40).concat(line([3.140, LNG], [3.140, 101.71], 40).slice(1));
const step = (text, road, lat, lng, maneuver, distM) => ({ text, road, here: road, exit: '', distText: distM + ' m', distM, lat, lng, maneuver });
const ROUTE = {
  summary: 'Jalan Ujian', polyline: polyline(PTS), distanceM: 2220, distanceText: '2.2 km', durationSec: 300, durationText: '5 min', delaySec: 0,
  steps: [step('Terus ke selatan', 'Jalan Lama', 3.150, LNG, '', 1110),
    step('Belok kiri', 'Jalan Lima', 3.140, LNG, 'turn-left', 1110),
    step('Destinasi', 'Destinasi', 3.140, 101.71, '', 0)]
};

async function start(page, lang) {
  await page.evaluate(async ([route, lang]) => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    setVoiceLang(lang); setS('prayerRemind', false); hideAsk();
    window.__route = route; state.manualLoc = false;
    window.__override = { whereAmI: () => ({ road: 'Jalan Permulaan' }) };
    setMe({ lat: 3.150, lng: 101.7, heading: 180, speed: 0, t: Date.now() }); await w(50);
    planRoute({ title: 'Ujian', lat: 3.140, lng: 101.71 }); await w(500);
    startNav(); await w(300);
    window.__override.whereAmI = () => ({ road: 'Jln Indah Puteri' });
    state.lastStreet.t -= 60000;   // anggap seminit sudah berlalu sejak carian nama jalan terakhir
  }, [ROUTE, lang]);
}
const go = (page, lat, heading, speed) => page.evaluate(async ([lat, heading, speed]) => {
  setMe({ lat, lng: 101.7, heading, speed, t: Date.now(), acc: 5 });
  await new Promise(r => setTimeout(r, 300));
  const top = $('navTop'), dist = top.querySelector('.nav-dist');
  return { road: top.querySelector('.nav-road').textContent, dist: dist ? dist.textContent : '',
    faded: top.classList.contains('off'), pill: $('street').textContent };
}, [lat, heading, speed]);

for (const FILE of ['Index.html', 'IndexUji.html']) {
for (const [lang, text] of [['ms', 'Pusing balik bila selamat'], ['en', 'Turn around when safe']]) {
  test(`${FILE} (${lang}): laluan di belakang kereta → "${text}", pil tunjuk jalan sebenar; hilang selepas pusing`, async () => {
    const { page, errors, close } = await open(FILE);
    try {
      await start(page, lang);
      let r;
      for (const lat of [3.1504, 3.1508, 3.1512, 3.1516]) r = await go(page, lat, 0, 36);   // memandu ke utara
      assert.deepStrictEqual([r.road, r.dist, r.faded], [text, '', false]);
      assert.strictEqual(r.pill, 'Jln Indah Puteri');
      r = await go(page, 3.1516, 0, 0);                                                     // berhenti: arahan kekal
      assert.strictEqual(r.road, text);
      for (const lat of [3.1510, 3.1502, 3.1495, 3.1488]) r = await go(page, lat, 180, 36); // sudah pusing
      assert.deepStrictEqual([r.road, r.pill], ['Jalan Lima', 'Jalan Lama']);
      assert.match(r.dist, /m$|km$/);
      assert.deepStrictEqual(errors, []);
    } finally { await close(); }
  });
}

test(FILE + ': memandu mengikut laluan tidak pernah diminta pusing balik', async () => {
  const { page, errors, close } = await open(FILE);
  try {
    await start(page, 'ms');
    for (const lat of [3.1496, 3.1492, 3.1488]) {
      const r = await go(page, lat, 180, 36);
      assert.deepStrictEqual([r.road, r.pill], ['Jalan Lima', 'Jalan Lama']);
    }
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});

// Rakaman 29 Dis 2026: laluan asal ke belakang, pemandu terus ke depan, laluan baharu ke depan. Banner sempat menyuruh patah balik ~5 s.
const DEPAN = {
  summary: 'Jalan Depan', polyline: polyline(line([3.1506, LNG], [3.160, LNG], 40)), distanceM: 1050, distanceText: '1.0 km',
  durationSec: 120, durationText: '2 min', delaySec: 0,
  steps: [step('Terus ke utara', 'Jalan Utara', 3.1506, LNG, '', 1050), step('Destinasi', 'Destinasi', 3.160, LNG, '', 0)]
};

test(FILE + ': tunggu laluan baharu dahulu; jika ia ke depan, tidak pernah diminta pusing balik', async () => {
  const { page, errors, close } = await open(FILE);
  try {
    await start(page, 'ms');
    await page.evaluate(route => { window.__route = route; window.__lat = 2000; }, DEPAN);   // Apps Script lambat menjawab
    const roads = [];
    for (const lat of [3.1503, 3.1506, 3.1509, 3.1512]) roads.push((await go(page, lat, 0, 36)).road);
    await page.waitForTimeout(2500);
    for (const lat of [3.1516, 3.1520]) roads.push((await go(page, lat, 0, 36)).road);
    assert.ok(!roads.includes('Pusing balik bila selamat'), roads.join(' | '));
    assert.strictEqual(roads[roads.length - 1], 'Destinasi');
    assert.deepStrictEqual(errors, []);
  } finally { await close(); }
});
}
