const test = require('node:test');
const assert = require('node:assert');
const { loadCode } = require('./helpers');

const idOf = t => String(t).split('.')[0];
const FORMAT = /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;   // tanpa I, L, O, 0, 1 (mudah keliru)

/**
 * Kod pemulihan (9 Dis 2026): Google menukar ID `g_` setiap ~30 hari dan iPhone kadang membuang storan, jadi token lama
 * tiada dan "Pulihkan data anda?" tidak muncul. Pengguna biasa tiada cara memulihkan data. Kini mereka boleh mencatat
 * satu kod (stabil walaupun ID bertukar kerana barisnya ikut data) dan memasukkannya selepas ID bertukar.
 */
function setup() {
  const env = loadCode();
  env.ctx.verify_ = env.ctx.realVerify_;
  env.stats = env.sheet('SHEET_STATS');
  env.prefs = env.sheet('SHEET_PREFS');
  env.login = key => { env.session.key = key; return env.ctx.getSession(null); };
  const day = 864e5;
  const a = env.login('kunci-1');
  env.tokenA = a.token; env.idA = idOf(a.token);
  env.stats.appendRow([env.idA, 'Ali', 3, 2, 1, new Date(env.clock.now - 200 * day), new Date(env.clock.now - day)]);   // 41 mata
  env.prefs.appendRow([env.idA, '{"t":1,"name":"Ali"}', new Date(env.clock.now - day)]);
  return env;
}

test('getRecoveryCode: kod berformat mudah dibaca, sama setiap kali, dan tidak disimpan terang dalam hamparan', () => {
  const env = setup();
  const r = env.ctx.getRecoveryCode(env.tokenA);
  assert.match(r.code, FORMAT);
  assert.strictEqual(env.ctx.getRecoveryCode(env.tokenA).code, r.code);
  const rc = env.sheet('SHEET_RECOVERY');
  assert.strictEqual(rc.data().length, 1);
  assert.strictEqual(rc.data()[0][0], env.idA);
  assert.ok(!JSON.stringify(rc.data()).includes(r.code.replace(/-/g, '')), 'kod tidak boleh tersimpan terang');
});

test('getRecoveryCode: dua pengguna mendapat kod berlainan', () => {
  const env = setup();
  const a = env.ctx.getRecoveryCode(env.tokenA).code;
  const b = env.ctx.getRecoveryCode(env.login('kunci-2').token).code;
  assert.notStrictEqual(a, b);
});

test('tetamu (a_) tidak boleh mendapat atau menebus kod', () => {
  const env = setup();
  env.session.key = null;
  const g = env.ctx.getSession(null).token;
  assert.match(idOf(g), /^a_/);
  assert.throws(() => env.ctx.getRecoveryCode(g), /Log masuk/);
  assert.throws(() => env.ctx.redeemRecoveryCode(g, 'AAAA-AAAA-AAAA'), /Log masuk/);
});

test('tebus: selepas ID bertukar, kod memulihkan mata & data ke ID baharu (huruf kecil & jarak diterima)', () => {
  const env = setup();
  const code = env.ctx.getRecoveryCode(env.tokenA).code;
  const b = env.login('kunci-2'), idB = idOf(b.token);
  const r = env.ctx.redeemRecoveryCode(b.token, ' ' + code.toLowerCase().replace(/-/g, ' ') + ' ');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.points, 41);
  assert.strictEqual(JSON.stringify(env.stats.data().map(x => [x[0], x[1], x[2]])), JSON.stringify([[idB, 'Ali', 3]]));
  assert.strictEqual(JSON.stringify(env.prefs.data().map(x => x[0])), JSON.stringify([idB]));
});

test('kod yang sama masih sah selepas ID bertukar lagi (baris kod ikut data)', () => {
  const env = setup();
  const code = env.ctx.getRecoveryCode(env.tokenA).code;
  const b = env.login('kunci-2');
  env.ctx.redeemRecoveryCode(b.token, code);
  assert.strictEqual(env.ctx.getRecoveryCode(b.token).code, code, 'kod tidak berubah selepas pindah');
  const c = env.login('kunci-3'), idC = idOf(c.token);
  const r = env.ctx.redeemRecoveryCode(c.token, code);
  assert.strictEqual(r.points, 41);
  assert.strictEqual(JSON.stringify(env.stats.data().map(x => x[0])), JSON.stringify([idC]));
  assert.strictEqual(env.sheet('SHEET_RECOVERY').data().length, 1);
  assert.strictEqual(env.sheet('SHEET_RECOVERY').data()[0][0], idC);
});

