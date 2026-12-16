// Ijol — Modul antarmuka notifikasi (in-app + email transaksional).
//
// Kejujuran yang ditegakkan modul ini:
// - Notifikasi in-app = baris di tabel `notifications`. Itu nyata dan
//   bisa diverifikasi di database. PENTING skema final: client TIDAK
//   bisa insert ke notifications (tidak ada policy insert; grant insert
//   dicabut) — baris hanya ditulis trigger DB (kejadian exchange) atau
//   service-role dari server/Edge Function. Client hanya SELECT milik
//   sendiri + UPDATE kolom read_at.
// - Email TIDAK pernah disimulasikan terkirim. Bila provider email belum
//   dikonfigurasi (env kosong), kirimEmail() menolak dengan error jelas
//   dan status dicatat 'provider_not_configured' — bukan 'sent'.
// - Modul ini tidak konek ke Gmail pribadi siapa pun. Email auth
//   (OTP/konfirmasi) dikirim Supabase Auth lewat SMTP custom yang
//   dikonfigurasi di dashboard; email produk dikirim provider
//   transaksional (mis. Resend free) dari sisi server/Edge Function,
//   TIDAK dari browser dengan API key terbuka.
// - Transaksional vs marketing dipisah: marketing wajib opt-in +
//   unsubscribe; transaksional tidak punya unsubscribe (itu pemberitahuan
//   soal akun/transaksi pengguna sendiri) tetapi tetap menghormati
//   preferensi channel bila pengguna mematikannya, kecuali notifikasi
//   keamanan/moderasi yang wajib.
//
// Skema final: db/migration-20261216-trust.sql (sumber kebenaran).
//   notifications(id uuid, user_id uuid, type text 1-60,
//     payload jsonb <=4096 byte, read_at timestamptz,
//     dedupe_key text unique 1-200, created_at timestamptz)
//   TIDAK ADA kolom category/title/body/email_status: kategori+judul
//   ditaruh modul ini di payload; status email hanya dikembalikan ke
//   pemanggil (tidak tersimpan di DB — jangan klaim tercatat).
//   payload TIDAK BOLEH berisi data privat (kontak/phone); karena itu
//   body bebas dari pemanggil TIDAK disimpan ke payload, hanya dipakai
//   sebagai teks email.
//   TIDAK ADA tabel notification_preferences di migrasi final.
//   bolehKirimEmail() adalah logika murni atas objek preferensi yang
//   diberikan pemanggil, tetapi belum ada tempat menyimpan opt-in/
//   unsubscribe — jadi email marketing TIDAK boleh dikirim sampai
//   migrasi tambahan notification_preferences dibuat (lihat
//   KONFIGURASI.md bagian "Migrasi tambahan yang dibutuhkan").
//   Type yang ditulis trigger DB: 'exchange_requested' (request baru,
//   ke owner) dan 'exchange_state' (perubahan state, ke pihak lawan),
//   dedupe_key 'exchange:<id>:v<state_version>:<user_id>'. Modul ini
//   jangan meng-insert notifikasi exchange yang sama dari server,
//   nanti penerima dapat dua notifikasi untuk kejadian yang sama.
//
// dedupe_key: kunci unik per kejadian logis, mis.
//   "interest:<interest_id>:created" — insert kedua dengan kunci sama
//   ditolak unique constraint dan diperlakukan sebagai "sudah ada",
//   bukan error dan bukan duplikat terkirim.

