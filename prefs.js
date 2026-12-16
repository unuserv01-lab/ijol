/* Ijol — toggle bahasa ID/EN + tema terang/gelap (mode dari IJOL-UI.html Tuan).
   Pilihan disimpan di localStorage. Terjemahan kamus teks-persis: hanya string
   antarmuka yang dikenal yang diganti, konten pengguna tidak disentuh. */
(function () {
  var DICT = {
    "Sampah lokal · Ide global": "Waste is local · Ideas are global",
    "Sampah lokal.": "Waste is local.",
    "Ide global.": "Ideas are global.",
    "Sampah yang satu buang, jadi rezeki yang lain butuh — di kotamu sendiri. Ide upcycle bisa ditonton dari negara mana pun.":
      "What one person throws away becomes what another needs — in your own city. Upcycle ideas can be watched from any country.",
    "Panduan tujuan per negara:": "Destination guide by country:",
    "sampahmu boleh ke mana di negaramu — bersumber, bertanggal, dan jujur bilang belum tahu. Bukan nasihat hukum.":
      "where your waste may go in your country — sourced, dated, and honest about what is unknown. Not legal advice.",
    "Cari penerima →": "Find a recipient →",
    "Aku punya sampah ini, bisa jadi apa?": "I have this waste. What can it become?",
    "Satu pintu, tiga jalan: orang yang butuh di negara sama, pengepul/daur ulang senegara, ide upcycle + link dukungan kreatornya.":
      "One door, three ways: someone who needs it in the same country, a collector/recycler in your country, and upcycle ideas + creator support links.",
    "Foto sampah (opsional, hanya referensi)": "Waste photo (optional, reference only)",
    "Negaramu (pilih dari daftar)": "Your country (choose from the list)",
    "Pilih jenis sampahmu:": "Choose your waste type:",
    "Sisa Makanan": "Food Scraps", "Organik / Daun": "Organic / Leaves",
    "Plastik": "Plastic", "Kertas / Kardus": "Paper / Cardboard",
    "Tekstil / Kain": "Textile / Fabric", "Logam / Kaleng": "Metal / Cans",
    "Kaca / Botol": "Glass / Bottles",
    "Semua Wilayah": "All Areas",
    "Penawaran": "Offers", "Kebutuhan": "Needs", "Upcycle": "Upcycle",
    "Pasang Iklan": "Post a Listing",
    "Penawaran Sampah": "Waste Offers",
    "Warga yang punya sampah dan mau dijemput / disalurkan.":
      "People who have waste to be picked up / passed on.",
    "Peternak, petani, dan pengepul yang butuh sampah.":
      "Farmers, growers, and collectors who need waste.",
    "Ide Upcycle — Sampah Jadi Barang": "Upcycle Ideas — Waste Into Goods",
    "Feed global — ide upcycle dari negara mana pun. Hanya konten upcycle, bukan apa pun. Tiap proyek lengkap bahan, waktu, dan langkah.":
      "A global feed — upcycle ideas from any country. Upcycle content only. Every project lists materials, time, and steps.",
    "Pasang Penawaran": "Post an Offer",
    "Isi negara dan kotamu sendiri. Tukar sampah hanya lokal (negara sama, area sama diprioritaskan).":
      "Enter your own country and city. Waste exchange is local only (same country, same area first).",
    "Negara (pilih dari daftar)": "Country (choose from the list)",
    "Kota": "City", "Jenis sampah": "Waste type", "Jumlah (kg)": "Amount (kg)",
    "Kelurahan / Area": "Neighbourhood / Area", "Jadwal": "Schedule",
    "Kontak (nama + WA)": "Contact (name + WhatsApp)", "Catatan": "Notes",
    "Privasi: kontakmu tidak tampil publik. Kontak hanya dibagikan ke pihak pertukaran setelah kalian berdua sama-sama setuju. Jangan isi alamat rumah persis. Foto tidak diupload.":
      "Privacy: your contact is not public. It is shared with your exchange partner only after you both agree. Do not enter your exact home address. Photos are not uploaded.",
    "Mengandung daging / ikan": "Contains meat / fish",
    "Daging dan ikan tidak pernah boleh jadi pakan ternak (di negara mana pun).":
      "Meat and fish must never become animal feed (in any country).",
    "Simpan Penawaran": "Save Offer",
    "Pasang Kebutuhan": "Post a Need",
    "Jenis yang dibutuhkan": "Type needed", "Untuk apa": "For what",
    "Pakan Ternak": "Animal Feed", "Kompos": "Compost",
    "Daur Ulang": "Recycling", "Bahan Baku": "Raw Material",
    "Kelurahan / Area ": "Neighbourhood / Area ",
    "Kontak (nama + peran)": "Contact (name + role)",
    "Privasi: kontakmu tidak tampil publik dan hanya dibagikan setelah kedua pihak pertukaran setuju.":
      "Privacy: your contact is not public and is shared only after both exchange partners agree.",
    "Simpan Kebutuhan": "Save Need",
    "Notifikasi": "Notifications",
    "Login untuk melihat notifikasi pertukaranmu.":
      "Log in to see your exchange notifications.",
    "Notifikasi dalam aplikasi saja; email produk belum aktif (provider belum dikonfigurasi).":
      "In-app notifications only; product email is not active yet (provider not configured).",
    "Dampak Ijol — jujur, dipisah": "Ijol Impact — honest, kept separate",
    "Muat listing berikutnya": "Load more listings",
    "Status: ditawarkan → dicocokkan → dijemput → selesai.":
      "Status: offered → matched → picked up → completed.",
    "Harga pengepul di halaman ini HARGA CONTOH, bukan harga beneran.":
      "Collector prices on this page are EXAMPLE prices, not real ones.",
    "Tentang Ijol — jujur soal kompetitor": "About Ijol — honest about competitors",
    "Syarat Layanan & Kebijakan Privasi": "Terms of Service & Privacy Policy",
    "(versi v1.0-draf-2026-12-16, draf menunggu tinjauan ahli hukum).":
      "(version v1.0-draft-2026-12-16, draft awaiting legal review).",
    "Gelap": "Dark", "Terang": "Light",
    "Syarat Layanan (TOS)": "Terms of Service (TOS)",
    "Kebijakan Privasi": "Privacy Policy", "Dokumen Legal": "Legal Documents"
  };
  var lang = localStorage.getItem("ijol-lang") || "id";
  var theme = localStorage.getItem("ijol-theme") || "light";
  var originals = new WeakMap();

  function translateNode(node) {
    var raw = node.nodeValue;
    if (!raw || !raw.trim()) return;
    if (!originals.has(node)) originals.set(node, raw);
    var orig = originals.get(node);
    if (lang === "en") {
      var key = orig.trim();
      if (DICT[key]) node.nodeValue = orig.replace(key, DICT[key]);
    } else if (node.nodeValue !== orig) {
      node.nodeValue = orig;
    }
  }
  function translateTree(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p || p.closest("script,style,#btn-bahasa")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(translateNode);
  }
  function apply() {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = theme;
    var bl = document.getElementById("btn-bahasa");
    var bt = document.getElementById("btn-tema");
    if (bl) { bl.textContent = lang === "id" ? "🌐 EN" : "🌐 ID";
      bl.setAttribute("aria-label", lang === "id" ? "Switch to English" : "Ganti ke Bahasa Indonesia"); }
    if (bt) {
      var label = theme === "light" ? (lang === "id" ? "Gelap" : "Dark")
                                    : (lang === "id" ? "Terang" : "Light");
      bt.textContent = (theme === "light" ? "☾ " : "☀ ") + label;
      bt.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    }
    translateTree(document.body);
  }
  window.ijolToggleLang = function () {
    lang = lang === "id" ? "en" : "id";
    localStorage.setItem("ijol-lang", lang); apply();
  };
  window.ijolToggleTheme = function () {
    theme = theme === "light" ? "dark" : "light";
    localStorage.setItem("ijol-theme", theme); apply();
  };
  new MutationObserver(function (muts) {
    if (lang !== "en") return;
    muts.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType === 3) translateNode(n);
        else if (n.nodeType === 1) translateTree(n);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
  apply();
})();
