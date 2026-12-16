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
  return {
    id: potong(x.id, 64),
    kind: kind,
    region: x.region || (r ? r.id : kode),
    negara: kode,
    kota: potong(x.kota || (r ? r.nama : ""), 60),
    simulasi: !!x.simulasi,
    jenis: potong(x.jenis, 30),
    jumlah: (isFinite(Number(x.jumlah)) && Number(x.jumlah) > 0 && Number(x.jumlah) <= 100000) ? Number(x.jumlah) : 0,
    satuan: potong(x.satuan || "kg", 20),
    untuk: potong(x.untuk || "", 30),
    kelurahan: potong(x.kelurahan || x.kota || "", 80),
    kecamatan: potong(x.kecamatan || x.kota || "", 80),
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
    (db || []).forEach(function (x) { var i = normalisasiItem(x, kind); if (!peta[i.id] || !peta[i.id].simulasi) peta[i.id] = i; });
    return Object.keys(peta).map(function (k) { return peta[k]; });
  }
  offers = gabung(SEED_OFFERS, loadLocal(LS_OFFERS), dbOffers, "offer");
  needs = gabung(SEED_NEEDS, loadLocal(LS_NEEDS), dbNeeds, "need");
}
gabungData([], []);

function countryOf(x) { return normalisasiNegara((x && (x.negara || x.region)) || ""); }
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
  renderAll();
}

// Filter kota contoh bekerja juga untuk postingan nyata di kota itu.
function cocokWilayah(item) {
  if (wilayahAktif === "semua") return true;
  var r = regionById(wilayahAktif);
  if (!r) return true;
  return item.negara === r.kode &&
    (item.kota.toLowerCase() === r.nama.toLowerCase() ||
     item.region === r.id);
}

