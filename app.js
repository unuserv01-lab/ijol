// Ijol — Global Waste Exchange — logika utama.
// Prinsip: "Sampah itu lokal, ide itu global."
// Tukar sampah HANYA lokal (negara sama, area sama diprioritaskan).
// Feed upcycle bersifat global. Uang tidak lewat Ijol.
// Data contoh Surabaya/Tokyo/Berlin selalu tampil (berlabel SIMULASI)
// dan digabung dengan postingan nyata dari database bersama; satu
// postingan nyata tidak menghapus contoh. Bila database tidak
// terjangkau, aplikasi jalan lokal dan menyatakannya jujur.

// Kunci localStorage versi baru: hanya postingan buatan perangkat ini
// yang disimpan; seed selalu dimuat segar dari data.js, jadi cache
// lama tidak mengunci seed lama.
var LS_OFFERS = "ijol_v2_offers_local";
var LS_NEEDS = "ijol_v2_needs_local";

// --- SUPABASE (database bersama, tier gratis) ---------------------------
// Anon key memang publik by design; keamanan bertumpu pada RLS
// (lihat supabase-schema.sql: anon hanya SELECT listing publik; insert wajib login (RLS)).
var SUPABASE_URL = (typeof window !== "undefined" && window.SUPABASE_URL) || "https://xxzgsclmmbkgmxgefyjf.supabase.co";
var SUPABASE_ANON_KEY = (typeof window !== "undefined" && window.SUPABASE_ANON_KEY) || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh4emdzY2xtbWJrZ214Z2VmeWpmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3Nzc1NjIsImV4cCI6MjExMjM1MzU2Mn0.Ya-rH6t6d-3Qs0uyRpc5mW3GOYxpaJ9WaNCWtKUxTyk";
var supabaseClient = null;
var statusSinkron = "lokal"; // "tersinkron" | "lokal" | "gagal"

function supabaseReady() {
  if (supabaseClient) return true;
  if (!SUPABASE_URL || SUPABASE_URL.indexOf("___") === 0) return false;
  if (typeof supabase === "undefined" || !supabase.createClient) return false;
  try {
    supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return true;
  } catch (e) { return false; }
}

// --- KEAMANAN RENDER ------------------------------------------------------
// Semua teks dari pengguna/database dirender sebagai TEKS (escaping),
// tidak pernah sebagai HTML mentah.
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// ID hanya boleh pola aman; selain itu tombol aksi tidak dirender.
function idAman(id) { return /^[A-Za-z0-9_-]{1,64}$/.test(String(id || "")); }
// Link dukungan hanya http/https.
function linkAman(url) {
  var u = String(url || "").trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : null;
}
function potong(s, maks) { return String(s == null ? "" : s).slice(0, maks); }


// --- FORM INLINE (pengganti dialog bawaan browser) -------------------------
// Satu form aktif pada satu waktu. Semua teks masuk lewat textContent
// (escaping aman). Promise resolve: nilai textarea ("" bila tanpa
// textarea) saat Konfirmasi, null saat Batal — batal tidak mengubah
// apa pun. Dipakai app.js, auth.js, exchange.js (global.ijolFormInline).
function ijolFormInline(opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    if (typeof document === "undefined") { resolve(null); return; }
    document.querySelectorAll(".ijol-form-inline").forEach(function (x) { x.remove(); });
    var form = document.createElement("form");
    form.className = "ijol-form ijol-form-inline";
    form.setAttribute("role", "group");
    if (opts.judul) {
      var h = document.createElement("h3");
      h.textContent = opts.judul;
      form.appendChild(h);
    }
    if (opts.isi) {
      var isi = document.createElement("p");
      isi.className = "catatan-form";
      isi.textContent = opts.isi;
      form.appendChild(isi);
    }
    var area = null;
    if (opts.labelTextarea) {
      var label = document.createElement("label");
      label.textContent = opts.labelTextarea;
      area = document.createElement("textarea");
      area.rows = 3;
      area.maxLength = opts.maxlength || 2000;
      if (opts.placeholder) area.placeholder = opts.placeholder;
      label.appendChild(area);
      form.appendChild(label);
    }
    var galat = document.createElement("p");
    galat.className = "ijol-pesan ijol-pesan-error";
    galat.style.display = "none";
    form.appendChild(galat);
    var baris = document.createElement("div");
    baris.className = "ijol-aksi";
    var konfirmasi = document.createElement("button");
    konfirmasi.type = "submit";
    konfirmasi.className = "ijol-tombol-utama";
    konfirmasi.textContent = opts.labelKonfirmasi || "Konfirmasi";
    var batal = document.createElement("button");
    batal.type = "button";
    batal.textContent = "Batal";
    baris.appendChild(konfirmasi);
    baris.appendChild(batal);
    form.appendChild(baris);
    var selesai = false;
    function tutup(nilai) {
      if (selesai) return;
      selesai = true;
      form.remove();
      resolve(nilai);
    }
    batal.addEventListener("click", function () { tutup(null); });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var nilai = area ? area.value.trim() : "";
      if (area && opts.wajib && !nilai) {
        galat.textContent = opts.pesanWajib || "Isi dulu kolom ini, atau tekan Batal.";
        galat.style.display = "block";
        area.focus();
        return;
      }
      tutup(nilai);
    });
    if (opts.anchor && opts.anchor.parentNode) {
      opts.anchor.parentNode.insertBefore(form, opts.anchor.nextSibling);
    } else if (opts.wadah) {
      opts.wadah.appendChild(form);
    } else {
      document.body.appendChild(form);
    }
    form.scrollIntoView({ behavior: "smooth", block: "center" });
    (area || konfirmasi).focus();
  });
}
// Pesan hasil inline di dalam wadah (pengganti alert).
function ijolPesanInline(wadah, teks, jenis) {
  if (!wadah || typeof document === "undefined") return;
  var box = wadah.querySelector(":scope > .ijol-pesan-hasil");
  if (!box) {
    box = document.createElement("div");
    box.className = "ijol-pesan-hasil";
    wadah.appendChild(box);
  }
  box.className = "ijol-pesan ijol-pesan-hasil " +
    (jenis === "error" ? "ijol-pesan-error" : "ijol-pesan-info");
  box.textContent = teks;
  box.style.display = teks ? "block" : "none";
  if (teks) box.scrollIntoView({ behavior: "smooth", block: "center" });
}
if (typeof window !== "undefined") {
  window.ijolFormInline = ijolFormInline;
  window.ijolPesanInline = ijolPesanInline;
}

// --- STATE ----------------------------------------------------------------
var wilayahAktif = "semua";
var uidSaya = null;
var offsetMuat = 0;
var UKURAN_HALAMAN = 100;
var offers = [];
var needs = [];

