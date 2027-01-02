const test = require('node:test');
const assert = require('node:assert');
const { loadCode } = require('./helpers');

test('tetapan di server menyimpan "Terkini" (maks 8, dibersihkan) — iPhone boleh membuang storan pelayar', () => {
  const { ctx } = loadCode();
  const recent = Array.from({ length: 10 }, (_, i) => ({ title: 'Tempat ' + i + '<b>', sub: 'x', lat: 3 + i / 100, lng: 101.7 }));
  recent.push({ title: 'Rosak', lat: 'abc', lng: 999 });
  ctx.savePrefs('g_A', JSON.stringify({ places: { home: null, work: null, favs: [], recent } }));
  const p = JSON.parse(JSON.stringify(ctx.loadPrefs('g_A')));
  assert.strictEqual(p.places.recent.length, 8);
  assert.strictEqual(p.places.recent[0].title, 'Tempat 0b');           // < > dibuang
  assert.ok(p.places.recent.every(r => Number.isFinite(r.lat) && Number.isFinite(r.lng)));
});

test('tetapan di server menyimpan "lokasi pernah dibenarkan" (geoOk): hanya benar jika true tepat; selainnya false', () => {
  const { ctx } = loadCode();
  ctx.savePrefs('g_A', JSON.stringify({ geoOk: true }));
  assert.strictEqual(ctx.loadPrefs('g_A').geoOk, true);
  ctx.savePrefs('g_B', JSON.stringify({ geoOk: 'ya' }));
  assert.strictEqual(ctx.loadPrefs('g_B').geoOk, false);
  ctx.savePrefs('g_C', JSON.stringify({}));
  assert.strictEqual(ctx.loadPrefs('g_C').geoOk, false);
});

test('pelayar kosong tidak memadam Rumah / Kerja / Kegemaran di server (30 Dis 2026)', () => {
  const { ctx } = loadCode();
  const P = (title, lat) => ({ title, sub: '', lat, lng: 101.7 });
  const penuh = { home: P('Rumah', 3.1), work: P('Kerja', 3.2), favs: [P('Kegemaran', 3.3)], recent: [P('Lama', 3.4)] };
  ctx.savePrefs('g_A', JSON.stringify({ t: 1000, places: penuh }));
  ctx.savePrefs('g_A', JSON.stringify({ t: 2000, places: { home: null, work: null, favs: [], recent: [P('Baharu', 3.5)] } }));
  const p = JSON.parse(JSON.stringify(ctx.loadPrefs('g_A')));
  assert.deepStrictEqual([p.places.home.title, p.places.work.title, p.places.favs.length], ['Rumah', 'Kerja', 1]);
  assert.deepStrictEqual(p.places.recent.map(x => x.title), ['Baharu', 'Lama']);
  assert.strictEqual(p.t, 2001);   // lebih baharu daripada telefon kosong itu, jadi dimuatkan semula
  // Perubahan biasa tetap disimpan; segerak dimatikan (places: null) tetap memadam
  ctx.savePrefs('g_A', JSON.stringify({ t: 3000, places: { home: P('Rumah baharu', 3.6), work: null, favs: [], recent: [] } }));
  assert.strictEqual(ctx.loadPrefs('g_A').places.work, null);
  ctx.savePrefs('g_A', JSON.stringify({ t: 4000, places: null }));
  assert.strictEqual(ctx.loadPrefs('g_A').places, null);
});

test('pelayar kosong tidak menimpa nama & tetapan di server (1 Jan 2027)', () => {
  const { ctx } = loadCode();
  const baca = () => { const p = ctx.loadPrefs('g_A'); return [p.name, p.settings.childReminder, p.settings.trips, p.hidden]; };
  const sama = x => assert.deepStrictEqual(JSON.parse(JSON.stringify(baca())), x);
  const hantar = (t, name, childReminder, trips, hidden) =>
    ctx.savePrefs('g_A', JSON.stringify({ t, name, hidden, settings: { childReminder, trips } }));
  hantar(1000, 'Sufi', true, 72, true);
  hantar(2000, 'Pemandu', false, 0, false);   // storan kosong
  sama(['Sufi', true, 72, true]);
  assert.strictEqual(ctx.loadPrefs('g_A').t, 2001);
  hantar(3000, '', false, 1, false);          // storan kosong, sudah sekali memandu
  sama(['Sufi', true, 72, true]);
  hantar(4000, 'Baharu', false, 72, false);   // perubahan biasa tetap disimpan
  sama(['Baharu', false, 72, false]);
});

test('laluan biasa disimpan di server; app biasa & telefon kosong tidak memadamnya (2 Jan 2027)', () => {
  const { ctx } = loadCode();
  const b = [{ dest: { title: 'Rumah', lat: 2.805, lng: 101.7135 }, via: { lat: 2.804, lng: 101.709 } }];
  const baca = () => JSON.parse(JSON.stringify(ctx.loadPrefs('g_A').biasa));
  const hantar = x => ctx.savePrefs('g_A', JSON.stringify(Object.assign({ name: 'Sufi', settings: { trips: 72 } }, x)));
  hantar({ t: 1000, biasa: b.concat([{ dest: { lat: 999, lng: 0 }, via: {} }]) });
  assert.deepStrictEqual(baca(), b);
  hantar({ t: 2000 });                                              // app biasa: medan tiada
  assert.deepStrictEqual(baca(), b);
  hantar({ t: 3000, name: 'Pemandu', settings: { trips: 0 }, biasa: [] });   // storan kosong
  assert.deepStrictEqual(baca(), b);
  hantar({ t: 4000, biasa: [] });                                   // dipadam sendiri
  assert.deepStrictEqual(baca(), []);
});