test('pengguna melihat kod di ID baharu dahulu (kod lain), kemudian menebus kod lama: kod lama menang, satu baris sahaja', () => {
  const env = setup();
  const oldCode = env.ctx.getRecoveryCode(env.tokenA).code;
  const b = env.login('kunci-2'), idB = idOf(b.token);
  const newCode = env.ctx.getRecoveryCode(b.token).code;
  assert.notStrictEqual(newCode, oldCode);
  env.ctx.redeemRecoveryCode(b.token, oldCode);
  const rows = env.sheet('SHEET_RECOVERY').data();
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0][0], idB);
  assert.strictEqual(env.ctx.getRecoveryCode(b.token).code, oldCode);
});

test('kod salah ditolak dan data tidak berubah', () => {
  const env = setup();
  env.ctx.getRecoveryCode(env.tokenA);
  const b = env.login('kunci-2');
  assert.throws(() => env.ctx.redeemRecoveryCode(b.token, 'ABCD-EFGH-JKMN'), /Kod pemulihan tidak sah/);
  assert.throws(() => env.ctx.redeemRecoveryCode(b.token, 'pendek'), /Kod pemulihan tidak sah/);
  assert.throws(() => env.ctx.redeemRecoveryCode(b.token, ''), /Kod pemulihan tidak sah/);
  assert.strictEqual(env.stats.data()[0][0], env.idA);
});

test('menebus kod milik akaun semasa ditolak', () => {
  const env = setup();
  const code = env.ctx.getRecoveryCode(env.tokenA).code;
  assert.throws(() => env.ctx.redeemRecoveryCode(env.tokenA, code), /milik akaun anda sekarang/);
});

test('kod untuk ID yang datanya sudah dipadam: tiada apa-apa untuk dipulihkan', () => {
  const env = setup();
  const code = env.ctx.getRecoveryCode(env.tokenA).code;
  env.stats.deleteRow(2); env.prefs.deleteRow(2);
  const b = env.login('kunci-2');
  assert.throws(() => env.ctx.redeemRecoveryCode(b.token, code), /Tiada data untuk dipulihkan/);
});

test('had cubaan: 5 setiap jam seorang (menyekat tekaan kod)', () => {
  const env = setup();
  env.ctx.getRecoveryCode(env.tokenA);
  const b = env.login('kunci-2');
  for (let i = 0; i < 5; i++) assert.throws(() => env.ctx.redeemRecoveryCode(b.token, 'ABCD-EFGH-JKMN'), /Kod pemulihan tidak sah/);
  assert.throws(() => env.ctx.redeemRecoveryCode(b.token, 'ABCD-EFGH-JKMN'), /Terlalu banyak/);
});

test('sekatan (ban) ID lama dibawa ke ID baharu bila kod ditebus (kod tidak boleh dijadikan jalan keluar daripada sekatan)', () => {
  const env = setup();
  const code = env.ctx.getRecoveryCode(env.tokenA).code;
  env.props.BANNED = JSON.stringify([env.idA]);
  env.cache.put('banned', env.props.BANNED, 600);   // seperti selepas pentadbir menyekat (cache dikemas kini)
  const b = env.login('kunci-2');
  env.ctx.redeemRecoveryCode(b.token, code);
  assert.ok(JSON.parse(env.props.BANNED).includes(idOf(b.token)));
  assert.throws(() => env.ctx.verify_(b.token), /disekat/);
});

test('cleanup: baris kod tanpa data (> 7 hari) dibuang; yang ada data kekal', () => {
  const env = setup();
  env.ctx.getRecoveryCode(env.tokenA);                                   // ada data (stats + prefs)
  const x = env.login('kunci-x');
  env.ctx.getRecoveryCode(x.token);                                       // tiada data
  const rc = env.sheet('SHEET_RECOVERY');
  assert.strictEqual(rc.data().length, 2);
  env.clock.now += 8 * 864e5;
  env.session.email = env.session.owner;
  env.ctx.cleanup({});
  const left = env.sheet('SHEET_RECOVERY').data().map(r => r[0]);
  assert.strictEqual(JSON.stringify(left), JSON.stringify([env.idA]));
});