function loadLocal(key) {
  try {
    var raw = localStorage.getItem(key);
    if (raw) { var v = JSON.parse(raw); if (Array.isArray(v)) return v; }
  } catch (e) {}
  return [];
}
function saveLocal(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) {}
}

// Normalisasi satu record (seed / lokal / DB) ke bentuk seragam.
function normalisasiItem(x, kind) {
  var kode = normalisasiNegara(x.negara || x.region || "");
  var r = REGIONS.filter(function (y) { return y.kode === kode; })[0];
  var kota = potong(String(x.kota || (r ? r.nama : "")).trim(), 60);
  var regionDemo = (r && kota.toLowerCase() === r.nama.toLowerCase()) ? r.id : kode;
  return {
    id: potong(x.id, 64),
    kind: kind,
    region: x.region || regionDemo,
    negara: kode,
    kota: kota,
    simulasi: !!x.simulasi,
    jenis: potong(x.jenis, 30),
    jumlah: (isFinite(Number(x.jumlah)) && Number(x.jumlah) > 0 && Number(x.jumlah) <= 100000) ? Number(x.jumlah) : 0,
    satuan: potong(x.satuan || "kg", 20),
    untuk: potong(x.untuk || "", 30),
    kelurahan: potong(x.kelurahan || "", 80),
    kecamatan: potong(x.kecamatan || "", 80),
    jadwal: potong(x.jadwal || "", 80),
    // Kontak nyata SENGAJA dikosongkan di state publik (render +
    // localStorage tidak pernah memegangnya). Kontak formulir
    // ditempel bacaForm() sesudah normalisasi, hanya untuk insert
    // ke post_contacts — lihat bacaForm.
    kontak: x.simulasi ? potong(x.kontak || "", 80) : "",
    owner_id: potong(x.owner_id || "", 64),
    moderation_status: potong(x.moderation_status || (x.simulasi ? "approved" : "pending"), 20),
    catatan: potong(x.catatan || "", 200),
    status: STATUS.indexOf(x.status) !== -1 ? x.status : "ditawarkan",
    dagingIkan: !!x.dagingIkan
  };
}

// Seed contoh SELALU ada; postingan lokal & DB digabung, dedup per id.
function gabungData(dbOffers, dbNeeds) {
  function gabung(seed, lokal, db, kind) {
    var peta = {};
    seed.forEach(function (x) { var i = normalisasiItem(x, kind); peta[i.id] = i; });
    (lokal || []).forEach(function (x) { var i = normalisasiItem(x, kind); if (!peta[i.id]) peta[i.id] = i; });
    // data DB menang atas seed ber-id sama
    (db || []).forEach(function (x) { var i = normalisasiItem(x, kind); peta[i.id] = i; });
    return Object.keys(peta).map(function (k) { return peta[k]; });
  }
  offers = gabung(SEED_OFFERS, loadLocal(LS_OFFERS), dbOffers, "offer");
  needs = gabung(SEED_NEEDS, loadLocal(LS_NEEDS), dbNeeds, "need");
}
gabungData([], []);

function countryOf(x) { return normalisasiNegara((x && (x.negara || x.region)) || ""); }
// Only translate display labels. Matching and storage use the original data.
function ui(text) {
  return typeof window !== "undefined" && window.ijolT ? window.ijolT(text) : text;
}
function jenisNama(id) {
  var j = JENIS_SAMPAH.filter(function (x) { return x.id === id; })[0];
  return j ? j.nama : id;
}
function statusAktif(x) { return x.status === "ditawarkan" || x.status === "dicocokkan"; }

function pilihWilayah(id) {
  wilayahAktif = id;
  document.querySelectorAll(".tombol-wilayah").forEach(function (b) {
    b.classList.toggle("aktif", b.dataset.wilayah === id);
  });
  var sel = document.getElementById("pilih-lokasi");
  if (sel && sel.value !== id) sel.value = id;
  renderAll();
}

// Filter kota contoh bekerja juga untuk postingan nyata di kota itu.
function cocokWilayah(item) {
  if (wilayahAktif === "semua") return true;
  var r = regionById(wilayahAktif);
  if (!r) return false;
  return item.negara === r.kode &&
    String(item.kota || "").trim().toLowerCase() === r.nama.toLowerCase();
}

