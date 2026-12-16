// Ijol — Global Waste Exchange — data & aturan tujuan per negara.
// Prinsip: "Sampah itu lokal, ide itu global."
// Tukar sampah HANYA lokal (negara sama, area sama diprioritaskan).
// Feed upcycle bersifat global. Uang tidak lewat Ijol.
// Data Surabaya/Tokyo/Berlin adalah DATA CONTOH berlabel SIMULASI —
// bukan pengguna/mitra asli, tanpa klaim kepatuhan regulasi/kemitraan.
// Aturan tujuan di sini adalah PANDUAN kehati-hatian, bukan penegakan
// hukum dan bukan nasihat hukum.

// Tiga wilayah contoh. "demo: true" = wilayah contoh simulasi.
var REGIONS = [
  { id: "surabaya", nama: "Surabaya", negara: "Indonesia", kode: "ID",
    mataUang: "Rp", demo: true,
    harga: { "plastik": 3000, "kertas": 2000, "tekstil": 1500,
             "logam": 8000, "kaca": 500 } },
  { id: "tokyo", nama: "Tokyo", negara: "Jepang", kode: "JP",
    mataUang: "¥", demo: true,
    harga: { "plastik": 25, "kertas": 15, "tekstil": 10,
             "logam": 60, "kaca": 5 } },
  { id: "berlin", nama: "Berlin", negara: "Jerman", kode: "DE",
    mataUang: "€", demo: true,
    harga: { "plastik": 0.25, "kertas": 0.15, "tekstil": 0.10,
             "logam": 0.60, "kaca": 0.05 } }
];

function regionById(id) {
  var r = REGIONS.filter(function (x) { return x.id === id; })[0];
  return r || null;
}

// --- DAFTAR NEGARA (kode ISO + alias) -----------------------------------
// Negara dipilih dari daftar ini, bukan teks bebas. Alias mencakup nama
// Indonesia/Inggris/setempat dan kota contoh, supaya "Jakarta",
// "Germany", "Deutschland", "Japan", "ID" tidak dianggap negara asing.
// Kode "XX" = negara lain yang aturannya belum dicek.
var NEGARA = [
  { kode: "ID", nama: "Indonesia", alias: ["indonesia", "id", "jakarta", "surabaya", "bandung", "medan", "semarang", "makassar", "yogyakarta", "jogja", "denpasar", "bali"] },
  { kode: "JP", nama: "Jepang", alias: ["jepang", "japan", "jp", "tokyo", "osaka", "kyoto", "nihon", "nippon"] },
  { kode: "DE", nama: "Jerman", alias: ["jerman", "germany", "deutschland", "de", "berlin", "munich", "münchen", "hamburg", "cologne", "köln"] },
  { kode: "FR", nama: "Prancis", alias: ["prancis", "france", "fr", "paris"] },
  { kode: "NL", nama: "Belanda", alias: ["belanda", "netherlands", "nederland", "nl", "amsterdam"] },
  { kode: "BE", nama: "Belgia", alias: ["belgia", "belgium", "belgique", "be", "brussels"] },
  { kode: "LU", nama: "Luksemburg", alias: ["luksemburg", "luxembourg", "lu"] },
  { kode: "IT", nama: "Italia", alias: ["italia", "italy", "it", "rome", "roma", "milan"] },
  { kode: "ES", nama: "Spanyol", alias: ["spanyol", "spain", "espana", "españa", "es", "madrid", "barcelona"] },
  { kode: "PT", nama: "Portugal", alias: ["portugal", "pt", "lisbon", "lisboa"] },
  { kode: "IE", nama: "Irlandia", alias: ["irlandia", "ireland", "ie", "dublin"] },
  { kode: "DK", nama: "Denmark", alias: ["denmark", "dk", "copenhagen"] },
  { kode: "SE", nama: "Swedia", alias: ["swedia", "sweden", "sverige", "se", "stockholm"] },
  { kode: "FI", nama: "Finlandia", alias: ["finlandia", "finland", "suomi", "fi", "helsinki"] },
  { kode: "AT", nama: "Austria", alias: ["austria", "österreich", "at", "vienna", "wien"] },
  { kode: "GR", nama: "Yunani", alias: ["yunani", "greece", "gr", "athens"] },
  { kode: "PL", nama: "Polandia", alias: ["polandia", "poland", "polska", "pl", "warsaw"] },
  { kode: "CZ", nama: "Ceko", alias: ["ceko", "czechia", "czech republic", "cz", "prague", "praha"] },
  { kode: "SK", nama: "Slovakia", alias: ["slovakia", "sk", "bratislava"] },
  { kode: "HU", nama: "Hungaria", alias: ["hungaria", "hungary", "hu", "budapest"] },
  { kode: "SI", nama: "Slovenia", alias: ["slovenia", "si", "ljubljana"] },
  { kode: "HR", nama: "Kroasia", alias: ["kroasia", "croatia", "hr", "zagreb"] },
  { kode: "RO", nama: "Rumania", alias: ["rumania", "romania", "ro", "bucharest"] },
  { kode: "BG", nama: "Bulgaria", alias: ["bulgaria", "bg", "sofia"] },
  { kode: "EE", nama: "Estonia", alias: ["estonia", "ee", "tallinn"] },
  { kode: "LV", nama: "Latvia", alias: ["latvia", "lv", "riga"] },
  { kode: "LT", nama: "Lituania", alias: ["lituania", "lithuania", "lt", "vilnius"] },
  { kode: "MT", nama: "Malta", alias: ["malta", "mt"] },
  { kode: "CY", nama: "Siprus", alias: ["siprus", "cyprus", "cy", "nicosia"] },
  { kode: "GB", nama: "Inggris Raya", alias: ["inggris", "united kingdom", "uk", "gb", "london", "england"] },
  { kode: "US", nama: "Amerika Serikat", alias: ["amerika", "amerika serikat", "united states", "usa", "us", "new york"] },
  { kode: "IN", nama: "India", alias: ["india", "in", "delhi", "mumbai", "bangalore"] },
  { kode: "CN", nama: "Tiongkok", alias: ["tiongkok", "china", "cn", "beijing", "shanghai"] },
  { kode: "KR", nama: "Korea Selatan", alias: ["korea", "korea selatan", "south korea", "kr", "seoul"] },
  { kode: "SG", nama: "Singapura", alias: ["singapura", "singapore", "sg"] },
  { kode: "MY", nama: "Malaysia", alias: ["malaysia", "my", "kuala lumpur"] },
  { kode: "TH", nama: "Thailand", alias: ["thailand", "th", "bangkok"] },
  { kode: "VN", nama: "Vietnam", alias: ["vietnam", "vn", "hanoi"] },
  { kode: "PH", nama: "Filipina", alias: ["filipina", "philippines", "ph", "manila"] },
  { kode: "AU", nama: "Australia", alias: ["australia", "au", "sydney", "melbourne"] },
  { kode: "BR", nama: "Brasil", alias: ["brasil", "brazil", "br", "sao paulo", "são paulo"] },
  { kode: "NG", nama: "Nigeria", alias: ["nigeria", "ng", "lagos"] },
  { kode: "KE", nama: "Kenya", alias: ["kenya", "ke", "nairobi"] },
  { kode: "XX", nama: "Negara lain (belum dicek)", alias: ["xx", "lainnya", "other", ""] }
];

