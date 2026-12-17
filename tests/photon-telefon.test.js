const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { clientScript } = require('./helpers');

/** Carian nama: bila server Apps Script tidak dapat jawapan daripada Photon (disekat), telefon tanya Photon sendiri (17 Dis 2026: "watson kuantan"). */
const plain = x => JSON.parse(JSON.stringify(x));   // tatasusunan dari konteks vm berbeza prototaipnya daripada ujian
const fn = (src, name) => src.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}'))[0];
const FILES = ['Index.html', 'IndexUji.html'];

// Daripada jawapan Photon sebenar untuk "watson kuantan" (17 Dis 2026; osm_id 5843379087 muncul dua kali: shop + amenity)
const watsons = { features: [
  { properties: { osm_type: 'N', osm_id: 5843379087, osm_key: 'shop', name: 'Watsons', street: 'Lorong Tun Ismail 5', district: 'Seri Teruntum', city: 'Kuantan', county: 'Kuantan', state: 'Pahang', postcode: '25503' }, geometry: { coordinates: [103.3242007, 3.8108874] } },
  { properties: { osm_type: 'N', osm_id: 5843379087, osm_key: 'amenity', name: 'Watsons', street: 'Lorong Tun Ismail 5', district: 'Seri Teruntum', city: 'Kuantan', county: 'Kuantan', state: 'Pahang', postcode: '25503' }, geometry: { coordinates: [103.3242007, 3.8108874] } },
  { properties: { osm_type: 'N', osm_id: 13606920852, name: 'Watsons', locality: 'Pusat Perkhidmatan Balok', city: 'Balok', state: 'Pahang', postcode: '26100' }, geometry: { coordinates: [103.3663133, 3.9344404] } }] };

for (const file of FILES) {
  const src = clientScript(file), c = {};
  vm.runInNewContext([fn(src, 'dist'), fn(src, 'parsePhoton'), fn(src, 'addPhoton')].join('\n') + ';this.parse = parsePhoton; this.add = addPhoton;', c);
test(`${file}: parsePhoton — bentuk sama seperti server (photonSearch_); satu osm_id sekali sahaja`, () => {
  assert.deepStrictEqual(plain(c.parse(watsons)), [
    { title: 'Watsons', sub: 'Lorong Tun Ismail 5, Seri Teruntum, Kuantan, 25503, Pahang', lat: 3.8108874, lng: 103.3242007, src: 'osm' },
    { title: 'Watsons', sub: 'Pusat Perkhidmatan Balok, Balok, 26100, Pahang', lat: 3.9344404, lng: 103.3663133, src: 'osm' }]);
});
test(`${file}: parsePhoton — tanpa nama guna jalan; koordinat di luar rantau, tiada tajuk atau data rosak dibuang`, () => {
  const r = c.parse({ features: [
    { properties: { housenumber: '31', street: 'Jalan IK 3/3' }, geometry: { coordinates: [101.5, 3.1] } },
    { properties: { name: 'Salah' }, geometry: { coordinates: [3.1, 101.5] } },          // lat dan lng tertukar
    { properties: {}, geometry: { coordinates: [101.5, 3.1] } },                          // tiada tajuk
    { properties: { name: 'Tiada geometri' } }] });
  assert.deepStrictEqual(plain(r.map(p => p.title)), ['31 Jalan IK 3/3']);
  assert.deepStrictEqual(plain(c.parse(null)), []);
  assert.deepStrictEqual(plain(c.parse({})), []);
});
test(`${file}: addPhoton — hasil Photon ditambah selepas hasil sedia ada; yang < 150 m dari hasil sedia ada dilangkau`, () => {
  const base = [{ title: 'Unit G49 & G50', sub: 'Kuantan Parade', lat: 3.8109, lng: 103.3243, src: 'alamat' }];   // ~15 m daripada Watsons Lorong Tun Ismail
  const r = c.add(base, c.parse(watsons));
  assert.deepStrictEqual(plain(r.map(p => p.title)), ['Unit G49 & G50', 'Watsons']);          // yang di Balok sahaja ditambah
  assert.deepStrictEqual(plain(c.add(base, null)), plain(base));                              // Photon gagal: hasil server tidak berubah
});
}