// --- MATCHING (LOKAL SAJA + ATURAN TUJUAN) --------------------------------
// Syarat wajib: jenis sama, negara sama, status aktif (kedua pihak),
// dan lolos aturanTujuan (allowlist). Skor urutan HIERARKIS
// negara > kota > kecamatan > kelurahan: kesamaan wilayah kecil
// hanya dihitung bila wilayah induknya sama, jadi kelurahan bernama
// sama di kota lain tidak pernah mengalahkan kandidat sekota.
// Bobot: kota sama +8, kecamatan sama (sekota) +4, kelurahan sama
// (sekota, kecamatan tidak bertentangan) +2, jumlah cukup +1.
// Bukan jarak/radius nyata — klaimnya "negara sama, wilayah sama
// diprioritaskan bertingkat".
function samaWilayah(x, y) {
  return !!(x && y &&
    String(x).trim().toLowerCase() === String(y).trim().toLowerCase());
}
function tingkatWilayah(a, b) {
  // 0 negara beda/tak diketahui, 1 negara sama, 2 +kota, 3 +kecamatan,
  // 4 +kelurahan. Kelurahan hanya naik bila kota sama dan kecamatan
  // tidak bertentangan (keduanya terisi tapi berbeda = induk beda).
  if (!a.negara || !b.negara || a.negara !== b.negara || a.negara === "XX") return 0;
  if (!samaWilayah(a.kota, b.kota)) return 1;
  var kecSama = samaWilayah(a.kecamatan, b.kecamatan);
  var kecBentrok = !!(a.kecamatan && b.kecamatan && !kecSama);
  if (samaWilayah(a.kelurahan, b.kelurahan) && !kecBentrok) return 4;
  if (kecSama) return 3;
  return 2;
}
function skorPasangan(a, b, jumlahCukup) {
  var t = tingkatWilayah(a, b);
  var skor = t >= 2 ? 8 : 0;
  if (t >= 3) skor += 4;
  if (t >= 4) skor += 2;
  if (jumlahCukup) skor += 1;
  return skor;
}
function pemilikSama(a, b) {
  return !!(a.owner_id && b.owner_id && a.owner_id === b.owner_id);
}
function bisaDicocokkan(item) {
  return statusAktif(item) && (item.simulasi || item.moderation_status === "approved");
}
// Satu sumber keputusan kelayakan: catatan kedua pihak + flag daging
// penawaran. Dipakai matching, kartu, satu pintu, dan (di exchange.js)
// sebelum minat diajukan.
function keputusanKelayakan(negara, jenis, untuk, dagingIkan, catatanA, catatanB) {
  if (!untuk) return { boleh: false, tingkat: "dilarang", alasan: "Tujuan penggunaan belum dinyatakan." };
  var a = aturanTujuan(negara, jenis, untuk, dagingIkan, catatanA || "");
  if (!a.boleh) return a;
  var b = aturanTujuan(negara, jenis, untuk, dagingIkan, catatanB || "");
  return b.boleh ? a : b;
}
function layakPasangan(offer, need) {
  return keputusanKelayakan(countryOf(need), offer.jenis, need.untuk,
    offer.dagingIkan, offer.catatan, need.catatan).boleh;
}
function alasanCocok(a, b, jumlahCukup) {
  var r = [];
  var t = tingkatWilayah(a, b);
  if (t >= 4) r.push(ui("Kelurahan sama"));
  else if (t >= 3) r.push(ui("Kecamatan sama"));
  else if (t >= 2) r.push(ui("Kota sama"));
  else r.push(ui("Negara sama"));
  r.push(ui("Bahan sesuai"));
  if (jumlahCukup) r.push(ui("Jumlah cukup"));
  return r.join(" · ");
}
function matchForNeed(need) {
  var c = countryOf(need);
  // Listing asal yang sudah selesai/tidak aktif tidak dapat rekomendasi.
  if (c === "XX" || !need.untuk || !bisaDicocokkan(need)) return [];
  return offers.filter(function (o) {
    return bisaDicocokkan(o) && o.jenis === need.jenis && countryOf(o) === c &&
      o.simulasi === need.simulasi && !pemilikSama(o, need) && layakPasangan(o, need);
  }).map(function (o) {
    var cukup = o.jumlah >= need.jumlah;
    return { offer: o, skor: skorPasangan(o, need, cukup), alasan: alasanCocok(o, need, cukup) };
  }).sort(function (a, b) { return b.skor - a.skor; }).slice(0, 3);
}
function matchForOffer(offer) {
  var c = countryOf(offer);
  // Listing asal yang sudah selesai/tidak aktif tidak dapat rekomendasi.
  if (c === "XX" || !bisaDicocokkan(offer)) return [];
  return needs.filter(function (n) {
    return bisaDicocokkan(n) && n.jenis === offer.jenis && countryOf(n) === c &&
      n.simulasi === offer.simulasi && !pemilikSama(n, offer) && layakPasangan(offer, n);
  }).map(function (n) {
    var cukup = offer.jumlah >= n.jumlah;
    return { need: n, skor: skorPasangan(n, offer, cukup), alasan: alasanCocok(n, offer, cukup) };
  }).sort(function (a, b) { return b.skor - a.skor; }).slice(0, 3);
}

// --- STATUS (lokal di perangkat ini, dinyatakan jujur) ---------------------
function nextStatus(item) {
  var i = STATUS.indexOf(item.status);
  return (i < 0 || i >= STATUS.length - 1) ? item.status : STATUS[i + 1];
}
function simpanLokalSaja() {
  saveLocal(LS_OFFERS, offers.filter(function (o) { return !o.simulasi; }));
  saveLocal(LS_NEEDS, needs.filter(function (n) { return !n.simulasi; }));
}
function advanceOffer(id) {
  var o = offers.filter(function (x) { return x.id === id; })[0];
  if (!o) return;
  o.status = nextStatus(o); simpanLokalSaja(); renderAll();
}
function advanceNeed(id) {
  var n = needs.filter(function (x) { return x.id === id; })[0];
  if (!n) return;
  n.status = nextStatus(n); simpanLokalSaja(); renderAll();
}

// --- RENDER -----------------------------------------------------------------
function el(id) { return document.getElementById(id); }

function labelWilayah(item) {
  var kota = item.kota || ui(namaNegara(item.negara));
  return kota + ", " + ui(namaNegara(item.negara)) +
    (item.simulasi ? " • " + ui("SIMULASI") :
    item.moderation_status !== "approved" ? " • " + ui("NYATA • BELUM TAMPIL PUBLIK (moderasi)") : " • " + ui("NYATA"));
}
function tombolStatus(item, fn) {
  if (!item.simulasi || !idAman(item.id)) return "";
  return " <button onclick=\"" + fn + "('" + esc(item.id) + "')\">" + ui("Lanjut status") + "</button>" +
    " <span class='catatan-form'>" + ui("(status hanya tersimpan di perangkat ini)") + "</span>";
}

function tombolMinat(item) {
  if (uidSaya && item.owner_id === uidSaya) return " <span class='catatan-form'>" + ui("Postinganmu") + "</span>";
  if (item.simulasi || item.moderation_status !== "approved" || !idAman(item.id)) return "";
  if (!statusAktif(item)) return "";
  if (item.kind === "need" && !keputusanKelayakan(countryOf(item), item.jenis,
      item.untuk, false, item.catatan, "").boleh) return "";
  return " <button onclick=\"IjolExchange.requestExchangePrompt('" + esc(item.id) + "','" + esc(item.owner_id || "") + "')\">" + ui("Ajukan minat") + "</button>" +
    " <button onclick=\"IjolExchange.reportPostPrompt('" + esc(item.id) + "')\">" + ui("Laporkan") + "</button>";
}
function offerCard(o) {
  var matches = matchForOffer(o);
  var matchHtml = matches.length
    ? "<p class='cocok'>" + ui("Cocok dengan (negara sama, area sama diprioritaskan):") + " " +
      matches.map(function (m) {
        return ui("Kebutuhan ") + esc(ui(jenisNama(m.need.jenis))) + " (" + esc(labelWilayah(m.need)) + " • " +
          esc(m.need.kelurahan) + " — " + esc(m.alasan) + ")";
      }).join(" | ") + "</p>"
    : "<p class='pertama'>" + ui("Belum ada kebutuhan aktif yang cocok di negaramu. Bagikan Ijol ke tetanggamu!") + "</p>";
  var dagingHtml = o.dagingIkan
    ? "<p class='aturan'>" + ui("Mengandung daging/ikan — panduan Ijol: tidak pernah ke pakan ternak.") + "</p>" : "";
  var hp = hargaPengepul(o.negara, o.jenis);
  var harga = hp.harga !== undefined
    ? "<p class='harga'>" + ui("Harga pengepul (contoh):") + " " + esc(hp.mataUang) +
      hp.harga.toLocaleString(document.documentElement.lang === "en" ? "en-US" : "id-ID") + "/kg</p>"
    : "<p class='harga'>" + ui("Harga menyesuaikan pengepul setempat.") + "</p>";
  return "<div class='kartu'><h3>" + esc(ui(jenisNama(o.jenis))) + " — " + esc(o.jumlah) +
    " " + esc(ui(o.satuan)) + "</h3><p>" + esc(labelWilayah(o)) + " • " + esc(o.kelurahan) +
    " • " + esc(o.simulasi ? ui(o.jadwal) : o.jadwal) + "</p><p>" + esc(o.simulasi ? ui(o.catatan) : o.catatan) + "</p>" + dagingHtml + harga + matchHtml +
    "<p>Status: <b>" + esc(ui(STATUS_LABEL[o.status])) + "</b>" + tombolStatus(o, "advanceOffer") + tombolMinat(o) + "</p></div>";
}