var KODE_UE = ["DE","FR","NL","BE","LU","IT","ES","PT","IE","DK","SE","FI",
  "AT","GR","PL","CZ","SK","HU","SI","HR","RO","BG","EE","LV","LT","MT","CY"];

// Teks bebas / kode / alias -> kode ISO. Tidak dikenal -> "XX".
function normalisasiNegara(teks) {
  var t = (teks || "").toString().toLowerCase().trim();
  if (!t) return "XX";
  for (var i = 0; i < NEGARA.length; i++) {
    if (t === NEGARA[i].kode.toLowerCase()) return NEGARA[i].kode;
    if (NEGARA[i].alias.indexOf(t) !== -1) return NEGARA[i].kode;
  }
  // Wilayah contoh lama: surabaya/tokyo/berlin
  var r = regionById(t);
  if (r) return r.kode;
  return "XX";
}

function namaNegara(kode) {
  var n = NEGARA.filter(function (x) { return x.kode === kode; })[0];
  return n ? n.nama : "Negara lain (belum dicek)";
}

function negaraDiUE(kode) { return KODE_UE.indexOf(kode) !== -1; }

// Kompatibilitas: teks -> id wilayah contoh bila cocok, selain itu kode ISO.
function normRegion(teks) {
  var t = (teks || "").toString().toLowerCase().trim();
  for (var i = 0; i < REGIONS.length; i++) {
    var r = REGIONS[i];
    if (t === r.id || t === r.nama.toLowerCase()) return r.id;
  }
  return normalisasiNegara(teks);
}

// Harga per kg di sini HARGA CONTOH — ditulis jelas di aplikasi.
function hargaPengepul(kodeAtauWilayah, jenis) {
  var kode = normalisasiNegara(kodeAtauWilayah);
  var r = REGIONS.filter(function (x) { return x.kode === kode; })[0];
  if (!r) return { harga: undefined, mataUang: "" };
  return { harga: r.harga[jenis], mataUang: r.mataUang };
}

// --- ATURAN TUJUAN PER NEGARA (ALLOWLIST) --------------------------------
// Panduan kehati-hatian, bukan penegakan dan bukan nasihat hukum.
// Hanya kombinasi yang tercantum di allowlist yang boleh; sisanya
// ditolak. Pakan hanya untuk sisa makanan / organik tanaman yang
// layak. Kompos hanya untuk bahan organik. Plastik/kaca/logam/kertas/
// tekstil tidak pernah ke pakan/kompos.
var TANGGAL_CEK_ATURAN = "16 Desember 2026";

