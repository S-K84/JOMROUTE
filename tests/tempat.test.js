const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { clientScript } = require('./helpers');

/** Tempat tambahan pemilik (docs/data/tempat-tambahan.csv, `lat,lng,nama`): klinik/farmasi yang tiada dalam OSM, dicari mengikut nama dalam telefon. */
const plain = x => JSON.parse(JSON.stringify(x));   // tatasusunan dari konteks vm berbeza prototaipnya daripada ujian
const fn = (src, name) => src.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}'))[0];
for (const file of ['Index.html', 'IndexUji.html']) {
  const src = clientScript(file), c = {};
  vm.runInNewContext([fn(src, 'dist'), fn(src, 'parseTempat'), fn(src, 'matchTempat')].join('\n') + ';this.parse = parseTempat; this.match = matchTempat;', c);

  test(`${file}: parseTempat — baris lat,lng,nama; # dan baris kosong diabaikan; nama boleh ada koma`, () => {
    const r = c.parse('# komen\n\n3.8077, 103.3260, Farmasi Alpro Jalan Beserah\n3.81,103.33,"Klinik A, Kuantan"\r\n');
    assert.deepStrictEqual(plain(r), [
      { title: 'Farmasi Alpro Jalan Beserah', sub: 'Tempat tambahan', lat: 3.8077, lng: 103.326, src: 'tambahan' },
      { title: 'Klinik A, Kuantan', sub: 'Tempat tambahan', lat: 3.81, lng: 103.33, src: 'tambahan' }]);
  });
  test(`${file}: parseTempat — baris rosak, tiada nama, atau koordinat terbalik/di luar rantau dibuang`, () => {
    const r = c.parse('abc,def,Rosak\n3.8,103.3,\n103.3,3.8,Terbalik\n3.8,103.3\n3.8,103.3,Sah');
    assert.deepStrictEqual(plain(r.map(p => p.title)), ['Sah']);
    assert.deepStrictEqual(plain(c.parse('')), []);
    assert.deepStrictEqual(plain(c.parse(null)), []);
  });
  test(`${file}: matchTempat — semua perkataan (>= 3 huruf) mesti ada dalam nama; maks 5; tiada pendua dengan hasil sedia ada`, () => {
    const list = c.parse('3.80,103.32,Farmasi Alpro Beserah\n3.82,103.30,Farmasi Alpro Semabok\n3.90,103.40,Farmasi Lain');
    assert.deepStrictEqual(plain(c.match(list, 'farmasi alpro', []).map(p => p.title)), ['Farmasi Alpro Beserah', 'Farmasi Alpro Semabok']);
    assert.deepStrictEqual(plain(c.match(list, 'ALPRO semabok', []).map(p => p.title)), ['Farmasi Alpro Semabok']);
    assert.deepStrictEqual(plain(c.match(list, 'alpro kemaman', [])), []);
    assert.deepStrictEqual(plain(c.match(list, 'a b', [])), []);          // tiada perkataan >= 3 huruf
    assert.deepStrictEqual(plain(c.match(null, 'alpro', [])), []);        // fail gagal dimuat
    // Photon sudah ada tempat yang sama (< 150 m) → tidak diulang
    assert.deepStrictEqual(plain(c.match(list, 'farmasi alpro', [{ title: 'Alpro Pharmacy', lat: 3.8001, lng: 103.3201 }]).map(p => p.title)), ['Farmasi Alpro Semabok']);
    const many = c.parse(Array.from({ length: 9 }, (_, i) => `3.${80 + i},103.3,Klinik Cawangan ${i}`).join('\n'));
    assert.strictEqual(c.match(many, 'klinik cawangan', []).length, 5);
  });
}

test('docs/data/tempat-tambahan.csv wujud, dan semua baris datanya sah (lat,lng,nama dalam rantau Malaysia)', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'tempat-tambahan.csv'), 'utf8');
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(s => s && s[0] !== '#');
  const c = {}; vm.runInNewContext(fn(clientScript('Index.html'), 'parseTempat') + ';this.parse = parseTempat;', c);
  assert.strictEqual(c.parse(text).length, lines.length, 'ada baris data yang ditolak (lat/lng terbalik atau tiada nama)');
});

// Baris sebenar pemilik (17 Dis 2026): "farmasi alpro" di Kuantan tiada dalam Photon, jadi mesti dijumpai daripada CSV ini.
for (const file of ['Index.html', 'IndexUji.html']) {
  test(`${file}: CSV sebenar — Alpro Jalan Beserah dijumpai dengan carian biasa`, () => {
    const src = clientScript(file), c = {};
    vm.runInNewContext([fn(src, 'dist'), fn(src, 'parseTempat'), fn(src, 'matchTempat')].join('\n') + ';this.parse = parseTempat; this.match = matchTempat;', c);
    const list = c.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'tempat-tambahan.csv'), 'utf8'));
    for (const q of ['farmasi alpro', 'alpro pharmacy', 'alpro beserah', 'alpro kuantan'])
      assert.deepStrictEqual(plain(c.match(list, q, []).map(p => [p.lat, p.lng])), [[3.834932, 103.341871]], q);
  });
}