function needCard(n) {
  var matches = matchForNeed(n);
  var matchHtml = matches.length
    ? "<p class='cocok'>" + ui("Cocok dengan (negara sama, area sama diprioritaskan):") + " " +
      matches.map(function (m) {
        return esc(m.offer.jumlah) + " " + esc(ui(m.offer.satuan)) + " " + ui("di") + " " +
          esc(labelWilayah(m.offer)) + " • " + esc(m.offer.kelurahan) +
          " " + ui("(skor") + " " + m.skor + ")";
      }).join(" | ") + "</p>"
    : "<p class='pertama'>" + ui("Belum ada penawaran aktif yang cocok di negaramu. Bagikan Ijol ke tetanggamu!") + "</p>";
  var blokirHtml = "";
  if (n.untuk) {
    var cek = aturanTujuan(countryOf(n), n.jenis, n.untuk, false, n.catatan);
    if (!cek.boleh) {
      blokirHtml = "<p class='aturan'>" + ui("Terblokir panduan aturan (") + esc(ui(cek.tingkat)) + "): " +
        esc(ui(cek.alasan)) + " " + ui("Sumber:") + " " + esc(ui(cek.sumber)) + ui("; dicek") + " " + esc(ui(cek.tanggalCek)) +
        ui(". Bukan nasihat hukum.") + "</p>";
    } else if (cek.tingkat === "bersyarat") {
      blokirHtml = "<p class='aturan'>" + ui("Bersyarat:") + " " + esc(ui(cek.alasan)) + "</p>";
    }
  }
  return "<div class='kartu'><h3>" + ui("Butuh:") + " " + esc(ui(jenisNama(n.jenis))) + " — " +
    esc(n.jumlah) + " " + esc(ui(n.satuan)) + "</h3><p>" + ui("Untuk:") + " " +
    esc(ui(TUJUAN_LABEL[n.untuk] || n.untuk)) + " • " + esc(labelWilayah(n)) + " • " +
    esc(n.kelurahan) + "</p><p>" + esc(n.simulasi ? ui(n.catatan) : n.catatan) + "</p>" +
    blokirHtml + matchHtml + "<p>Status: <b>" + esc(ui(STATUS_LABEL[n.status])) + "</b>" +
    tombolStatus(n, "advanceNeed") + tombolMinat(n) + "</p></div>";
}

function dukungHtml(u) {
  var kreator = esc(ui(u.kreator || "Kreator Ijol (contoh)"));
  var link = linkAman(u.dukung);
  if (!link) {
    return "<p>" + ui("Kreator:") + " " + kreator + "</p>" +
      "<p><span class='catatan-dukung'>" + ui("Link dukungan kreator belum tersedia untuk contoh ini — kreator mengisi link Saweria / Ko-fi / PayPal miliknya sendiri; uang tidak lewat Ijol.") + "</span></p>";
  }
  return "<p>" + ui("Kreator:") + " " + kreator + "</p>" +
    "<p><a class='tombol-dukung' href=\"" + esc(link) + "\" target='_blank' rel='noopener noreferrer'>" + ui("Dukung kreator") + "</a></p>";
}

function upcycleCard(u) {
  var img = u.gambar ? "<img class='upcycle-img' src=\"" + esc(u.gambar) +
    "\" alt=\"" + esc(ui(u.nama)) + "\" loading='lazy' width='800' height='600'>" : "";
  return "<div class='kartu kartu-upcycle'>" + img + "<h3>" + esc(ui(u.nama)) + "</h3><p>" + ui("Dari:") + " " +
    esc(ui(jenisNama(u.dari))) + " • " + esc(ui(u.waktu)) + " • " + esc(ui(u.kesulitan)) +
    "</p><p>" + ui("Bahan:") + " " + esc(ui((u.bahan || []).join(", "))) + "</p><ol>" +
    (u.langkah || []).map(function (s) { return "<li>" + esc(ui(s)) + "</li>"; }).join("") +
    "</ol><p>" + ui("Hasil:") + " " + esc(ui(u.hasil)) + "</p>" + dukungHtml(u) + "</div>";
}

function renderAll() {
  var fo = offers.filter(cocokWilayah);
  var fn = needs.filter(cocokWilayah);
  if (el("daftar-penawaran")) {
    el("daftar-penawaran").innerHTML = fo.map(offerCard).join("") ||
      "<p class='pertama'>" + ui("Belum ada penawaran di wilayah ini — jadilah yang pertama lewat tab Pasang Iklan!") + "</p>";
  }
  if (el("daftar-kebutuhan")) {
    el("daftar-kebutuhan").innerHTML = fn.map(needCard).join("") ||
      "<p class='pertama'>" + ui("Belum ada kebutuhan di wilayah ini — jadilah yang pertama lewat tab Pasang Iklan!") + "</p>";
  }
  if (el("daftar-upcycle")) {
    el("daftar-upcycle").innerHTML = UPCYCLE_PROJECTS.map(upcycleCard).join("");
  }
  if (el("hitung")) {
    var nyataO = fo.filter(function (x) { return !x.simulasi; }).length;
    var nyataN = fn.filter(function (x) { return !x.simulasi; }).length;
    el("hitung").textContent = nyataO + " " + ui("penawaran nyata") + " • " + nyataN +
      " " + ui("kebutuhan nyata") + " • " + (fo.length - nyataO + fn.length - nyataN) +
      " " + ui("contoh simulasi") + " • " + UPCYCLE_PROJECTS.length +
      " " + ui("proyek upcycle • tukar sampah lokal, ide upcycle global • data:") + " " +
      (statusSinkron === "tersinkron" ? ui("tersinkron database bersama") :
       statusSinkron === "gagal" ? ui("database gagal dijangkau, menampilkan lokal + contoh") :
       ui("lokal + contoh"));
  }
  if (el("catatan-wilayah")) {
    el("catatan-wilayah").textContent =
      ui("Surabaya, Tokyo, Berlin adalah contoh berlabel SIMULASI. Postingan nyata berlabel NYATA dan tidak menghapus contoh. Tukar sampah hanya lokal (negara sama, area sama diprioritaskan); feed upcycle global. Panduan aturan: Indonesia sisa dapur ke pakan bersyarat dan belum diverifikasi (jangan ke babi, risiko ASF); Uni Eropa sisa dapur/katering dilarang ke pakan (Pasal 11); Jepang dan negara lain belum dicek, default kompos. Bukan nasihat hukum, tanpa klaim kepatuhan regulasi atau kemitraan.");
  }
}