// Deteksi isi sisa dapur/katering dari catatan, supaya label
// "Organik/Daun" tidak dipakai menyamarkan sisa dapur.
function terdeteksiSisaDapur(catatan) {
  var t = (catatan || "").toLowerCase();
  var kata = ["sisa dapur", "sisa makanan", "sisa warung", "sisa restoran",
    "sisa katering", "catering", "nasi sisa", "sisa nasi", "makanan sisa",
    "sisa lauk", "lauk sisa", "sisa kantin", "food waste", "kitchen waste",
    "leftover", "sisa makan"];
  return kata.some(function (k) { return t.indexOf(k) !== -1; });
}

function aturanTujuan(kodeNegara, jenis, untuk, dagingIkan, catatan) {
  var kode = normalisasiNegara(kodeNegara);
  var sisaDapur = jenis === "sisa-makanan" || terdeteksiSisaDapur(catatan);
  function hasil(boleh, tingkat, alasan) {
    return { boleh: boleh, tingkat: tingkat, alasan: alasan,
             sumber: sumberAturan(kode), tanggalCek: TANGGAL_CEK_ATURAN };
  }
  if (untuk === "pakan-ternak") {
    if (dagingIkan) {
      return hasil(false, "dilarang",
        "Mengandung daging/ikan — panduan Ijol: tidak pernah ke pakan ternak di negara mana pun.");
    }
    if (jenis !== "sisa-makanan" && jenis !== "organik") {
      return hasil(false, "dilarang",
        "Bahan ini tidak layak pakan. Pakan hanya untuk sisa makanan atau organik tanaman yang layak.");
    }
    if (sisaDapur) {
      if (negaraDiUE(kode)) {
        return hasil(false, "dilarang",
          "Di Uni Eropa, sisa dapur/katering dilarang jadi pakan hewan ternak (Regulasi EC 1069/2009 Pasal 11) — arahkan ke kompos. Ini panduan, bukan nasihat hukum.");
      }
      if (kode === "ID") {
        return hasil(true, "bersyarat",
          "Di Indonesia ini praktik umum yang belum diverifikasi Ijol. PERINGATAN: jangan berikan sisa dapur ke babi — risiko demam babi Afrika (ASF, terkonfirmasi di Indonesia sejak 2019). Periksa aturan setempat dulu.");
      }
      if (kode === "JP") {
        return hasil(false, "belum-dicek",
          "Aturan Jepang belum dicek Ijol (Jepang punya sistem pakan berlisensi Eco-feed yang belum dimodelkan) — default aman: kompos. Ini bukan pernyataan hukum Jepang.");
      }
      return hasil(false, "belum-dicek",
        "Aturan negara ini belum dicek — default aman: sisa dapur/katering hanya ke kompos.");
    }
    // Organik tanaman murni (daun/kulit buah, tanpa sisa dapur).
    if (kode === "ID" || negaraDiUE(kode)) {
      return hasil(true, "bersyarat",
        "Organik tanaman hanya layak pakan bila benar-benar bukan sisa dapur/katering dan tidak tercemar. Bila isinya sisa dapur, aturan sisa dapur yang berlaku.");
    }
    return hasil(false, "belum-dicek",
      "Aturan negara ini belum dicek — default aman: organik ke kompos.");
  }
  if (untuk === "kompos") {
    if (jenis === "sisa-makanan" || jenis === "organik") {
      return hasil(true, "boleh", "");
    }
    return hasil(false, "dilarang",
      "Bahan ini tidak bisa dikomposkan. Kompos hanya untuk bahan organik.");
  }
  if (untuk === "daur-ulang") {
    if (["plastik", "kertas", "tekstil", "logam", "kaca"].indexOf(jenis) !== -1) {
      return hasil(true, "boleh", "");
    }
    return hasil(false, "dilarang",
      "Bahan organik tidak masuk jalur daur ulang pengepul — arahkan ke kompos/pakan sesuai aturan negara.");
  }
  if (untuk === "bahan-baku") {
    if (dagingIkan || sisaDapur) {
      return hasil(false, "dilarang",
        "Bahan mengandung daging/ikan atau sisa dapur tidak diarahkan sebagai bahan baku umum — gunakan jalur kompos/pakan sesuai aturan negara.");
    }
    if (jenis === "sisa-makanan") {
      return hasil(false, "dilarang",
        "Sisa makanan tidak diarahkan sebagai bahan baku umum — gunakan jalur kompos/pakan sesuai aturan negara.");
    }
    return hasil(true, "boleh", "");
  }
  return hasil(false, "dilarang", "Tujuan tidak dikenal.");
}

function sumberAturan(kode) {
  if (negaraDiUE(kode)) return "Regulasi EC 1069/2009 Pasal 11 (sisa katering)";
  if (kode === "ID") return "Praktik umum, belum diverifikasi; peringatan ASF";
  if (kode === "JP") return "Belum dicek Ijol (Eco-feed belum dimodelkan)";
  return "Belum dicek Ijol — default aman";
}