// --- MATCHING (LOKAL SAJA + ATURAN TUJUAN) --------------------------------
// Syarat wajib: jenis sama, negara sama, status aktif, dan lolos
// aturanTujuan (allowlist). Skor urutan: area/kelurahan sama +2,
// kota sama +1, jumlah cukup +1. Bukan jarak/radius nyata — klaimnya
// "negara sama, area sama diprioritaskan".
function skorPasangan(a, b, jumlahCukup) {
  var skor = 0;
  if (a.kelurahan && a.kelurahan.toLowerCase() === b.kelurahan.toLowerCase()) skor += 2;
  if (a.kota && a.kota.toLowerCase() === b.kota.toLowerCase()) skor += 1;
  if (jumlahCukup) skor += 1;
  return skor;
}
function matchForNeed(need) {
  var c = countryOf(need);
  return offers.filter(function (o) {
    return statusAktif(o) && o.jenis === need.jenis && countryOf(o) === c &&
      (!need.untuk || aturanTujuan(c, o.jenis, need.untuk, o.dagingIkan, o.catatan).boleh);
  }).map(function (o) {
    return { offer: o, skor: skorPasangan(o, need, o.jumlah >= need.jumlah) };
  }).sort(function (a, b) { return b.skor - a.skor; }).slice(0, 3);
}
function matchForOffer(offer) {
  var c = countryOf(offer);
  return needs.filter(function (n) {
    return statusAktif(n) && n.jenis === offer.jenis && countryOf(n) === c &&
      (!n.untuk || aturanTujuan(c, offer.jenis, n.untuk, offer.dagingIkan, offer.catatan).boleh);
  }).map(function (n) {
    return { need: n, skor: skorPasangan(n, offer, offer.jumlah >= n.jumlah) };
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
  var kota = item.kota || namaNegara(item.negara);
  return kota + ", " + namaNegara(item.negara) +
    (item.simulasi ? " • SIMULASI" : " • NYATA");
}
function tombolStatus(item, fn) {
  if (!item.simulasi || !idAman(item.id)) return "";
  return " <button onclick=\"" + fn + "('" + esc(item.id) + "')\">Lanjut status</button>" +
    " <span class='catatan-form'>(status hanya tersimpan di perangkat ini)</span>";
}

function tombolMinat(item) {
  if (item.simulasi || item.moderation_status !== "approved" || !idAman(item.id)) return "";
  return " <button onclick=\"IjolExchange.requestExchangePrompt('" + esc(item.id) + "','" + esc(item.owner_id || "") + "')\">Ajukan minat</button>" +
    " <button onclick=\"IjolExchange.reportPostPrompt('" + esc(item.id) + "')\">Laporkan</button>";
}
function offerCard(o) {
  var matches = matchForOffer(o);
  var matchHtml = matches.length
    ? "<p class='cocok'>Cocok dengan (negara sama, area sama diprioritaskan): " +
      matches.map(function (m) {
        return "Kebutuhan " + esc(jenisNama(m.need.jenis)) + " (" + esc(labelWilayah(m.need)) + " • " +
          esc(m.need.kelurahan) + ", skor " + m.skor + ")";
      }).join(" | ") + "</p>"
    : "<p class='pertama'>Belum ada kebutuhan aktif yang cocok di negaramu. Bagikan Ijol ke tetanggamu!</p>";
  var dagingHtml = o.dagingIkan
    ? "<p class='aturan'>Mengandung daging/ikan — panduan Ijol: tidak pernah ke pakan ternak.</p>" : "";
  var hp = hargaPengepul(o.negara, o.jenis);
  var harga = hp.harga !== undefined
    ? "<p class='harga'>Harga pengepul (contoh): " + esc(hp.mataUang) +
      hp.harga.toLocaleString("id-ID") + "/kg</p>"
    : "<p class='harga'>Harga menyesuaikan pengepul setempat.</p>";
  return "<div class='kartu'><h3>" + esc(jenisNama(o.jenis)) + " — " + esc(o.jumlah) +
    " " + esc(o.satuan) + "</h3><p>" + esc(labelWilayah(o)) + " • " + esc(o.kelurahan) +
    " • " + esc(o.jadwal) + "</p><p>" + esc(o.catatan) + "</p>" + dagingHtml + harga + matchHtml +
    "<p>Status: <b>" + esc(STATUS_LABEL[o.status]) + "</b>" + tombolStatus(o, "advanceOffer") + tombolMinat(o) + "</p></div>";
}

function needCard(n) {
  var matches = matchForNeed(n);
  var matchHtml = matches.length
    ? "<p class='cocok'>Cocok dengan (negara sama, area sama diprioritaskan): " +
      matches.map(function (m) {
        return esc(m.offer.jumlah) + " " + esc(m.offer.satuan) + " di " +
          esc(labelWilayah(m.offer)) + " • " + esc(m.offer.kelurahan) +
          " (skor " + m.skor + ")";
      }).join(" | ") + "</p>"
    : "<p class='pertama'>Belum ada penawaran aktif yang cocok di negaramu. Bagikan Ijol ke tetanggamu!</p>";
  var blokirHtml = "";
  if (n.untuk) {
    var cek = aturanTujuan(countryOf(n), n.jenis, n.untuk, false, n.catatan);
    if (!cek.boleh) {
      blokirHtml = "<p class='aturan'>Terblokir panduan aturan (" + esc(cek.tingkat) + "): " +
        esc(cek.alasan) + " Sumber: " + esc(cek.sumber) + "; dicek " + esc(cek.tanggalCek) +
        ". Bukan nasihat hukum.</p>";
    } else if (cek.tingkat === "bersyarat") {
      blokirHtml = "<p class='aturan'>Bersyarat: " + esc(cek.alasan) + "</p>";
    }
  }
  return "<div class='kartu'><h3>Butuh: " + esc(jenisNama(n.jenis)) + " — " +
    esc(n.jumlah) + " " + esc(n.satuan) + "</h3><p>Untuk: " +
    esc(TUJUAN_LABEL[n.untuk] || n.untuk) + " • " + esc(labelWilayah(n)) + " • " +
    esc(n.kelurahan) + "</p><p>" + esc(n.catatan) + "</p>" +
    blokirHtml + matchHtml + "<p>Status: <b>" + esc(STATUS_LABEL[n.status]) + "</b>" +
    tombolStatus(n, "advanceNeed") + tombolMinat(n) + "</p></div>";
}

function dukungHtml(u) {
  var kreator = esc(u.kreator || "Kreator Ijol (contoh)");
  var link = linkAman(u.dukung);
  if (!link) {
    return "<p>Kreator: " + kreator + "</p>" +
      "<p><a class='tombol-dukung' href='#' onclick='return false;'>Dukung kreator (contoh)</a> " +
      "<span class='catatan-dukung'>Kreator isi link http/https Saweria / Ko-fi / PayPal sendiri — uang tidak lewat Ijol.</span></p>";
  }
  return "<p>Kreator: " + kreator + "</p>" +
    "<p><a class='tombol-dukung' href=\"" + esc(link) + "\" target='_blank' rel='noopener noreferrer'>Dukung kreator</a></p>";
}

function upcycleCard(u) {
  return "<div class='kartu'><h3>" + esc(u.nama) + "</h3><p>Dari: " +
    esc(jenisNama(u.dari)) + " • " + esc(u.waktu) + " • " + esc(u.kesulitan) +
    "</p><p>Bahan: " + esc((u.bahan || []).join(", ")) + "</p><ol>" +
    (u.langkah || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") +
    "</ol><p>Hasil: " + esc(u.hasil) + "</p>" + dukungHtml(u) + "</div>";
}

function renderAll() {
  var fo = offers.filter(cocokWilayah);
  var fn = needs.filter(cocokWilayah);
  if (el("daftar-penawaran")) {
    el("daftar-penawaran").innerHTML = fo.map(offerCard).join("") ||
      "<p class='pertama'>Belum ada penawaran di wilayah ini — jadilah yang pertama lewat tab Pasang Iklan!</p>";
  }
  if (el("daftar-kebutuhan")) {
    el("daftar-kebutuhan").innerHTML = fn.map(needCard).join("") ||
      "<p class='pertama'>Belum ada kebutuhan di wilayah ini — jadilah yang pertama lewat tab Pasang Iklan!</p>";
  }
  if (el("daftar-upcycle")) {
    el("daftar-upcycle").innerHTML = UPCYCLE_PROJECTS.map(upcycleCard).join("");
  }
  if (el("hitung")) {
    el("hitung").textContent = fo.length + " penawaran • " + fn.length +
      " kebutuhan • " + UPCYCLE_PROJECTS.length +
      " proyek upcycle • tukar sampah lokal, ide upcycle global • data: " +
      (statusSinkron === "tersinkron" ? "tersinkron database bersama" :
       statusSinkron === "gagal" ? "database gagal dijangkau, menampilkan lokal + contoh" :
       "lokal + contoh");
  }
  if (el("catatan-wilayah")) {
    el("catatan-wilayah").textContent =
      "Surabaya, Tokyo, Berlin adalah contoh berlabel SIMULASI. Postingan nyata berlabel NYATA dan tidak menghapus contoh. Tukar sampah hanya lokal (negara sama, area sama diprioritaskan); feed upcycle global. Panduan aturan: Indonesia sisa dapur ke pakan bersyarat dan belum diverifikasi (jangan ke babi, risiko ASF); Uni Eropa sisa dapur/katering dilarang ke pakan (Pasal 11); Jepang dan negara lain belum dicek, default kompos. Bukan nasihat hukum, tanpa klaim kepatuhan regulasi atau kemitraan.";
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
  return "<div class='jalan kartu-aturan'><h4>Kartu aturan — " + esc(k.negara) +
    " (" + esc(k.tingkat) + ")</h4><p><b>" + esc(k.judul) + "</b></p><p>" +
    esc(k.isi) + "</p><p class='catatan-form'>Sumber: " + esc(k.sumber) +
    " • Terakhir dicek: " + esc(k.tanggalCek) + " • " + esc(k.catatan) + "</p></div>";
}

function renderSatuPintu() {
  var out = el("hasil-satu-pintu");
  if (!out) return;
  var sel = el("negara-satu-pintu");
  var kode = sel ? normalisasiNegara(sel.value) : "ID";
  if (!jenisSatuPintu) {
    out.innerHTML = kartuAturanHtml(kode) +
      "<p>Pilih jenis sampah di atas — tiga jalan akan muncul di sini.</p>";
    return;
  }
  var html = "<h3>" + esc(jenisNama(jenisSatuPintu)) + " di " +
    esc(namaNegara(kode)) + " — tiga jalan:</h3>" + kartuAturanHtml(kode);

  // Jalan 1: orang yang butuh di negara sama, aktif, lolos aturan, urut skor.
  var cocok = needs.filter(function (n) {
    return statusAktif(n) && n.jenis === jenisSatuPintu && countryOf(n) === kode &&
      (!n.untuk || aturanTujuan(kode, jenisSatuPintu, n.untuk, false, n.catatan).boleh);
  }).map(function (n) {
    return { need: n, skor: skorPasangan(n, { kelurahan: "", kota: "" }, false) +
      (n.kota ? 1 : 0) };
  }).sort(function (a, b) { return b.skor - a.skor; }).slice(0, 3);
  html += "<div class='jalan'><h4>1. Orang yang butuh (negara sama)</h4>";
  if (cocok.length) {
    html += "<ul>" + cocok.map(function (m) {
      var n = m.need;
      return "<li>Kebutuhan — butuh untuk " +
        esc(TUJUAN_LABEL[n.untuk] || n.untuk) + " (" + esc(labelWilayah(n)) +
        " • " + esc(n.kelurahan) + ", " + esc(n.jumlah) + " " + esc(n.satuan) + ")</li>";
    }).join("") + "</ul>";
  } else {
    html += "<p class='pertama'>Belum ada kebutuhan aktif yang cocok dan lolos panduan aturan di negara ini. Bagikan Ijol ke tetanggamu!</p>";
  }
  // Contoh terblokir yang relevan ditampilkan beserta alasannya.
  var terblokir = needs.filter(function (n) {
    return n.jenis === jenisSatuPintu && countryOf(n) === kode && n.untuk &&
      !aturanTujuan(kode, jenisSatuPintu, n.untuk, false, n.catatan).boleh;
  }).slice(0, 2);
  terblokir.forEach(function (n) {
    var cek = aturanTujuan(kode, jenisSatuPintu, n.untuk, false, n.catatan);
    html += "<p class='aturan'>Contoh terblokir (" +
      esc(labelWilayah(n)) + ") minta " + esc(TUJUAN_LABEL[n.untuk] || n.untuk) +
      " — " + esc(cek.alasan) + "</p>";
  });
  html += "</div>";

  // Jalan 2: pengepul / daur ulang senegara (bukan "terdekat").
  var hp = hargaPengepul(kode, jenisSatuPintu);
  var pengepul = needs.filter(function (n) {
    return statusAktif(n) && n.jenis === jenisSatuPintu && countryOf(n) === kode &&
      (n.untuk === "daur-ulang" || n.untuk === "bahan-baku");
  }).slice(0, 2);
  html += "<div class='jalan'><h4>2. Pengepul / daur ulang senegara</h4>";
  html += hp.harga !== undefined
    ? "<p>Harga pengepul (contoh): " + esc(hp.mataUang) + hp.harga.toLocaleString("id-ID") + "/kg</p>"
    : "<p>Harga menyesuaikan pengepul setempat.</p>";
  if (pengepul.length) {
    html += "<ul>" + pengepul.map(function (n) {
      return "<li>Kebutuhan daur ulang (" + esc(labelWilayah(n)) + " • " +
        esc(n.kelurahan) + ")</li>";
    }).join("") + "</ul>";
  }
  html += "</div>";

  // Jalan 3: ide upcycle global.
  var ide = UPCYCLE_PROJECTS.filter(function (u) { return u.dari === jenisSatuPintu; });
  html += "<div class='jalan'><h4>3. Ide upcycle untuk bahan ini (global)</h4>";
  if (ide.length) {
    html += ide.slice(0, 3).map(upcycleCard).join("");
    if (ide.length > 3) html += "<p>+" + (ide.length - 3) + " ide lagi di tab Upcycle.</p>";
  } else {
    html += "<p>Belum ada ide upcycle untuk bahan ini — jadilah kreator pertamanya!</p>";
  }
  html += "</div>";
  out.innerHTML = html;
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
function muatSupabase() {
  if (!supabaseReady()) { statusSinkron = "lokal"; return Promise.resolve(false); }
  return supabaseClient.from("posts").select("id,kind,jenis,jumlah,satuan,negara,kota,jadwal,untuk,catatan,daging_ikan,status,owner_id,is_simulation,moderation_status,created_at").limit(500)
    .order("created_at", { ascending: true })
    .then(function (res) {
      if (res.error) { statusSinkron = "gagal"; return false; }
      var o = [], n = [];
      (res.data || []).forEach(function (r) {
        var item = normalisasiItem({
          id: r.id, negara: r.negara, kota: r.kota, jenis: r.jenis,
          jumlah: r.jumlah, satuan: r.satuan, kelurahan: r.kota,
          jadwal: r.jadwal, status: r.status, owner_id: r.owner_id, moderation_status: r.moderation_status,
          catatan: r.catatan, dagingIkan: r.daging_ikan,
          untuk: r.untuk, simulasi: !!r.is_simulation
        }, r.kind === "need" ? "need" : "offer");
        if (r.kind === "need") n.push(item); else o.push(item);
      });
      gabungData(o, n);
      statusSinkron = "tersinkron";
      return true;
    })
    .catch(function () { statusSinkron = "gagal"; return false; });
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
    negara: item.negara, kota: item.kota,
    radius_km: 10,
    jadwal: item.jadwal || null, untuk: item.untuk || null,
    owner_id: userId, catatan: item.catatan || null,
    daging_ikan: !!item.dagingIkan, status: item.status
  };
  return supabaseClient.from("posts").insert(row).then(function (res) {
    if (res.error) return { ok: false, alasan: res.error.message || "insert ditolak" };
    return supabaseClient.from("post_contacts").insert({
      post_id: item.id, owner_id: userId,
      contact_type: "whatsapp", contact_text: item.kontak
    }).then(function (res2) {
      if (res2.error) return { ok: false, alasan: "postingan tersimpan menunggu moderasi, tetapi kontak gagal disimpan: " + (res2.error.message || "ditolak") };
      return { ok: true };
    });
  }).catch(function (e) {
    return { ok: false, alasan: (e && e.message) || "jaringan gagal" };
  });
}

// --- FORM ---------------------------------------------------------------------
function isiPilihanNegara(select) {
  if (!select) return;
  select.innerHTML = NEGARA.map(function (n) {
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
  var kode = normalisasiNegara(f.negara.value);
  var kota = potong(f.kota.value.trim(), 60);
  var item = normalisasiItem({
    id: (kind === "offer" ? "P" : "K") + Date.now() + Math.floor(Math.random() * 1000),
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
  if (typeof IjolAuth === "undefined") {
    ijolPesanInline(f, "Modul login belum termuat. Muat ulang halaman.", "error");
    return;
  }
  var cekProfil = await IjolAuth.requireCompleteProfile();
  if (!cekProfil.ok) { ijolPesanInline(f, cekProfil.alasan, "error"); return; }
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
      if (tetap === null) return; // batal: tidak ada yang disimpan
    }
  }
  simpanKeSupabase(kind, item, cekProfil.user.id).then(function (hasil) {
    // Formulir hanya dikosongkan kalau simpan berhasil; kalau gagal,
    // isian tetap ada supaya bisa diperbaiki/dicoba lagi tanpa
    // mengetik ulang (termasuk kontaknya).
    if (hasil.ok) {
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

document.addEventListener("DOMContentLoaded", function () {
  isiPilihanNegara(el("negara-satu-pintu"));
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
  muatSupabase().then(function () { renderAll(); renderSatuPintu(); });
});