// --- SATU PINTU ---------------------------------------------------------------
var jenisSatuPintu = null;
function pilihJenisSatuPintu(jenis) {
  jenisSatuPintu = jenis;
  document.querySelectorAll(".tombol-jenis").forEach(function (b) {
    b.classList.toggle("aktif", b.dataset.jenis === jenis);
  });
  renderSatuPintu();
}

function kartuAturanHtml(kode) {
  var k = kartuAturan(kode);
  return "<div class='jalan kartu-aturan'><h4>" + ui("Kartu aturan —") + " " + esc(ui(k.negara)) +
    " (" + esc(ui(k.tingkat)) + ")</h4><p><b>" + esc(ui(k.judul)) + "</b></p><p>" +
    esc(ui(k.isi)) + "</p><p class='catatan-form'>" + ui("Sumber:") + " " + esc(ui(k.sumber)) +
    " • " + ui("Terakhir dicek:") + " " + esc(ui(k.tanggalCek)) + " • " + esc(ui(k.catatan)) + "</p></div>";
}

function renderSatuPintu() {
  var out = el("hasil-satu-pintu");
  if (!out) return;
  var sel = el("negara-satu-pintu");
  var kode = sel ? normalisasiNegara(sel.value) : "ID";
  if (!jenisSatuPintu) {
    out.innerHTML = kartuAturanHtml(kode) +
      "<p>" + ui("Pilih jenis sampah di atas — tiga jalan akan muncul di sini.") + "</p>";
    return;
  }
  var html = "<h3>" + esc(ui(jenisNama(jenisSatuPintu))) + " " + ui("di") + " " +
    esc(ui(namaNegara(kode))) + " " + ui("— tiga jalan:") + "</h3>" + kartuAturanHtml(kode);

  // Jalan 1: orang yang butuh di negara sama, aktif, lolos aturan, urut skor.
  var cocok = kode === "XX" ? [] : needs.filter(function (n) {
    return bisaDicocokkan(n) && !n.simulasi && n.jenis === jenisSatuPintu &&
      countryOf(n) === kode && !(uidSaya && n.owner_id === uidSaya) &&
      keputusanKelayakan(kode, jenisSatuPintu, n.untuk, false, n.catatan, "").boleh;
  }).slice(0, 3).map(function (n) { return { need: n }; });
  html += "<div class='jalan'><h4>" + ui("1. Orang yang butuh (negara sama)") + "</h4>";
  if (cocok.length) {
    html += "<ul>" + cocok.map(function (m) {
      var n = m.need;
      return "<li>" + ui("Kebutuhan — butuh untuk") + " " +
        esc(ui(TUJUAN_LABEL[n.untuk] || n.untuk)) + " (" + esc(labelWilayah(n)) +
        (n.kelurahan ? " • " + esc(n.kelurahan) : "") + ", " + esc(n.jumlah) +
        " " + esc(ui(n.satuan)) + ")" + tombolMinat(n) +
        " <button onclick=\"pindahTab('kebutuhan')\">" + ui("Lihat kebutuhan") + "</button></li>";
    }).join("") + "</ul>";
  } else {
    html += kode === "XX"
      ? "<p class='pertama'>" + ui("Negara belum terdaftar di Ijol — pencocokan lokal belum bisa dilakukan untuk negara ini.") + "</p>"
      : "<p class='pertama'>" + ui("Belum ada kebutuhan nyata yang cocok dan lolos panduan aturan di negara ini.") + "</p>" +
        "<p><button onclick=\"pasangPenawaranSatuPintu()\">" + ui("Pasang penawaran bahan ini") + "</button></p>";
  }
  // Contoh terblokir yang relevan ditampilkan beserta alasannya.
  var terblokir = needs.filter(function (n) {
    return n.jenis === jenisSatuPintu && countryOf(n) === kode && n.untuk &&
      !aturanTujuan(kode, jenisSatuPintu, n.untuk, false, n.catatan).boleh;
  }).slice(0, 2);
  terblokir.forEach(function (n) {
    var cek = aturanTujuan(kode, jenisSatuPintu, n.untuk, false, n.catatan);
    html += "<p class='aturan'>" + ui("Contoh terblokir (") +
      esc(labelWilayah(n)) + ui(") minta") + " " + esc(ui(TUJUAN_LABEL[n.untuk] || n.untuk)) +
      " — " + esc(ui(cek.alasan)) + "</p>";
  });
  html += "</div>";

  // Jalan 2: pengepul / daur ulang senegara (bukan "terdekat").
  var hp = hargaPengepul(kode, jenisSatuPintu);
  var idJalan1 = cocok.map(function (m) { return m.need.id; });
  var pengepul = kode === "XX" ? [] : needs.filter(function (n) {
    return bisaDicocokkan(n) && !n.simulasi && n.jenis === jenisSatuPintu &&
      countryOf(n) === kode && idJalan1.indexOf(n.id) === -1 &&
      (n.untuk === "daur-ulang" || n.untuk === "bahan-baku") &&
      keputusanKelayakan(kode, jenisSatuPintu, n.untuk, false, n.catatan, "").boleh;
  }).slice(0, 2);
  html += "<div class='jalan'><h4>" + ui("2. Daur ulang senegara (kebutuhan nyata, bukan direktori pengepul)") + "</h4>";
  html += hp.harga !== undefined
    ? "<p>" + ui("Harga pengepul (contoh):") + " " + esc(hp.mataUang) + hp.harga.toLocaleString(document.documentElement.lang === "en" ? "en-US" : "id-ID") + "/kg</p>"
    : "<p>" + ui("Harga menyesuaikan pengepul setempat.") + "</p>";
  if (pengepul.length) {
    html += "<ul>" + pengepul.map(function (n) {
      return "<li>" + ui("Kebutuhan daur ulang (") + esc(labelWilayah(n)) +
        (n.kelurahan ? " • " + esc(n.kelurahan) : "") + ")" + tombolMinat(n) + "</li>";
    }).join("") + "</ul>";
  }
  html += "</div>";

  // Jalan 3: ide upcycle global.
  var ide = UPCYCLE_PROJECTS.filter(function (u) { return u.dari === jenisSatuPintu; });
  html += "<div class='jalan'><h4>" + ui("3. Ide upcycle untuk bahan ini (global)") + "</h4>";
  if (ide.length) {
    html += ide.slice(0, 3).map(upcycleCard).join("");
    if (ide.length > 3) html += "<p>+" + (ide.length - 3) + " " + ui("ide lagi.") + "</p>";
    html += "<p><button onclick=\"pindahTab('upcycle')\">" + ui("Jelajahi ide upcycle") + "</button></p>";
  } else {
    html += "<p>" + ui("Belum ada ide upcycle untuk bahan ini — jadilah kreator pertamanya!") + "</p>";
  }
  html += "</div>";
  out.innerHTML = html;
}