// Kartu aturan yang tampil di hasil satu pintu.
function kartuAturan(kodeNegara) {
  var kode = normalisasiNegara(kodeNegara);
  var dasar = { kode: kode, negara: namaNegara(kode),
    sumber: sumberAturan(kode), tanggalCek: TANGGAL_CEK_ATURAN,
    catatan: "Panduan kehati-hatian Ijol, bukan nasihat hukum. Periksa aturan setempat sebelum menyerahkan sisa dapur ke peternak." };
  if (negaraDiUE(kode)) {
    dasar.tingkat = "dilarang";
    dasar.judul = "Sisa dapur/katering: DILARANG ke pakan ternak";
    dasar.isi = "Di Uni Eropa sisa dapur/katering hanya ke kompos (Regulasi EC 1069/2009 Pasal 11). Organik tanaman murni bersyarat. Plastik/kaca/logam tidak pernah ke pakan/kompos.";
  } else if (kode === "ID") {
    dasar.tingkat = "bersyarat";
    dasar.judul = "Sisa dapur ke pakan: BERSYARAT, belum diverifikasi";
    dasar.isi = "Praktik umum di Indonesia, belum diverifikasi Ijol. PERINGATAN KUAT: jangan ke babi — risiko ASF. Daging/ikan tidak pernah ke pakan.";
  } else if (kode === "JP") {
    dasar.tingkat = "belum-dicek";
    dasar.judul = "Jepang: BELUM DICEK — default kompos";
    dasar.isi = "Ijol belum memodelkan aturan Jepang (termasuk Eco-feed berlisensi). Default aman kompos; ini bukan pernyataan hukum Jepang.";
  } else {
    dasar.tingkat = "belum-dicek";
    dasar.judul = "Negara ini: BELUM DICEK — default kompos";
    dasar.isi = "Ijol belum mengecek aturan negara ini. Sisa dapur/katering diarahkan ke kompos sampai ada sumber yang terverifikasi.";
  }
  return dasar;
}

// Opsi tujuan yang masuk akal per jenis (untuk membatasi form).
var TUJUAN_PER_JENIS = {
  "sisa-makanan": ["pakan-ternak", "kompos"],
  "organik": ["kompos", "pakan-ternak", "bahan-baku"],
  "plastik": ["daur-ulang", "bahan-baku"],
  "kertas": ["daur-ulang", "bahan-baku"],
  "tekstil": ["daur-ulang", "bahan-baku"],
  "logam": ["daur-ulang", "bahan-baku"],
  "kaca": ["daur-ulang", "bahan-baku"]
};
var TUJUAN_LABEL = {
  "pakan-ternak": "Pakan Ternak", "kompos": "Kompos",
  "daur-ulang": "Daur Ulang", "bahan-baku": "Bahan Baku"
};

var JENIS_SAMPAH = [
  { id: "sisa-makanan", nama: "Sisa Makanan" },
  { id: "organik", nama: "Organik / Daun" },
  { id: "plastik", nama: "Plastik" },
  { id: "kertas", nama: "Kertas / Kardus" },
  { id: "tekstil", nama: "Tekstil / Kain" },
  { id: "logam", nama: "Logam / Kaleng" },
  { id: "kaca", nama: "Kaca / Botol" }
];

var STATUS = ["ditawarkan", "dicocokkan", "dijemput", "selesai"];
var STATUS_LABEL = {
  "ditawarkan": "Ditawarkan",
  "dicocokkan": "Dicocokkan",
  "dijemput": "Dijemput",
  "selesai": "Selesai"
};