(function (global) {
  "use strict";

  // Katalog kejadian. category menentukan aturan unsubscribe.
  var KEJADIAN = {
    "account.registered":      { category: "transactional", email: true,
      judul: "Selamat datang di Ijol" },
    "account.verified":        { category: "transactional", email: true,
      judul: "Akunmu terverifikasi" },
    "interest.created":        { category: "transactional", email: true,
      judul: "Ada yang berminat pada listingmu" },
    "interest.accepted":       { category: "transactional", email: true,
      judul: "Minatmu diterima" },
    "interest.rejected":       { category: "transactional", email: true,
      judul: "Minatmu belum diterima" },
    "contact.shared":          { category: "transactional", email: true,
      judul: "Kontak dibagikan untuk pertukaranmu" },
    "exchange.scheduled":      { category: "transactional", email: true,
      judul: "Jadwal pertukaran ditetapkan" },
    "exchange.completed":      { category: "transactional", email: true,
      judul: "Pertukaran selesai" },
    "exchange.disputed":       { category: "transactional", email: true,
      judul: "Sengketa dibuka pada pertukaranmu" },
    "moderation.action":       { category: "transactional", email: true,
      judul: "Tindakan moderasi pada akun/listingmu", wajib: true },
    "account.deleted":         { category: "transactional", email: true,
      judul: "Akunmu dihapus", wajib: true },
    "marketing.digest":        { category: "marketing", email: true,
      judul: "Kabar Ijol" },
    // Ditulis trigger DB, bukan modul ini (lihat header). Didaftarkan
    // supaya UI bisa merender judulnya dari type saja.
    "exchange_requested":      { category: "transactional", email: false,
      judul: "Ada yang berminat pada listingmu" },
    "exchange_state":          { category: "transactional", email: false,
      judul: "Status pertukaranmu berubah" }
  };

  function buatDedupeKey(type, entityId, penerimaId) {
    // Deterministik: kejadian yang sama -> kunci yang sama.
    return [type, String(entityId || ""), String(penerimaId || "")]
      .join(":").slice(0, 200);
  }

  // Konfigurasi provider dibaca dari env yang disuntikkan server/Edge
  // Function. Di browser nilai ini harus kosong — API key provider
  // tidak boleh ada di kode klien.
  function konfigurasiProvider(env) {
    env = env || {};
    var apiKey = env.EMAIL_PROVIDER_API_KEY || "";
    var from = env.EMAIL_FROM || "";
    return {
      terkonfigurasi: !!(apiKey && from),
      provider: env.EMAIL_PROVIDER || "resend",
      from: from,
      // apiKey sengaja tidak dikembalikan ke pemanggil browser.
      _apiKey: apiKey
    };
  }

  function peringatanBelumDikonfigurasi() {
    return "Provider email belum dikonfigurasi (EMAIL_PROVIDER_API_KEY / " +
      "EMAIL_FROM kosong). Notifikasi in-app tetap tersimpan, tetapi " +
      "TIDAK ada email yang dikirim. Lihat notifications.md untuk " +
      "setup tier gratis tanpa kartu.";
  }

  // Insert notifikasi in-app. client WAJIB client service-role di
  // server/Edge Function: skema final tidak memberi client browser
  // policy/grant insert ke notifications, jadi panggilan dari browser
  // akan ditolak RLS (dan itu memang disengaja, anti-spam).
  // Mengembalikan {status:'created'|'duplicate', ...}.
  function buatNotifikasi(client, opts) {
    opts = opts || {};
    var def = KEJADIAN[opts.type];
    if (!def) {
      return Promise.reject(new Error("Jenis notifikasi tidak dikenal: " + opts.type));
    }
    if (!opts.userId) {
      return Promise.reject(new Error("userId penerima wajib."));
    }
    var dedupeKey = opts.dedupeKey ||
      buatDedupeKey(opts.type, opts.entityId, opts.userId);
    // Hanya kolom yang benar-benar ada di skema final. category/title/
    // entity_id masuk payload; body bebas TIDAK disimpan (payload tidak
    // boleh berisi data privat).
    var baris = {
      user_id: opts.userId,
      type: opts.type,
      payload: {
        category: def.category,
        title: String(opts.title || def.judul).slice(0, 200),
        entity_id: opts.entityId != null ? String(opts.entityId) : null
      },
      dedupe_key: dedupeKey
    };
    return client.from("notifications").insert(baris).select("id")
      .then(function (res) {
        if (res.error) {
          // 23505 = unique_violation -> dedupe bekerja, bukan kegagalan.
          if (res.error.code === "23505" ||
              /duplicate|unique/i.test(res.error.message || "")) {
            return { status: "duplicate", dedupeKey: dedupeKey };
          }
          throw new Error("Gagal menyimpan notifikasi: " + res.error.message);
        }
        return {
          status: "created",
          id: res.data && res.data[0] ? res.data[0].id : null,
          dedupeKey: dedupeKey,
          category: def.category
        };
      });
  }

  // Keputusan boleh-kirim-email berdasarkan kategori + preferensi.
  // preferensi: {email_transactional, email_marketing,
  //              marketing_unsubscribed_at} | null (default: transaksional
  //              ya, marketing TIDAK sampai opt-in eksplisit).
  function bolehKirimEmail(type, preferensi) {
    var def = KEJADIAN[type];
    if (!def || !def.email) return { boleh: false, alasan: "kejadian ini tidak beremail" };
    if (def.wajib) return { boleh: true, alasan: "notifikasi wajib (keamanan/moderasi/penghapusan)" };
    if (def.category === "marketing") {
      if (!preferensi || !preferensi.email_marketing ||
          preferensi.marketing_unsubscribed_at) {
        return { boleh: false, alasan: "marketing butuh opt-in dan belum/tidak lagi berlangganan" };
      }
      return { boleh: true, alasan: "opt-in marketing aktif" };
    }
    if (preferensi && preferensi.email_transactional === false) {
      return { boleh: false, alasan: "pengguna mematikan email transaksional" };
    }
    return { boleh: true, alasan: "transaksional" };
  }

  // Kirim email lewat provider. HANYA untuk sisi server (Edge Function /
  // worker) tempat API key aman. Bila env kosong: menolak jujur.
  // fetchFn disuntikkan agar bisa dites tanpa jaringan.
  function kirimEmail(env, pesan, fetchFn) {
    var cfg = konfigurasiProvider(env);
    if (!cfg.terkonfigurasi) {
      var err = new Error(peringatanBelumDikonfigurasi());
      err.code = "provider_not_configured";
      return Promise.reject(err);
    }
    if (!pesan || !pesan.to || !pesan.subject) {
      return Promise.reject(new Error("pesan.to dan pesan.subject wajib."));
    }
    var doFetch = fetchFn ||
      (typeof fetch !== "undefined" ? fetch : null);
    if (!doFetch) {
      return Promise.reject(new Error("fetch tidak tersedia di runtime ini."));
    }
    if (cfg.provider !== "resend") {
      return Promise.reject(new Error(
        "Provider '" + cfg.provider + "' belum diimplementasikan di modul " +
        "ini (baru 'resend'). Tidak ada email yang dikirim."));
    }
    var body = {
      from: cfg.from,
      to: [pesan.to],
      subject: String(pesan.subject).slice(0, 200),
      text: String(pesan.text || "")
    };
    // Marketing wajib membawa jalan keluar; transaksional tidak.
    if (pesan.category === "marketing") {
      if (!pesan.unsubscribeUrl) {
        return Promise.reject(new Error(
          "Email marketing wajib punya unsubscribeUrl. Tidak dikirim."));
      }
      body.headers = { "List-Unsubscribe": "<" + pesan.unsubscribeUrl + ">" };
      body.text += "\n\nBerhenti menerima email marketing: " + pesan.unsubscribeUrl;
    }
    return doFetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + cfg._apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (teks) {
          throw new Error("Provider menolak email (HTTP " + res.status +
            "): " + String(teks).slice(0, 300));
        });
      }
      return res.json().then(function (json) {
        return { status: "sent", providerId: json && json.id ? json.id : null };
      });
    });
  }

  // Alur lengkap satu kejadian: simpan in-app, lalu coba email bila
  // layak. Hasil email dilaporkan apa adanya di emailStatus.
  function notifikasiKejadian(client, env, opts, fetchFn) {
    return buatNotifikasi(client, opts).then(function (hasil) {
      if (hasil.status === "duplicate") {
        return { inApp: "duplicate", emailStatus: "not_requested",
                 dedupeKey: hasil.dedupeKey };
      }
      var izin = bolehKirimEmail(opts.type, opts.preferensi || null);
      if (!izin.boleh) {
        // emailStatus hanya laporan ke pemanggil; skema final tidak
        // punya kolom email_status untuk menyimpannya.
        return { inApp: "created", emailStatus: "skipped_opt_out",
                 alasan: izin.alasan, dedupeKey: hasil.dedupeKey };
      }
      if (!opts.emailPenerima) {
        return { inApp: "created", emailStatus: "not_requested",
                 alasan: "alamat email penerima tidak diberikan pemanggil",
                 dedupeKey: hasil.dedupeKey };
      }
      var def = KEJADIAN[opts.type];
      return kirimEmail(env, {
        to: opts.emailPenerima,
        subject: opts.title || def.judul,
        text: opts.body || "",
        category: def.category,
        unsubscribeUrl: opts.unsubscribeUrl
      }, fetchFn).then(function () {
        return { inApp: "created", emailStatus: "sent",
                 dedupeKey: hasil.dedupeKey };
      }).catch(function (e) {
        var status = e.code === "provider_not_configured"
          ? "provider_not_configured" : "failed";
        return { inApp: "created", emailStatus: status,
                 peringatan: e.message, dedupeKey: hasil.dedupeKey };
      });
    });
  }

  // Unsubscribe marketing BELUM BISA dicatat: migrasi final tidak punya
  // tabel notification_preferences. Fungsi ini menolak jujur (bukan
  // berpura-pura tercatat) sampai migrasi tambahan dibuat — lihat
  // KONFIGURASI.md. Konsekuensinya email marketing juga tidak boleh
  // dikirim sebelum itu, karena opt-in/unsubscribe tidak tersimpan.
  function catatUnsubscribeMarketing(client, userId) {
    var err = new Error(
      "notification_preferences belum ada di skema DB final, jadi " +
      "unsubscribe marketing belum bisa dicatat. Buat migrasi tambahan " +
      "dulu (lihat KONFIGURASI.md); sampai itu email marketing mati.");
    err.code = "notification_preferences_missing";
    return Promise.reject(err);
  }

  var api = {
    KEJADIAN: KEJADIAN,
    buatDedupeKey: buatDedupeKey,
    konfigurasiProvider: function (env) {
      var c = konfigurasiProvider(env);
      return { terkonfigurasi: c.terkonfigurasi, provider: c.provider,
               from: c.from }; // tanpa api key
    },
    peringatanBelumDikonfigurasi: peringatanBelumDikonfigurasi,
    buatNotifikasi: buatNotifikasi,
    bolehKirimEmail: bolehKirimEmail,
    kirimEmail: kirimEmail,
    notifikasiKejadian: notifikasiKejadian,
    catatUnsubscribeMarketing: catatUnsubscribeMarketing
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.IjolNotifications = api;
})(typeof window !== "undefined" ? window : globalThis);