function pasangPenawaranSatuPintu() {
  pindahTab("pasang");
  var f = el("form-penawaran");
  if (f && jenisSatuPintu) f.jenis.value = jenisSatuPintu;
  var sel = el("negara-satu-pintu");
  if (f && sel && sel.value !== "XX") f.negara.value = sel.value;
  if (f) f.scrollIntoView({ behavior: "smooth" });
}
function tampilFotoSampah(ev) {
  var f = ev.target.files && ev.target.files[0];
  var prev = el("foto-preview");
  if (!prev) return;
  if (!f) { prev.innerHTML = ""; return; }
  var url = URL.createObjectURL(f);
  prev.innerHTML = "<img src=\"" + esc(url) + "\" alt='Foto sampah' style='max-width:100%;border-radius:8px'>" +
    "<p class='catatan-form'>Foto hanya pratinjau di perangkatmu, tidak diupload. Pilih jenis sampah di atas.</p>";
}

// --- SUPABASE: GABUNG, BUKAN GANTI -------------------------------------------
// Seed contoh tidak pernah diganti isi DB. Kegagalan tulis dilaporkan
// jujur; tidak ada alert "tersimpan" palsu.
function muatSupabase(tambah) {
  if (!supabaseReady()) { statusSinkron = "lokal"; return Promise.resolve(false); }
  if (!tambah) offsetMuat = 0;
  var kolom = "id,kind,jenis,jumlah,satuan,negara,kota,kelurahan,jadwal,untuk,catatan,daging_ikan,status,owner_id,is_simulation,moderation_status,created_at";
  function ambil(k) {
    return supabaseClient.from("posts").select(k)
      .order("created_at", { ascending: false })
      .range(offsetMuat, offsetMuat + UKURAN_HALAMAN - 1);
  }
  return ambil(kolom).then(function (res) {
    if (res.error && /kelurahan/.test(res.error.message || "")) {
      return ambil(kolom.replace("kelurahan,", ""));
    }
    return res;
  }).then(function (res) {
    if (res.error) { statusSinkron = "gagal"; return false; }
    var o = tambah ? offers.filter(function (x) { return !x.simulasi; }) : [];
    var n = tambah ? needs.filter(function (x) { return !x.simulasi; }) : [];
    (res.data || []).forEach(function (r) {
      var item = normalisasiItem({
        id: r.id, negara: r.negara, kota: r.kota, jenis: r.jenis,
        jumlah: r.jumlah, satuan: r.satuan, kelurahan: r.kelurahan || "",
        jadwal: r.jadwal, status: r.status, owner_id: r.owner_id,
        moderation_status: r.moderation_status, catatan: r.catatan,
        dagingIkan: r.daging_ikan, untuk: r.untuk, simulasi: !!r.is_simulation
      }, r.kind === "need" ? "need" : "offer");
      if (r.kind === "need") n.push(item); else o.push(item);
    });
    offsetMuat += (res.data || []).length;
    gabungData(o, n);
    statusSinkron = "tersinkron";
    var btn = el("muat-lagi");
    if (btn) btn.style.display = (res.data || []).length >= UKURAN_HALAMAN ? "" : "none";
    return true;
  }).catch(function () { statusSinkron = "gagal"; return false; });
}

function simpanKeSupabase(kind, item, userId) {
  if (!supabaseReady()) return Promise.resolve({ ok: false, alasan: "database tidak terkonfigurasi/terjangkau" });
  // Kontak wajib ada SEBELUM postingan dibuat: post_contacts menolak
  // contact_text kosong (CHECK 1-200), dan postingan tanpa kontak
  // tidak bisa dihubungi pengaju mana pun.
  if (!item.kontak || !String(item.kontak).trim()) {
    return Promise.resolve({ ok: false, alasan: "kontak kosong — isi kontak (nama + WA) dulu" });
  }
  var row = {
    id: item.id, kind: kind, jenis: item.jenis,
    jumlah: item.jumlah, satuan: item.satuan || "kg",
    negara: item.negara, kota: item.kota, kelurahan: item.kelurahan || null,
    radius_km: 10,
    jadwal: item.jadwal || null, untuk: item.untuk || null,
    owner_id: userId, catatan: item.catatan || null,
    daging_ikan: !!item.dagingIkan, status: item.status
  };
  // Jalur utama: RPC ijol_buat_posting — insert posts + post_contacts
  // dalam SATU transaksi PostgreSQL, berhasil dua-duanya atau batal
  // dua-duanya (tidak ada postingan yatim tanpa kontak).
  if (supabaseClient.rpc) {
    return supabaseClient.rpc("ijol_buat_posting", {
      p_id: item.id, p_kind: kind, p_jenis: item.jenis,
      p_jumlah: item.jumlah, p_satuan: item.satuan || "kg",
      p_negara: item.negara, p_kota: item.kota,
      p_kelurahan: item.kelurahan || null,
      p_jadwal: item.jadwal || null, p_untuk: item.untuk || null,
      p_catatan: item.catatan || null,
      p_daging_ikan: !!item.dagingIkan, p_kontak: item.kontak
    }).then(function (res) {
      if (!res.error) return { ok: true };
      var msg = res.error.message || "";
      var rpcBelumAda = res.error.code === "PGRST202" ||
        res.error.code === "42883" ||
        /could not find the function|function .* does not exist/i.test(msg);
      if (!rpcBelumAda) return { ok: false, alasan: msg || "RPC ditolak" };
      // Migrasi RPC belum dijalankan di server: fallback dua langkah
      // lama (dengan pembersihan postingan yatim) supaya posting
      // tetap jalan. Atomik penuh berlaku sesudah migrasi RPC.
      return simpanDuaLangkah(kind, item, userId, row);
    }).catch(function (e) {
      return { ok: false, alasan: (e && e.message) || "jaringan gagal" };
    });
  }
  return simpanDuaLangkah(kind, item, userId, row);
}