var SEED_OFFERS = [
  { id: "P1", region: "surabaya", negara: "ID", kota: "Surabaya", simulasi: true, jenis: "sisa-makanan", jumlah: 15, satuan: "kg",
    kelurahan: "Tenggilis Mejoyo", kecamatan: "Tenggilis Mejoyo",
    jadwal: "Setiap sore, 16.00", kontak: "Bu RT 03 (WA)",
    status: "ditawarkan", catatan: "Nasi + sayur sisa warung" },
  { id: "P2", region: "surabaya", negara: "ID", kota: "Surabaya", simulasi: true, jenis: "plastik", jumlah: 20, satuan: "kg",
    kelurahan: "Rungkut", kecamatan: "Rungkut",
    jadwal: "Sabtu pagi", kontak: "Pak Budi (WA)",
    status: "ditawarkan", catatan: "Botol Aqua sudah dipilah" },
  { id: "P3", region: "surabaya", negara: "ID", kota: "Surabaya", simulasi: true, jenis: "kertas", jumlah: 10, satuan: "kg",
    kelurahan: "Tenggilis Mejoyo", kecamatan: "Tenggilis Mejoyo",
    jadwal: "Minggu pagi", kontak: "Karang Taruna",
    status: "dicocokkan", catatan: "Kardus bekas toko" },
  { id: "P4", region: "surabaya", negara: "ID", kota: "Surabaya", simulasi: true, jenis: "organik", jumlah: 25, satuan: "kg",
    kelurahan: "Wonocolo", kecamatan: "Wonocolo",
    jadwal: "Senin + Kamis", kontak: "Bu Sari (WA)",
    status: "ditawarkan", catatan: "Daun + kulit buah" },
  // --- Tokyo (SIMULASI demo) ---
  { id: "T1", region: "tokyo", negara: "JP", kota: "Tokyo", simulasi: true, jenis: "sisa-makanan", jumlah: 12, satuan: "kg",
    kelurahan: "Shibuya", kecamatan: "Shibuya",
    jadwal: "Setiap malam, 20.00", kontak: "Ibu Yuki (LINE)",
    status: "ditawarkan", catatan: "Nasi + sayur sisa restoran" },
  { id: "T2", region: "tokyo", negara: "JP", kota: "Tokyo", simulasi: true, jenis: "plastik", jumlah: 18, satuan: "kg",
    kelurahan: "Shinjuku", kecamatan: "Shinjuku",
    jadwal: "Sabtu pagi", kontak: "Takeshi (LINE)",
    status: "ditawarkan", catatan: "Botol PET sudah dipilah" },
  // --- Berlin (SIMULASI demo) ---
  // Uni Eropa: sisa dapur HANYA ke kompos, TIDAK PERNAH ke pakan
  // (Regulasi EC 1069/2009 Pasal 11). B3/BK3 menunjukkan aturan itu.
  { id: "B1", region: "berlin", negara: "DE", kota: "Berlin", simulasi: true, jenis: "organik", jumlah: 20, satuan: "kg",
    kelurahan: "Kreuzberg", kecamatan: "Kreuzberg",
    jadwal: "Senin + Kamis", kontak: "Anna (WhatsApp)",
    status: "ditawarkan", catatan: "Daun + kulit buah" },
  { id: "B2", region: "berlin", negara: "DE", kota: "Berlin", simulasi: true, jenis: "kertas", jumlah: 15, satuan: "kg",
    kelurahan: "Neukölln", kecamatan: "Neukölln",
    jadwal: "Minggu pagi", kontak: "Klaus (WhatsApp)",
    status: "dicocokkan", catatan: "Kardus bekas toko" },
  { id: "B3", region: "berlin", negara: "DE", kota: "Berlin", simulasi: true, jenis: "sisa-makanan", jumlah: 10, satuan: "kg",
    kelurahan: "Kreuzberg", kecamatan: "Kreuzberg",
    jadwal: "Setiap sore, 17.00", kontak: "Lena (WhatsApp)",
    status: "ditawarkan", catatan: "Sisa sayur + roti (tanpa daging/ikan)" }
];

var SEED_NEEDS = [
  { id: "K1", region: "surabaya", negara: "ID", kota: "Surabaya", simulasi: true, jenis: "sisa-makanan", jumlah: 10, satuan: "kg/hari",
    untuk: "pakan-ternak", kelurahan: "Gunung Anyar",
    kecamatan: "Gunung Anyar", kontak: "Peternak ayam Pak Slamet",
    status: "ditawarkan", catatan: "Butuh rutin tiap hari" },
  { id: "K2", region: "surabaya", negara: "ID", kota: "Surabaya", simulasi: true, jenis: "organik", jumlah: 30, satuan: "kg/minggu",
    untuk: "kompos", kelurahan: "Wonocolo", kecamatan: "Wonocolo",
    kontak: "Kelompok tani Wonocolo",
    status: "ditawarkan", catatan: "Buat kompos kebun" },
  { id: "K3", region: "surabaya", negara: "ID", kota: "Surabaya", simulasi: true, jenis: "plastik", jumlah: 50, satuan: "kg/minggu",
    untuk: "daur-ulang", kelurahan: "Rungkut", kecamatan: "Rungkut",
    kontak: "Pengepul Rungkut Jaya",
    status: "dicocokkan", catatan: "Terima botol + gelas plastik" },
  // Tokyo: contoh simulasi; aturan Jepang belum dicek, default kompos.
  { id: "TK1", region: "tokyo", negara: "JP", kota: "Tokyo", simulasi: true, jenis: "sisa-makanan", jumlah: 8, satuan: "kg/hari",
    untuk: "kompos", kelurahan: "Setagaya",
    kecamatan: "Setagaya", kontak: "Kelompok tani Setagaya",
    status: "ditawarkan", catatan: "Butuh rutin tiap hari buat kompos" },
  { id: "TK2", region: "tokyo", negara: "JP", kota: "Tokyo", simulasi: true, jenis: "plastik", jumlah: 40, satuan: "kg/minggu",
    untuk: "daur-ulang", kelurahan: "Shinjuku",
    kecamatan: "Shinjuku", kontak: "Pengepul Shibuya Recycle",
    status: "ditawarkan", catatan: "Terima botol PET + gelas" },
  // Berlin: contoh simulasi; sisa dapur/katering dilarang ke pakan (Pasal 11).
  { id: "BK1", region: "berlin", negara: "DE", kota: "Berlin", simulasi: true, jenis: "organik", jumlah: 25, satuan: "kg/minggu",
    untuk: "kompos", kelurahan: "Prenzlauer Berg",
    kecamatan: "Prenzlauer Berg", kontak: "Kelompok tani Prenzlauer Berg",
    status: "ditawarkan", catatan: "Buat kompos kebun kota" },
  { id: "BK2", region: "berlin", negara: "DE", kota: "Berlin", simulasi: true, jenis: "kertas", jumlah: 30, satuan: "kg/minggu",
    untuk: "daur-ulang", kelurahan: "Kreuzberg",
    kecamatan: "Kreuzberg", kontak: "Pengepul Berlin Recycling",
    status: "ditawarkan", catatan: "Terima kardus + koran" },
  { id: "BK3", region: "berlin", negara: "DE", kota: "Berlin", simulasi: true, jenis: "sisa-makanan", jumlah: 10, satuan: "kg/minggu",
    untuk: "kompos", kelurahan: "Prenzlauer Berg",
    kecamatan: "Prenzlauer Berg", kontak: "Kelompok tani Prenzlauer Berg",
    status: "ditawarkan", catatan: "Sisa dapur di Berlin hanya ke kompos (aturan UE)" },
  { id: "BK4", region: "berlin", negara: "DE", kota: "Berlin", simulasi: true, jenis: "sisa-makanan", jumlah: 10, satuan: "kg/hari",
    untuk: "pakan-ternak", kelurahan: "Kreuzberg",
    kecamatan: "Kreuzberg", kontak: "Peternak contoh Berlin",
    status: "ditawarkan", catatan: "Contoh kebutuhan pakan di Berlin — tampil terblokir oleh aturan UE Pasal 11" }
];

