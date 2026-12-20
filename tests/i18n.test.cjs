// Run with node --test tests/i18n.test.cjs. No network or database required.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
function app() {
  const elements = {};
  const ctx = vm.createContext({
    document: {
      documentElement: { lang: 'en' },
      getElementById: id => elements[id] ||= {},
      addEventListener() {}
    }
  });
  ctx.window = ctx;
  for (const name of ['data.js', 'app.js', 'en.js']) vm.runInContext(source(name), ctx);
  const labels = new Map(Object.entries({ ...ctx.IJOL_EN, ...ctx.IJOL_EN_MESSAGES }));
  ctx.ijolT = text => labels.get(text) || text;
  return ctx;
}

test('All sample cards and upcycling instructions have English copy', () => {
  const a = app();
  for (const record of [...a.offers, ...a.needs]) {
    const card = record.kind === 'offer' ? a.offerCard(record) : a.needCard(record);
    assert.match(card, /SIMULATED/);
    assert.doesNotMatch(card, /SIMULASI|Kebutuhan|penawaran|Harga|Sumber:|kg\/hari|kg\/minggu/);
    for (const field of [record.jadwal, record.catatan].filter(Boolean)) {
      assert.notEqual(a.ui(field), field);
      assert.ok(card.includes(a.esc(a.ui(field))));
    }
  }
  for (const project of a.UPCYCLE_PROJECTS) {
    const card = a.upcycleCard(project);
    for (const field of [project.nama, project.bahan.join(', '), ...project.langkah,
      project.hasil, project.kesulitan, project.waktu]) {
      assert.notEqual(a.ui(field), field);
      assert.ok(card.includes(a.esc(a.ui(field))));
    }
  }
});

test('All country and waste selections render translated guidance without changing rules', () => {
  const a = app();
  for (const country of a.NEGARA) {
    a.el('negara-satu-pintu').value = country.kode;
    const guide = a.kartuAturan(country.kode);
    for (const type of a.JENIS_SAMPAH) {
      a.jenisSatuPintu = type.id;
      a.renderSatuPintu();
      const html = a.el('hasil-satu-pintu').innerHTML;
      assert.match(html, /three options/);
      for (const field of [guide.tingkat, guide.judul, guide.isi, guide.sumber,
        guide.tanggalCek, guide.catatan, type.nama]) {
        assert.notEqual(a.ui(field), field);
        assert.ok(html.includes(a.esc(a.ui(field))));
      }
      for (const use of Object.keys(a.TUJUAN_LABEL)) {
        const rule = a.aturanTujuan(country.kode, type.id, use, false, '');
        if (rule.alasan) assert.notEqual(a.ui(rule.alasan), rule.alasan);
      }
    }
  }
  assert.equal(a.aturanTujuan('DE', 'sisa-makanan', 'pakan-ternak', false, '').boleh, false);
});

test('Real listing text stays unchanged and escaped even for dictionary keys', () => {
  const a = app();
  const item = { ...a.offers[0], simulasi: false, kota: '<Kota>', jadwal: 'Sabtu pagi', catatan: 'Plastik' };
  const html = a.offerCard(item);
  assert.match(html, /&lt;Kota&gt;, Indonesia • REAL/);
  assert.match(html, /Sabtu pagi<\/p><p>Plastik<\/p>/);
  assert.doesNotMatch(html, /<Kota>/);
});