function simpanDuaLangkah(kind, item, userId, row) {
  function insertPost(r) { return supabaseClient.from("posts").insert(r); }
  return insertPost(row).then(function (res) {
    if (res.error && /kelurahan/.test(res.error.message || "")) {
      var tanpa = Object.assign({}, row); delete tanpa.kelurahan;
      return insertPost(tanpa).then(function (res2) {
        return res2.error ? res2 : { data: res2.data, kelurahanHilang: true };
      });
    }
    return res;
  }).then(function (res) {
    if (res.error) return { ok: false, alasan: res.error.message || "insert ditolak" };
    return supabaseClient.from("post_contacts").insert({
      post_id: item.id, owner_id: userId,
      contact_type: "whatsapp", contact_text: item.kontak
    }).then(function (res2) {
      if (res2.error) {
        // Fallback: hapus postingan yatim tanpa kontak, dan CEK hasil
        // hapusnya — jangan mengaku dibatalkan kalau hapus gagal.
        return supabaseClient.from("posts").delete().eq("id", item.id)
          .then(function (res3) {
            if (res3 && res3.error) {
              return { ok: false, alasan: "postingan tersimpan menunggu moderasi, tetapi kontak gagal disimpan (" +
                (res2.error.message || "ditolak") + ") dan pembatalan postingan gagal (" +
                (res3.error.message || "ditolak") + ") — hubungi pengelola" };
            }
            return { ok: false, alasan: "kontak gagal disimpan (" +
              (res2.error.message || "ditolak") + "); postingan dibatalkan, coba lagi" };
          }).catch(function () {
            return { ok: false, alasan: "postingan tersimpan menunggu moderasi, tetapi kontak gagal disimpan: " + (res2.error.message || "ditolak") };
          });
      }
      return { ok: true, kelurahanHilang: !!res.kelurahanHilang };
    });
  }).catch(function (e) {
    return { ok: false, alasan: (e && e.message) || "jaringan gagal" };
  });
}

// --- FORM ---------------------------------------------------------------------
function isiPilihanNegara(select, sertakanXX) {
  if (!select) return;
  select.innerHTML = NEGARA.filter(function (n) {
    return sertakanXX || n.kode !== "XX";
  }).map(function (n) {
    return "<option value=\"" + esc(n.kode) + "\">" + esc(n.nama) +
      " (" + esc(n.kode) + ")</option>";
  }).join("");
}
function batasiTujuan(form) {
  if (!form) return;
  var jenis = form.jenis.value;
  var opsi = TUJUAN_PER_JENIS[jenis] || [];
  form.untuk.innerHTML = opsi.map(function (t) {
    return "<option value=\"" + esc(t) + "\">" + esc(TUJUAN_LABEL[t]) + "</option>";
  }).join("");
}

function bacaForm(f, kind) {
  if (!f.dataset.idPosting) {
    f.dataset.idPosting = (kind === "offer" ? "P" : "K") + Date.now() +
      Math.floor(Math.random() * 1000000);
  }
  var kode = normalisasiNegara(f.negara.value);
  var kota = potong(f.kota.value.trim(), 60);
  var item = normalisasiItem({
    id: f.dataset.idPosting,
    negara: kode, kota: kota, simulasi: false,
    jenis: f.jenis.value, jumlah: Number(f.jumlah.value), satuan: "kg",
    untuk: kind === "need" ? f.untuk.value : "",
    kelurahan: potong(f.kelurahan.value.trim(), 80),
    jadwal: f.jadwal ? potong(f.jadwal.value.trim(), 80) : "",
    kontak: potong(f.kontak.value.trim(), 80),
    catatan: potong(f.catatan.value.trim(), 200),
    status: "ditawarkan",
    dagingIkan: !!(f.dagingIkan && f.dagingIkan.checked)
  }, kind);
  // normalisasiItem mengosongkan kontak non-simulasi demi state
  // publik; kontak asli ditempel di sini, sesudah normalisasi,
  // hanya untuk insert post_contacts di simpanKeSupabase. Item ini
  // tidak pernah dirender / disimpan ke localStorage.
  item.kontak = potong(f.kontak.value.trim(), 80);
  return item;
}

async function kirimForm(ev, kind) {
  ev.preventDefault();
  var f = ev.target;
  if (f.dataset.mengirim === "1") return;
  f.dataset.mengirim = "1";
  var tombol = f.querySelector("button[type=submit]");
  if (tombol) tombol.disabled = true;
  function lepas() {
    delete f.dataset.mengirim;
    if (tombol) tombol.disabled = false;
  }
  if (typeof IjolAuth === "undefined") {
    ijolPesanInline(f, "Modul login belum termuat. Muat ulang halaman.", "error");
    lepas(); return;
  }
  var cekProfil = await IjolAuth.requireCompleteProfile();
  if (!cekProfil.ok) { ijolPesanInline(f, cekProfil.alasan, "error"); lepas(); return; }
  var item = bacaForm(f, kind);
  if (kind === "need") {
    var cek = aturanTujuan(item.negara, item.jenis, item.untuk, false, item.catatan);
    if (!cek.boleh) {
      var tetap = await ijolFormInline({
        judul: "Panduan aturan",
        isi: cek.alasan + " Kebutuhan ini akan tampil terblokir dan tidak dicocokkan. Tetap simpan?",
        labelKonfirmasi: "Tetap simpan",
        anchor: f
      });
      if (tetap === null) { lepas(); return; } // batal: tidak ada yang disimpan
    }
  }
  simpanKeSupabase(kind, item, cekProfil.user.id).then(function (hasil) {
    lepas();
    // Formulir hanya dikosongkan kalau simpan berhasil; kalau gagal,
    // isian tetap ada supaya bisa diperbaiki/dicoba lagi tanpa
    // mengetik ulang (termasuk kontaknya).
    if (hasil.ok) {
      delete f.dataset.idPosting;
      f.reset();
      if (kind === "need") batasiTujuan(f);
      statusSinkron = "tersinkron"; renderAll();
      ijolPesanInline(f, "Tersimpan dan menunggu moderasi. Listing tampil publik setelah disetujui pengelola.", "info");
    } else {
      ijolPesanInline(f, "Gagal menyimpan ke database: " + hasil.alasan + ". Postingan tidak ditampilkan sebagai nyata.", "error");
    }
  });
}
function tambahPenawaran(ev) { kirimForm(ev, "offer"); }
function tambahKebutuhan(ev) { kirimForm(ev, "need"); }

// --- TAB ----------------------------------------------------------------------
function pindahTab(nama) {
  document.querySelectorAll(".tab").forEach(function (t) {
    t.style.display = (t.id === "tab-" + nama) ? "block" : "none";
  });
  document.querySelectorAll(".tombol-tab").forEach(function (b) {
    b.classList.toggle("aktif", b.dataset.tab === nama);
  });
}