var UPCYCLE_PROJECTS = [
  { id: "U1", dari: "plastik", nama: "Pot Tanaman dari Botol Aqua",
    bahan: ["1 botol Aqua 1,5 L", "Cat / pilox", "Tanah + bibit"],
    alat: ["Cutter", "Gunting"], waktu: "30 menit",
    kesulitan: "Mudah",
    langkah: [
      "Potong botol jadi dua, bagian bawah jadi pot.",
      "Lubangi dasar pot buat drainase (3 lubang kecil).",
      "Cat bagian luar, biarkan kering 10 menit.",
      "Isi tanah, tanam bibit, siram secukupnya."
    ],
    hasil: "Pot tanaman gantung / meja, tahan 6-12 bulan." },
  { id: "U2", dari: "kertas", nama: "Rak Mini dari Kardus",
    bahan: ["2 kardus bekas ukuran sedang", "Lem tembak / lakban", "Kertas kado"],
    alat: ["Cutter", "Penggaris"], waktu: "1 jam",
    kesulitan: "Sedang",
    langkah: [
      "Potong kardus jadi 3 kotak rak ukuran sama.",
      "Rekatkan dengan lem tembak, lapisi lakban di sambungan.",
      "Lapisi luar dengan kertas kado biar rapi.",
      "Pasang di dinding / letakkan di meja."
    ],
    hasil: "Rak 3 susun buat buku dan alat tulis." },
  { id: "U3", dari: "logam", nama: "Lampu Gantung dari Kaleng",
    bahan: ["1 kaleng bekas", "Kabel + fitting lampu", "Cat semprot"],
    alat: ["Paku + palu", "Obeng"], waktu: "45 menit",
    kesulitan: "Sedang",
    langkah: [
      "Bersihkan kaleng, lubangi pola dengan paku + palu.",
      "Cat kaleng, biarkan kering.",
      "Pasang fitting + kabel lewat tutup kaleng.",
      "Gantung, pasang bohlam, nyalakan."
    ],
    hasil: "Lampu gantung motif lubang, cahaya berpola." },
  { id: "U4", dari: "tekstil", nama: "Tas Belanja dari Kain Perca",
    bahan: ["Kain perca / baju bekas", "Benang", "Tali bekas"],
    alat: ["Jarum / mesin jahit", "Gunting"], waktu: "1 jam",
    kesulitan: "Sedang",
    langkah: [
      "Potong kain jadi 2 lembar 40x40 cm.",
      "Jahit tiga sisi, sisakan atas buat bukaan.",
      "Pasang tali di dua sisi atas.",
      "Balik tas, rapikan jahitan."
    ],
    hasil: "Tas belanja kuat, gantiin kantong plastik." },
  { id: "U5", dari: "kaca", nama: "Vas Bunga dari Botol Kaca",
    bahan: ["1 botol kaca bekas", "Cat kaca / pita", "Bunga"],
    alat: ["Kuas"], waktu: "20 menit",
    kesulitan: "Mudah",
    langkah: [
      "Cuci botol sampai bersih, keringkan.",
      "Cat / lilit pita di leher botol.",
      "Isi air, masukkan bunga."
    ],
    hasil: "Vas meja sederhana, cocok buat hiasan." },
  { id: "U6", dari: "plastik", nama: "Tempat Pensil dari Botol",
    bahan: ["1 botol plastik kecil", "Kain flanel", "Lem"],
    alat: ["Cutter", "Gunting"], waktu: "20 menit",
    kesulitan: "Mudah",
    langkah: [
      "Potong botol setinggi 12 cm dari dasar.",
      "Haluskan pinggiran potongan.",
      "Tempel kain flanel di luar botol.",
      "Isi pensil dan pulpen."
    ],
    hasil: "Tempat pensil meja, tahan lama." },
  { id: "U7", dari: "plastik", nama: "Celengan dari Botol Plastik",
    bahan: ["1 botol plastik 600 ml", "Cat / pilox", "Kertas warna buat hiasan"],
    alat: ["Cutter", "Gunting"], waktu: "25 menit",
    kesulitan: "Mudah",
    langkah: [
      "Buat celah koin di badan botol pakai cutter, hati-hati jarinya.",
      "Cat botol, biarkan kering.",
      "Tempel hiasan kertas warna.",
      "Masukkan koin lewat celah."
    ],
    hasil: "Celengan botol, muat koin sampai penuh." },
  { id: "U8", dari: "plastik", nama: "Tempat Sendok dari Botol",
    bahan: ["1 botol plastik 1,5 L", "Cat / stiker"],
    alat: ["Cutter", "Gunting"], waktu: "20 menit",
    kesulitan: "Mudah",
    langkah: [
      "Potong botol 15 cm dari dasar.",
      "Haluskan pinggiran potongan.",
      "Cat / tempel stiker di luar botol.",
      "Isi sendok dan garpu."
    ],
    hasil: "Tempat sendok meja dapur." },
  { id: "U9", dari: "kertas", nama: "Tempat Tisu dari Kardus",
    bahan: ["1 kardus bekas ukuran sedang", "Kertas kado", "Lem"],
    alat: ["Cutter", "Penggaris"], waktu: "30 menit",
    kesulitan: "Mudah",
    langkah: [
      "Potong lubang oval di tutup kardus.",
      "Lapisi luar kardus dengan kertas kado.",
      "Masukkan tisu ke dalam.",
      "Tutup rapat, tarik tisu lewat lubang."
    ],
    hasil: "Kotak tisu meja, gantiin beli baru." },
  { id: "U10", dari: "kertas", nama: "Bingkai Foto dari Kardus",
    bahan: ["Kardus tebal bekas", "Lem tembak / lakban", "Kertas warna"],
    alat: ["Cutter", "Penggaris"], waktu: "40 menit",
    kesulitan: "Sedang",
    langkah: [
      "Potong 2 lembar kardus seukuran foto + 3 cm.",
      "Potong jendela di lembar depan.",
      "Rekatkan 3 sisi, sisakan atas buat masukin foto.",
      "Lapisi dengan kertas warna."
    ],
    hasil: "Bingkai foto meja / dinding." },
  { id: "U11", dari: "kertas", nama: "Keranjang dari Koran Bekas",
    bahan: ["10 lembar koran bekas", "Lem", "Cat / pilox"],
    alat: ["Lidi / sumpit", "Gunting"], waktu: "1 jam",
    kesulitan: "Sedang",
    langkah: [
      "Gulung koran jadi batang pakai lidi.",
      "Anyam batang jadi dasar keranjang.",
      "Anyam ke atas sampai tinggi 15 cm.",
      "Cat, biarkan kering."
    ],
    hasil: "Keranjang kecil buat kunci / pernak-pernik." },
  { id: "U12", dari: "logam", nama: "Tempat Lilin dari Kaleng",
    bahan: ["1 kaleng bekas", "1 lilin kecil", "Cat semprot"],
    alat: ["Paku + palu", "Amplas"], waktu: "30 menit",
    kesulitan: "Mudah",
    langkah: [
      "Bersihkan kaleng, amplas pinggiran yang tajam.",
      "Lubangi pola dengan paku + palu.",
      "Cat kaleng, biarkan kering.",
      "Masukkan lilin, nyalakan."
    ],
    hasil: "Tempat lilin meja, cahaya berpola dari lubang." },
  { id: "U13", dari: "tekstil", nama: "Keset dari Kain Perca",
    bahan: ["Kain perca / baju bekas", "Benang", "Kain alas bekas"],
    alat: ["Jarum / mesin jahit", "Gunting"], waktu: "1,5 jam",
    kesulitan: "Sedang",
    langkah: [
      "Potong kain perca jadi strip 3x20 cm.",
      "Jahit strip ke kain alas, baris demi baris.",
      "Rapikan pinggiran.",
      "Cuci sekali sebelum dipakai."
    ],
    hasil: "Keset kamar mandi / depan pintu, bisa dicuci." },
  { id: "U14", dari: "tekstil", nama: "Sarung Bantal dari Baju Bekas",
    bahan: ["1 baju bekas ukuran besar", "Benang", "1 kancing / resleting bekas"],
    alat: ["Jarum / mesin jahit", "Gunting"], waktu: "45 menit",
    kesulitan: "Sedang",
    langkah: [
      "Potong baju jadi 2 lembar seukuran bantal + 2 cm.",
      "Jahit 3 sisi.",
      "Pasang kancing / resleting di sisi keempat.",
      "Balik, masukkan bantal."
    ],
    hasil: "Sarung bantal baru, motif dari baju lama." },
  { id: "U15", dari: "kaca", nama: "Tempat Bumbu dari Botol Kaca",
    bahan: ["1 botol kaca kecil bekas", "Label / spidol", "Tutup botol"],
    alat: ["Kuas"], waktu: "15 menit",
    kesulitan: "Mudah",
    langkah: [
      "Cuci botol + tutup sampai bersih, keringkan.",
      "Isi bumbu (garam / merica / gula).",
      "Tempel label nama bumbunya."
    ],
    hasil: "Toples bumbu dapur, rapi dan kedap." },
  { id: "U16", dari: "kaca", nama: "Lampion dari Toples Kaca",
    bahan: ["1 toples kaca bekas", "Lilin LED kecil", "Pita / tali rami"],
    alat: ["Gunting"], waktu: "25 menit",
    kesulitan: "Mudah",
    langkah: [
      "Cuci toples sampai bersih, keringkan.",
      "Lilit pita / tali rami di leher toples.",
      "Masukkan lilin LED, nyalakan."
    ],
    hasil: "Lampion meja, aman (tanpa api beneran)." },
  { id: "U17", dari: "organik", nama: "Kompos Rumahan dari Sisa Dapur",
    bahan: ["Sisa sayur + kulit buah", "Daun kering", "1 ember bertutup"],
    alat: ["Sekop kecil"], waktu: "15 menit (panen 3 minggu)",
    kesulitan: "Sedang",
    langkah: [
      "Lapisi ember dengan daun kering.",
      "Masukkan sisa dapur, tutup dengan daun kering.",
      "Aduk tiap 3 hari, jaga tetap lembap.",
      "Panen kompos setelah 3 minggu."
    ],
    hasil: "Kompos buat tanaman, dari sampah dapur sendiri." },
  { id: "U18", dari: "organik", nama: "Pupuk Cair dari Kulit Buah",
    bahan: ["Kulit pisang / jeruk", "1 liter air", "1 sendok gula"],
    alat: ["Botol bekas 1,5 L"], waktu: "10 menit (panen 2 minggu)",
    kesulitan: "Mudah",
    langkah: [
      "Potong kecil kulit buah, masukkan ke botol.",
      "Tambah air + gula, tutup longgar.",
      "Simpan 2 minggu, kocok tiap 2 hari.",
      "Saring, encerkan 1:10 sebelum disiram ke tanaman."
    ],
    hasil: "Pupuk cair buat tanaman, gratis dari kulit buah." },
  { id: "U19", dari: "sisa-makanan", nama: "Pakan Ayam dari Nasi Sisa",
    bahan: ["Nasi sisa", "Dedak / bekatul", "Air hangat"],
    alat: ["Ember", "Sendok besar"], waktu: "15 menit",
    kesulitan: "Mudah",
    langkah: [
      "Campur nasi sisa dengan dedak 1:1.",
      "Tambah air hangat sedikit, aduk sampai menggumpal.",
      "Diamkan 10 menit.",
      "Berikan ke ayam selagi segar."
    ],
    hasil: "Pakan ayam dari nasi sisa, hemat pakan pabrik." },
  { id: "U20", dari: "sisa-makanan", nama: "Kerupuk dari Nasi Sisa",
    bahan: ["2 mangkok nasi sisa", "3 sendok tepung tapioka", "Garam + bawang putih"],
    alat: ["Wajan", "Plastik / daun pisang"], waktu: "1 jam + jemur 1 hari",
    kesulitan: "Sedang",
    langkah: [
      "Tumbuk nasi sisa sampai halus.",
      "Campur tapioka + garam + bawang putih.",
      "Bentuk tipis-tipis di plastik.",
      "Jemur sampai kering (1 hari), goreng sampai mengembang."
    ],
    hasil: "Kerupuk nasi (karak), camilan dari nasi sisa." }
];

// Kreator + link dukungan untuk tiap proyek upcycle.
// Uang TIDAK lewat Ijol — tombol "Dukung kreator" mengarah ke link
// milik kreator sendiri (Saweria / Ko-fi / PayPal, dll.), jadi tidak
// perlu payment gateway. Data contoh memakai placeholder "#" dengan
// label "contoh"; kreator asli mengisi link sendiri saat memposting.
UPCYCLE_PROJECTS.forEach(function (u) {
  if (!u.gambar) u.gambar = "upcycle/" + u.id.toLowerCase() + ".webp";
  if (!u.kreator) u.kreator = "Kreator Ijol (contoh)";
  if (!u.dukung) u.dukung = "#";
});