// --- NOTIFIKASI DALAM APLIKASI ---------------------------------------------
var JUDUL_NOTIF = {
  exchange_requested: "Ada yang berminat pada listingmu",
  exchange_state: "Status pertukaranmu berubah"
};
function muatNotifikasi() {
  var box = el("daftar-notifikasi");
  if (!box) return Promise.resolve(false);
  if (!uidSaya || !supabaseReady()) {
    box.innerHTML = "<p class='catatan-form'>Login untuk melihat notifikasi pertukaranmu.</p>";
    return Promise.resolve(false);
  }
  return supabaseClient.from("notifications")
    .select("id,type,payload,read_at,created_at")
    .eq("user_id", uidSaya)
    .order("created_at", { ascending: false }).limit(50)
    .then(function (res) {
      if (res.error) {
        box.innerHTML = "<p class='catatan-form'>Notifikasi belum bisa dimuat.</p>";
        return false;
      }
      var rows = res.data || [];
      var belum = rows.filter(function (r) { return !r.read_at; }).length;
      var html = "<p><b>" + belum + " <span>belum dibaca</span></b>" +
        (belum ? " <button onclick=\"tandaiSemuaDibaca()\">Tandai semua dibaca</button>" : "") + "</p>";
      html += rows.length ? "<ul>" + rows.map(function (r) {
        var judul = JUDUL_NOTIF[r.type] || r.type;
        var state = r.payload && r.payload.state ? " (" + esc(r.payload.state) + ")" : "";
        return "<li>" + (r.read_at ? "" : "<b>") + "<span>" + esc(judul) + "</span>" + state +
          (r.read_at ? "" : "</b>") + " — " + esc(String(r.created_at || "").slice(0, 16).replace("T", " ")) +
          (r.read_at ? "" : " <button onclick=\"tandaiDibaca('" + esc(r.id) + "')\">Tandai dibaca</button>") +
          "</li>";
      }).join("") + "</ul>"
        : "<p>Belum ada notifikasi.</p>";
      box.innerHTML = html;
      return true;
    }).catch(function () { return false; });
}
function tandaiDibaca(id) {
  if (!supabaseReady() || !idAman(String(id).replace(/-/g, ""))) return;
  supabaseClient.from("notifications")
    .update({ read_at: new Date().toISOString() }).eq("id", id)
    .then(function () { muatNotifikasi(); });
}
function tandaiSemuaDibaca() {
  if (!supabaseReady() || !uidSaya) return;
  supabaseClient.from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", uidSaya).is("read_at", null)
    .then(function () { muatNotifikasi(); });
}

// --- DAMPAK (actual / simulated / estimated DIPISAH) -------------------------
// Satuan TIDAK PERNAH dicampur: kg (sekali), kg/hari, dan kg/minggu
// adalah besaran berbeda, dan penawaran tidak dijumlah dengan
// kebutuhan (material yang sama bisa terhitung dua kali).
function jumlahSatuan(list, satuan) {
  return list.filter(function (x) { return x.satuan === satuan; })
    .reduce(function (a, x) { return a + (x.jumlah || 0); }, 0);
}
function renderDampak() {
  var box = el("dampak-ijol");
  if (!box) return;
  var simOffers = offers.filter(function (x) { return x.simulasi; });
  var simNeeds = needs.filter(function (x) { return x.simulasi; });
  var simTersediaKg = jumlahSatuan(simOffers, "kg");
  var simButuhHari = jumlahSatuan(simNeeds, "kg/hari");
  var simButuhMinggu = jumlahSatuan(simNeeds, "kg/minggu");
  var potensiKg = jumlahSatuan(offers.filter(function (x) {
    return !x.simulasi && x.moderation_status === "approved" && statusAktif(x);
  }), "kg");
  box.innerHTML =
    "<div class='jalan'><h4>Dampak nyata (actual)</h4>" +
    "<p id='dampak-actual'>Memuat agregat pertukaran selesai yang dikonfirmasi kedua pihak…</p></div>" +
    "<div class='jalan'><h4>Contoh simulasi (simulated)</h4><p>Material contoh tersedia: <span>" +
    simTersediaKg + "</span> kg. Kebutuhan contoh periodik: <span>" + simButuhHari +
    "</span> kg/hari dan <span>" + simButuhMinggu + "</span> kg/minggu (dihitung terpisah, " +
    "tidak dijumlahkan dengan kg sekali jalan). Ini contoh " +
    "Surabaya/Tokyo/Berlin, bukan dampak nyata.</p></div>" +
    "<div class='jalan'><h4>Potensi terestimasi (estimated)</h4><p><span>" + potensiKg +
    "</span> kg penawaran nyata aktif yang menunggu pasangan. Belum teralihkan sampai pertukaran selesai dikonfirmasi kedua pihak.</p></div>";
  if (!supabaseReady()) return;
  supabaseClient.from("impact_agregat").select("*").maybeSingle()
    .then(function (res) {
      var t = el("dampak-actual");
      if (!t) return;
      if (res.error || !res.data) {
        t.textContent = "Agregat dampak nyata belum tersedia untuk publik; Ijol tidak mengarang angkanya. Listing yang baru dibuat tidak dihitung sebagai sampah terselamatkan.";
        return;
      }
      t.innerHTML = "<span>" + esc(res.data.total_kg) + "</span> kg material teralihkan dalam <span>" +
        esc(res.data.total_pertukaran) + "</span> pertukaran selesai (dikonfirmasi kedua pihak).";
    }).catch(function () {});
}

function segarkanSemua() {
  muatSupabase().then(function () {
    renderAll(); renderSatuPintu(); renderDampak(); muatNotifikasi();
    if (typeof IjolExchange !== "undefined" && IjolExchange.refreshPanel) {
      IjolExchange.refreshPanel();
    }
  });
}

document.addEventListener("DOMContentLoaded", function () {
  isiPilihanNegara(el("negara-satu-pintu"), true);
  var fp = el("form-penawaran"), fk = el("form-kebutuhan");
  if (fp) { isiPilihanNegara(fp.negara); fp.addEventListener("submit", tambahPenawaran); }
  if (fk) {
    isiPilihanNegara(fk.negara);
    batasiTujuan(fk);
    fk.jenis.addEventListener("change", function () { batasiTujuan(fk); });
    fk.addEventListener("submit", tambahKebutuhan);
  }
  var foto = el("foto-sampah");
  if (foto) foto.addEventListener("change", tampilFotoSampah);
  var neg = el("negara-satu-pintu");
  if (neg) neg.addEventListener("change", renderSatuPintu);
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
  renderSatuPintu();
  renderAll();
  renderDampak();
  muatSupabase().then(function () {
    renderAll(); renderSatuPintu(); renderDampak();
  });
  if (typeof IjolAuth !== "undefined") {
    IjolAuth.getUser().then(function (u) {
      uidSaya = u ? u.id : null;
      renderAll(); renderSatuPintu(); muatNotifikasi();
    }).catch(function () {});
    IjolAuth.onAuthStateChange(function (event, session, user) {
      uidSaya = user ? user.id : null;
      renderAll(); renderSatuPintu(); muatNotifikasi();
    });
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) segarkanSemua();
  });
  window.addEventListener("online", segarkanSemua);
  window.addEventListener("focus", segarkanSemua);
});
