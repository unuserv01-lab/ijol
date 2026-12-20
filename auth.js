// Ijol — modul auth (vanilla JS, global IjolAuth).
// Login Google (scope openid email profile saja) + email magic link/OTP
// lewat Supabase Auth. Browsing publik TIDAK butuh login; posting wajib
// login dengan email terverifikasi + profil lengkap (lihat
// requireVerifiedEmail / requireCompleteProfile).
//
// Prinsip jujur: kegagalan ditampilkan apa adanya (pesan error Supabase),
// tidak ada sukses simulasi. Bila provider Google belum dikonfigurasi di
// Supabase, error-nya ditampilkan + petunjuk konfigurasi belum selesai.
//
// Urutan muat: supabase-js CDN -> data.js -> app.js -> auth.js -> exchange.js
// Modul ini memakai ulang client app.js (window.supabaseClient lewat
// supabaseReady()) supaya tidak ada dua GoTrueClient; bila belum ada,
// membuat client sendiri dari window.SUPABASE_URL / SUPABASE_ANON_KEY
// (global yang didefinisikan app.js). Anon key publik by design;
// keamanan bertumpu pada RLS.
(function (global) {
  "use strict";

  var LEGAL_VERSION = "v1.0-draf-2026-12-16";
  // Slug dokumen di legal_documents/legal_acceptances (document_slug).
  // Baris legal_documents (slug, version) WAJIB ditanam admin sebelum
  // persetujuan bisa dicatat (FK legal_acceptances -> legal_documents);
  // bila belum, error FK ditampilkan apa adanya + petunjuk ini.
  var LEGAL_SLUGS = ["tos", "privacy"];
  // Kolom profiles persis skema final (migration-20261216-trust.sql).
  var PROFILE_COLUMNS = "id,display_name,country_code,city,phone," +
    "account_status,age_confirmed_at,tos_version,privacy_version," +
    "consent_at,created_at,updated_at";
  // Halaman legal gabungan (ToS + Privasi). Koordinator: sesuaikan path
  // bila file legal diletakkan di tempat lain.
  var LEGAL_URL = "legal/index.html";

  var client = null;
  var currentUser = null;
  var currentProfile = null;
  var authListeners = [];
  var profileLoadedFor = null;

  // --- util -----------------------------------------------------------------
  function escFallback(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function esc(s) {
    return (typeof global.esc === "function") ? global.esc(s) : escFallback(s);
  }
  function potong(s, maks) { return String(s == null ? "" : s).slice(0, maks); }
  function el(id) {
    return (typeof document !== "undefined") ? document.getElementById(id) : null;
  }

  // --- client ----------------------------------------------------------------
  function getClient() {
    if (client) return client;
    // Pakai ulang client app.js bila ada.
    if (typeof global.supabaseReady === "function") {
      try { global.supabaseReady(); } catch (e) { /* lanjut fallback */ }
    }
    if (global.supabaseClient) { client = global.supabaseClient; return client; }
    var url = global.SUPABASE_URL;
    var key = global.SUPABASE_ANON_KEY;
    if (!url || !key || String(url).indexOf("___") === 0) return null;
    if (!global.supabase || !global.supabase.createClient) return null;
    try {
      client = global.supabase.createClient(url, key);
      return client;
    } catch (e) { return null; }
  }

  function clientAtauError() {
    var c = getClient();
    if (!c) {
      throw new Error("Supabase belum terkonfigurasi/terjangkau di halaman ini " +
        "(SUPABASE_URL / SUPABASE_ANON_KEY / CDN supabase-js belum siap).");
    }
    return c;
  }

  // Pesan error Supabase apa adanya + petunjuk bila provider belum aktif.
  function pesanError(err, konteks) {
    var msg = (err && err.message) ? err.message : String(err || "error tidak dikenal");
    var teks = (konteks ? konteks + ": " : "") + msg;
    if (/provider is not enabled|unsupported provider|provider.*not.*configur/i.test(msg)) {
      teks += " — Konfigurasi login Google di Supabase belum selesai " +
        "(Authentication > Providers > Google belum diaktifkan/diisi Client ID & Secret). " +
        "Gunakan login email di bawah, atau hubungi pengelola Ijol.";
    }
    if (/redirect/i.test(msg) && /not allowed|invalid/i.test(msg)) {
      teks += " — URL redirect belum didaftarkan di Supabase " +
        "(Authentication > URL Configuration). Konfigurasi belum selesai.";
    }
    return teks;
  }

  function tampilPesan(teks, jenis) {
    var box = el("ijol-auth-pesan");
    if (box) {
      box.className = "ijol-pesan " + (jenis === "error" ? "ijol-pesan-error" : "ijol-pesan-info");
      box.textContent = teks; // textContent: tidak pernah HTML mentah
      box.style.display = teks ? "block" : "none";
    }
    return teks;
  }
  function tampilError(err, konteks) {
    return tampilPesan(pesanError(err, konteks), "error");
  }

  // --- status user ------------------------------------------------------------
  // Email terverifikasi: email_confirmed_at (atau confirmed_at lama) terisi.
  // Login Google mengisi field ini; magic link/OTP juga (klik link = verifikasi).
  function isVerifiedEmail(user) {
    if (!user || !user.email) return false;
    return !!(user.email_confirmed_at || user.confirmed_at);
  }

  function namaTampil(user, profile) {
    if (profile && profile.display_name) return profile.display_name;
    var meta = (user && user.user_metadata) || {};
    return meta.full_name || meta.name || (user && user.email) || "Ijol";
  }

  // Lengkap menurut gerbang DB (posts/exchange insert): akun active,
  // age_confirmed_at + consent_at terisi — ditambah syarat frontend
  // nama/negara/kota dan versi legal yang sedang berlaku.
  function profilLengkap(profile) {
    return !!(profile && profile.display_name && profile.country_code &&
      profile.city && profile.account_status === "active" &&
      profile.age_confirmed_at && profile.consent_at &&
      profile.tos_version === LEGAL_VERSION &&
      profile.privacy_version === LEGAL_VERSION);
  }

  // Validasi murni form profil (bisa dites tanpa DOM). Batas mengikuti
  // check constraint DB: display_name 1-80, city <=120, phone 5-32
  // (opsional, privat), country_code ^[A-Z]{2}$.
  // input: {displayName, countryCode, city, phone, isAdult, acceptTos,
  //         acceptPrivacy}
  // daftarKode: array kode ISO yang sah (dari NEGARA data.js); boleh kosong
  // untuk melewati cek daftar (format 2 huruf tetap dicek).
  function validateProfileForm(input, daftarKode) {
    var errors = [];
    var nama = String((input && input.displayName) || "").trim();
    var kota = String((input && input.city) || "").trim();
    var telepon = String((input && input.phone) || "").trim();
    var kode = String((input && input.countryCode) || "").trim().toUpperCase();
    if (!nama) errors.push("Nama tampil wajib diisi.");
    if (nama.length > 80) errors.push("Nama tampil maksimal 80 karakter.");
    if (kode === "XX") {
      errors.push("Pilih negara asalmu dari daftar; negara lain belum didukung Ijol.");
    } else if (!/^[A-Z]{2}$/.test(kode)) {
      errors.push("Pilih negara dari daftar.");
    } else if (daftarKode && daftarKode.length && daftarKode.indexOf(kode) === -1) {
      errors.push("Negara harus dipilih dari daftar yang tersedia.");
    }
    if (!kota) errors.push("Kota wajib diisi.");
    if (kota.length > 120) errors.push("Kota maksimal 120 karakter.");
    if (telepon && (telepon.length < 5 || telepon.length > 32)) {
      errors.push("Nomor telepon (opsional) harus 5-32 karakter.");
    }
    if (!input || input.isAdult !== true) {
      errors.push("Kamu harus mengonfirmasi berusia 18 tahun atau lebih.");
    }
    if (!input || input.acceptTos !== true) {
      errors.push("Kamu harus menyetujui Syarat Layanan (ToS).");
    }
    if (!input || input.acceptPrivacy !== true) {
      errors.push("Kamu harus menyetujui Kebijakan Privasi.");
    }
    return {
      ok: errors.length === 0,
      errors: errors,
      value: { display_name: nama, country_code: kode, city: kota,
        phone: telepon || null }
    };
  }

  function daftarKodeNegara() {
    if (Array.isArray(global.NEGARA)) {
      return global.NEGARA.map(function (n) { return n.kode; });
    }
    return [];
  }

  // --- sesi -------------------------------------------------------------------
  function getSession() {
    var c = getClient();
    if (!c) return Promise.resolve(null);
    return c.auth.getSession().then(function (res) {
      if (res.error) throw res.error;
      var session = res.data ? res.data.session : null;
      currentUser = session ? session.user : null;
      return session;
    });
  }

  function getUser() {
    return getSession().then(function (s) { return s ? s.user : null; });
  }

  function onAuthStateChange(cb) {
    if (typeof cb === "function") authListeners.push(cb);
    return function berhenti() {
      authListeners = authListeners.filter(function (f) { return f !== cb; });
    };
  }
  function kabariListeners(event, session) {
    authListeners.slice().forEach(function (cb) {
      try { cb(event, session, currentUser); } catch (e) { /* listener lain tetap jalan */ }
    });
  }

  // Gerbang posting: login + email terverifikasi.
  // Mengembalikan {ok:true,user} atau {ok:false,alasan} — tidak melempar.
  function requireVerifiedEmail() {
    return getSession().then(function (session) {
      if (!session || !session.user) {
        return { ok: false, alasan: "Kamu harus login dulu untuk memasang iklan / mengajukan pertukaran. Melihat-lihat tetap bebas tanpa login." };
      }
      if (!isVerifiedEmail(session.user)) {
        return { ok: false, user: session.user, alasan: "Email akunmu belum terverifikasi. Buka link verifikasi yang dikirim ke emailmu, lalu login lagi." };
      }
      return { ok: true, user: session.user };
    }).catch(function (err) {
      return { ok: false, alasan: pesanError(err, "Gagal memeriksa sesi login") };
    });
  }

  // Gerbang posting lengkap: terverifikasi + profil lengkap + legal versi kini.
  function requireCompleteProfile() {
    return requireVerifiedEmail().then(function (cek) {
      if (!cek.ok) return cek;
      return loadProfile().then(function (profile) {
        if (profile && profile.account_status &&
            profile.account_status !== "active") {
          return { ok: false, user: cek.user, profile: profile,
            alasan: "Akunmu berstatus \"" + profile.account_status +
              "\", jadi belum bisa memasang iklan / mengajukan pertukaran. " +
              "Hubungi pengelola Ijol bila ini keliru." };
        }
        if (!profilLengkap(profile)) {
          return { ok: false, user: cek.user, profile: profile,
            alasan: "Lengkapi profil dulu (nama tampil, negara, kota, konfirmasi 18+, persetujuan ToS & Privasi versi kini) sebelum memasang iklan." };
        }
        return { ok: true, user: cek.user, profile: profile };
      });
    });
  }

  // --- aksi auth ---------------------------------------------------------------
  function originRedirect() {
    return global.location ? global.location.origin : undefined;
  }

  function signInGoogle() {
    var c;
    try { c = clientAtauError(); } catch (e) { tampilError(e); return Promise.reject(e); }
    return c.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: originRedirect(),
        scopes: "openid email profile"
      }
    }).then(function (res) {
      if (res.error) { tampilError(res.error, "Login Google gagal"); throw res.error; }
      // Sukses = browser diarahkan ke Google; tidak ada yang perlu dirender.
      return res.data;
    }).catch(function (err) {
      tampilError(err, "Login Google gagal");
      throw err;
    });
  }

  function signInEmailOtp(email) {
    var bersih = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bersih)) {
      var e = new Error("Format email tidak valid.");
      tampilError(e);
      return Promise.reject(e);
    }
    var c;
    try { c = clientAtauError(); } catch (e2) { tampilError(e2); return Promise.reject(e2); }
    return c.auth.signInWithOtp({
      email: bersih,
      options: { emailRedirectTo: originRedirect(), shouldCreateUser: true }
    }).then(function (res) {
      if (res.error) { tampilError(res.error, "Kirim link login gagal"); throw res.error; }
      tampilPesan("Link login (magic link) dikirim ke " + bersih +
        ". Buka email itu dan klik linknya untuk masuk — link sekaligus memverifikasi emailmu. " +
        "Kalau tidak sampai dalam beberapa menit, cek folder spam.", "info");
      return res.data;
    }).catch(function (err) {
      tampilError(err, "Kirim link login gagal");
      throw err;
    });
  }

  // Alternatif OTP kode 6 digit (bila template email Supabase memakai kode).
  function verifyEmailOtp(email, token) {
    var c;
    try { c = clientAtauError(); } catch (e) { tampilError(e); return Promise.reject(e); }
    return c.auth.verifyOtp({
      email: String(email || "").trim().toLowerCase(),
      token: String(token || "").trim(),
      type: "email"
    }).then(function (res) {
      if (res.error) { tampilError(res.error, "Kode OTP ditolak"); throw res.error; }
      currentUser = res.data && res.data.user ? res.data.user : currentUser;
      return res.data;
    });
  }

  function signOut() {
    var c = getClient();
    if (!c) return Promise.resolve();
    return c.auth.signOut().then(function (res) {
      if (res.error) { tampilError(res.error, "Keluar gagal"); throw res.error; }
      currentUser = null;
      currentProfile = null;
      profileLoadedFor = null;
      renderAuthBar();
      tampilPesan("Kamu sudah keluar. Melihat-lihat tetap bisa tanpa login.", "info");
    });
  }

  // --- profil + legal ------------------------------------------------------------
  function loadProfile(paksaMuatUlang) {
    var c = getClient();
    if (!c || !currentUser) return Promise.resolve(null);
    if (!paksaMuatUlang && profileLoadedFor === currentUser.id && currentProfile) {
      return Promise.resolve(currentProfile);
    }
    return c.from("profiles").select(PROFILE_COLUMNS)
      .eq("id", currentUser.id).maybeSingle()
      .then(function (res) {
        if (res.error) throw res.error;
        currentProfile = res.data || null;
        profileLoadedFor = currentUser.id;
        return currentProfile;
      });
  }

  function getProfile() { return currentProfile; }

  // Simpan profil + catat persetujuan ToS & Privasi versi kini.
  // Dua tahap supaya cap persetujuan tidak terisi sebelum bukti
  // legal_acceptances benar-benar tercatat:
  //   1. upsert kolom dasar (cap lama dipertahankan apa adanya —
  //      age_confirmed_at/consent_at sekali isi, trigger DB menolak
  //      perubahan; account_status tidak pernah dikirim client).
  //   2. insert legal_acceptances (document_slug tos/privacy).
  //   3. update cap: age_confirmed_at/consent_at (nilai lama bila
  //      sudah ada, sekarang bila baru) + tos_version/privacy_version.
  // Bila tahap 2 gagal (mis. legal_documents belum ditanam admin),
  // profil dasar tersimpan tapi profilLengkap() tetap false dan
  // error ditampilkan apa adanya.
  function saveProfile(input) {
    var hasil = validateProfileForm(input, daftarKodeNegara());
    if (!hasil.ok) {
      var e = new Error(hasil.errors.join(" "));
      tampilError(e);
      return Promise.reject(e);
    }
    return requireVerifiedEmail().then(function (cek) {
      if (!cek.ok) { tampilPesan(cek.alasan, "error"); throw new Error(cek.alasan); }
      var c = clientAtauError();
      return loadProfile(true).then(function (lama) {
        if (lama && lama.account_status && lama.account_status !== "active") {
          throw new Error("Akunmu berstatus \"" + lama.account_status +
            "\" — profil tidak bisa diubah dari sini. Hubungi pengelola Ijol.");
        }
        var row = {
          id: cek.user.id,
          display_name: hasil.value.display_name,
          country_code: hasil.value.country_code,
          city: hasil.value.city,
          phone: hasil.value.phone
        };
        if (lama) {
          // Pertahankan cap yang sudah tercatat persis seperti semula.
          row.age_confirmed_at = lama.age_confirmed_at || null;
          row.consent_at = lama.consent_at || null;
          row.tos_version = lama.tos_version || null;
          row.privacy_version = lama.privacy_version || null;
        }
        return c.from("profiles").upsert(row).select(PROFILE_COLUMNS).single()
          .then(function (res) {
            if (res.error) throw res.error;
            currentProfile = res.data;
            profileLoadedFor = cek.user.id;
            return catatLegal(c, cek.user.id);
          })
          .then(function () {
            var sekarang = new Date().toISOString();
            var cap = {
              age_confirmed_at: (lama && lama.age_confirmed_at) || sekarang,
              consent_at: (lama && lama.consent_at) || sekarang,
              tos_version: LEGAL_VERSION,
              privacy_version: LEGAL_VERSION
            };
            return c.from("profiles").update(cap).eq("id", cek.user.id)
              .select(PROFILE_COLUMNS).single();
          })
          .then(function (res) {
            if (res.error) throw res.error;
            currentProfile = res.data;
            profileLoadedFor = cek.user.id;
            renderAuthBar();
            tampilPesan("Profil tersimpan. Sekarang kamu bisa memasang iklan dan mengajukan pertukaran.", "info");
            return currentProfile;
          });
      });
    }).catch(function (err) {
      tampilError(err, "Simpan profil gagal");
      throw err;
    });
  }

  function catatLegal(c, userId) {
    return c.from("legal_acceptances")
      .select("document_slug,version")
      .eq("user_id", userId).eq("version", LEGAL_VERSION)
      .then(function (res) {
        if (res.error) throw res.error;
        var sudah = {};
        (res.data || []).forEach(function (r) { sudah[r.document_slug] = true; });
        var baru = LEGAL_SLUGS.filter(function (d) { return !sudah[d]; })
          .map(function (d) {
            return { user_id: userId, document_slug: d, version: LEGAL_VERSION };
          });
        if (!baru.length) return null;
        return c.from("legal_acceptances").insert(baru).then(function (r2) {
          if (r2.error) {
            var msg = r2.error.message || String(r2.error);
            if (/foreign key|legal_documents/i.test(msg)) {
              throw new Error(msg + " — Dokumen legal versi " + LEGAL_VERSION +
                " belum ditanam pengelola di tabel legal_documents " +
                "(slug tos & privacy), jadi persetujuan belum bisa dicatat. " +
                "Profil dasarmu tersimpan, tapi posting belum bisa sampai ini beres.");
            }
            throw r2.error;
          }
          return r2.data;
        });
      });
  }

  // --- hapus akun & ekspor data ---------------------------------------------------
  // Hapus akun BELUM otomatis: permintaan dicatat sebagai laporan
  // (user_reports target_type='profile', reason='account_deletion_request',
  // status awal 'open' dari DB) untuk diproses pengelola. DB memang
  // mengizinkan soft-delete sendiri (account_status active->deleted),
  // tapi itu tidak menghapus data/auth user, jadi frontend tidak
  // mengklaimnya sebagai penghapusan — jalur manual ini yang jujur.
  // Jujur ke user: akun/data belum terhapus sampai pengelola memprosesnya.
  function requestAccountDeletion(alasan) {
    return requireVerifiedEmail().then(function (cek) {
      if (!cek.ok) { tampilPesan(cek.alasan, "error"); throw new Error(cek.alasan); }
      var c = clientAtauError();
      return c.from("user_reports").insert({
        reporter_id: cek.user.id,
        target_type: "profile",
        target_id: cek.user.id,
        reason: "account_deletion_request",
        details: potong(String(alasan || ""), 2000) || null
      }).then(function (res) {
        if (res.error) throw res.error;
        tampilPesan("Permintaan hapus akun tercatat dan menunggu diproses pengelola Ijol. " +
          "Ini BELUM otomatis: akun dan datamu belum terhapus sampai pengelola memproses permintaan ini. " +
          "Kamu bisa keluar (logout) sekarang bila mau.", "info");
        return { ok: true, otomatis: false };
      });
    }).catch(function (err) {
      tampilError(err, "Permintaan hapus akun gagal dicatat");
      throw err;
    });
  }

  // Ekspor data sendiri sebagai JSON yang diunduh browser.
  // Bagian yang gagal diambil dicatat jujur di dalam file (field _errors),
  // bukan diam-diam dikosongkan seolah tidak ada data.
  function exportMyData() {
    return requireVerifiedEmail().then(function (cek) {
      if (!cek.ok) { tampilPesan(cek.alasan, "error"); throw new Error(cek.alasan); }
      var c = clientAtauError();
      var uid = cek.user.id;
      var out = {
        exported_at: new Date().toISOString(),
        user: { id: uid, email: cek.user.email,
          email_confirmed_at: cek.user.email_confirmed_at || null,
          created_at: cek.user.created_at || null },
        profile: null, legal_acceptances: [], posts: [], post_contacts: [],
        exchange_requests: [], user_reports: [], notifications: [],
        _errors: {}
      };
      function ambil(nama, query) {
        return query.then(function (res) {
          if (res.error) { out._errors[nama] = res.error.message; return null; }
          return res.data;
        }).catch(function (e) {
          out._errors[nama] = (e && e.message) || String(e);
          return null;
        });
      }
      return Promise.all([
        ambil("profile", c.from("profiles").select(PROFILE_COLUMNS).eq("id", uid).maybeSingle()),
        ambil("legal_acceptances", c.from("legal_acceptances")
          .select("user_id,document_slug,version,accepted_at").eq("user_id", uid)),
        ambil("posts", c.from("posts").select("*").eq("owner_id", uid)),
        ambil("post_contacts", c.from("post_contacts")
          .select("post_id,owner_id,contact_type,contact_text,created_at,updated_at")
          .eq("owner_id", uid)),
        ambil("exchange_requests", c.from("exchange_requests").select("*")
          .or("requester_id.eq." + uid + ",owner_id.eq." + uid)),
        ambil("user_reports", c.from("user_reports")
          .select("id,reporter_id,target_type,target_id,reason,details,status,created_at,updated_at")
          .eq("reporter_id", uid)),
        ambil("notifications", c.from("notifications")
          .select("id,user_id,type,payload,read_at,created_at").eq("user_id", uid))
      ]).then(function (hasil) {
        out.profile = hasil[0];
        out.legal_acceptances = hasil[1] || [];
        out.posts = hasil[2] || [];
        out.post_contacts = hasil[3] || [];
        out.exchange_requests = hasil[4] || [];
        out.user_reports = hasil[5] || [];
        out.notifications = hasil[6] || [];
        unduhJson(out, "ijol-data-saya.json");
        var gagal = Object.keys(out._errors);
        tampilPesan("File ekspor data diunduh (ijol-data-saya.json)." +
          (gagal.length ? " Catatan: bagian " + gagal.join(", ") +
            " gagal diambil — alasannya tertulis di field _errors dalam file." : ""), "info");
        return out;
      });
    }).catch(function (err) {
      tampilError(err, "Ekspor data gagal");
      throw err;
    });
  }

  function unduhJson(obj, namaFile) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = namaFile;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // --- render #auth-bar -------------------------------------------------------------
  function opsiNegaraHtml(terpilih) {
    var daftar = Array.isArray(global.NEGARA) ? global.NEGARA : [];
    if (!daftar.length) {
      return "<option value=''>Daftar negara belum dimuat</option>";
    }
    return daftar.filter(function (n) { return n.kode !== "XX"; }).map(function (n) {
      return "<option value=\"" + esc(n.kode) + "\"" +
        (n.kode === terpilih ? " selected" : "") + ">" +
        esc(n.nama) + " (" + esc(n.kode) + ")</option>";
    }).join("");
  }

  function formProfilHtml(profile) {
    var p = profile || {};
    var judul = profile ? "Edit profil" : "Lengkapi profil untuk bisa posting";
    var umurTercatat = !!p.age_confirmed_at;
    return "<form id='ijol-form-profil' class='ijol-form'>" +
      "<h3>" + esc(judul) + "</h3>" +
      "<label>Nama tampil<input name='display_name' required maxlength='80' value=\"" +
        esc(p.display_name || "") + "\" placeholder='cth: Bu Sari / Pak Slamet'></label>" +
      "<label>Negara (pilih dari daftar)<select name='country_code' required>" +
        opsiNegaraHtml(p.country_code || "ID") + "</select></label>" +
      "<label>Kota<input name='city' required maxlength='120' value=\"" +
        esc(p.city || "") + "\" placeholder='cth: Surabaya'></label>" +
      "<label>Telepon (opsional, privat — tidak tampil publik)" +
        "<input name='phone' type='tel' maxlength='32' value=\"" +
        esc(p.phone || "") + "\" placeholder='cth: 0812xxxxxxx'></label>" +
      "<label class='ijol-cek'><input type='checkbox' name='age_confirmed'" +
        (umurTercatat ? " checked disabled" : "") +
        "> Saya berusia 18 tahun atau lebih" +
        (umurTercatat ? " (sudah tercatat)" : "") + "</label>" +
      "<label class='ijol-cek'><input type='checkbox' name='accept_tos'> Saya menyetujui " +
        "<a href=\"" + esc(LEGAL_URL) + "\" target='_blank' rel='noopener'>Syarat Layanan (ToS)</a> " +
        "versi " + esc(LEGAL_VERSION) + "</label>" +
      "<label class='ijol-cek'><input type='checkbox' name='accept_privacy'> Saya menyetujui " +
        "<a href=\"" + esc(LEGAL_URL) + "\" target='_blank' rel='noopener'>Kebijakan Privasi</a> " +
        "versi " + esc(LEGAL_VERSION) + "</label>" +
      "<p class='catatan-form'>Teleponmu privat: hanya kamu dan pengelola yang bisa " +
      "melihatnya, tidak pernah tampil publik. Kontak postinganmu hanya terbaca " +
      "pengaju yang permintaannya kamu terima. Uang tidak lewat Ijol.</p>" +
      "<button type='submit' class='ijol-tombol-utama'>Simpan profil</button>" +
      "</form>";
  }

  function renderAuthBar() {
    var bar = el("auth-bar");
    if (!bar) return Promise.resolve(false);
    var user = currentUser;
    var html = "<div id='ijol-auth-pesan' class='ijol-pesan' style='display:none'></div>";
    if (!user) {
      html += "<div class='ijol-auth-baris'>" +
        "<span class='ijol-auth-status'>Melihat-lihat bebas tanpa login. " +
        "Login untuk memasang iklan &amp; mengajukan pertukaran.</span>" +
        "<button type='button' id='ijol-btn-google' class='ijol-tombol-utama'>Login dengan Google</button>" +
        "</div>" +
        "<form id='ijol-form-email' class='ijol-form ijol-form-email'>" +
        "<label>Atau login pakai email (magic link)" +
        "<input name='email' type='email' required autocomplete='email' placeholder='email@contoh.id'></label>" +
        "<button type='submit'>Kirim link login</button>" +
        "</form>" +
        "<p class='catatan-form'>Dengan login kamu menyetujui " +
        "<a href=\"" + esc(LEGAL_URL) + "\" target='_blank' rel='noopener'>Syarat Layanan &amp; Kebijakan Privasi</a> " +
        "versi " + esc(LEGAL_VERSION) + " (draf). Persetujuan resmi dicatat saat melengkapi profil.</p>";
      bar.innerHTML = html;
      pasangHandlerLogoutState();
      return Promise.resolve(true);
    }
    var terverifikasi = isVerifiedEmail(user);
    html += "<div class='ijol-auth-baris'>" +
      "<span class='ijol-auth-status'>Masuk sebagai <b translate='no'>" + esc(namaTampil(user, currentProfile)) +
      "</b> (<span translate='no'>" + esc(user.email || "") + "</span>) — " +
      (terverifikasi ? "<span>email terverifikasi</span>" : "<b>email belum terverifikasi</b>") + "</span>" +
      "<button type='button' id='ijol-btn-profil'>Profil</button>" +
      "<button type='button' id='ijol-btn-ekspor'>Ekspor data saya</button>" +
      "<button type='button' id='ijol-btn-hapus-akun' class='ijol-tombol-bahaya'>Minta hapus akun</button>" +
      "<button type='button' id='ijol-btn-keluar'>Keluar</button>" +
      "</div>" +
      "<div id='ijol-profil-panel'></div>";
    if (!terverifikasi) {
      html += "<p class='aturan'>Emailmu belum terverifikasi, jadi belum bisa memasang iklan. " +
        "Klik link verifikasi di emailmu, atau keluar lalu login lagi pakai magic link email.</p>";
    }
    bar.innerHTML = html;
    pasangHandlerLoginState();
    // Profil belum lengkap -> form langsung tampil; sudah lengkap -> tersembunyi
    // di balik tombol Profil.
    return loadProfile().then(function (profile) {
      var panel = el("ijol-profil-panel");
      // Nama tampil ikut profil begitu termuat.
      var status = bar.querySelector(".ijol-auth-status b");
      if (status) status.textContent = namaTampil(user, profile);
      if (!panel) return true;
      if (profile && profile.account_status &&
          profile.account_status !== "active") {
        panel.innerHTML = "<p class='aturan'>Akunmu berstatus <b>" +
          esc(profile.account_status) + "</b>, jadi belum bisa memasang " +
          "iklan / mengajukan pertukaran. Hubungi pengelola Ijol bila ini keliru.</p>";
      } else if (!profilLengkap(profile)) {
        // Profil belum lengkap -> form langsung tampil; sudah lengkap ->
        // tersembunyi di balik tombol Profil.
        panel.innerHTML = formProfilHtml(profile);
        pasangHandlerFormProfil();
      }
      return true;
    }).catch(function (err) {
      tampilError(err, "Gagal memuat profil");
      return true;
    });
  }

  function pasangHandlerLogoutState() {
    var g = el("ijol-btn-google");
    if (g) g.addEventListener("click", function () {
      g.disabled = true;
      signInGoogle().catch(function () { g.disabled = false; });
    });
    var f = el("ijol-form-email");
    if (f) f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var btn = f.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      signInEmailOtp(f.email.value)
        .catch(function () {})
        .then(function () { if (btn) btn.disabled = false; });
    });
  }

  function pasangHandlerFormProfil() {
    var f = el("ijol-form-profil");
    if (!f) return;
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var btn = f.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      saveProfile({
        displayName: f.display_name.value,
        countryCode: f.country_code.value,
        city: f.city.value,
        phone: f.phone.value,
        isAdult: f.age_confirmed.checked,
        acceptTos: f.accept_tos.checked,
        acceptPrivacy: f.accept_privacy.checked
      }).catch(function () {})
        .then(function () { if (btn) btn.disabled = false; });
    });
  }

  function pasangHandlerLoginState() {
    var keluar = el("ijol-btn-keluar");
    if (keluar) keluar.addEventListener("click", function () {
      signOut().catch(function () {});
    });
    var profil = el("ijol-btn-profil");
    if (profil) profil.addEventListener("click", function () {
      var panel = el("ijol-profil-panel");
      if (!panel) return;
      if (panel.innerHTML) { panel.innerHTML = ""; return; }
      loadProfile().then(function (p) {
        panel.innerHTML = formProfilHtml(p);
        pasangHandlerFormProfil();
      }).catch(function (err) { tampilError(err, "Gagal memuat profil"); });
    });
    var ekspor = el("ijol-btn-ekspor");
    if (ekspor) ekspor.addEventListener("click", function () {
      ekspor.disabled = true;
      exportMyData().catch(function () {})
        .then(function () { ekspor.disabled = false; });
    });
    var hapus = el("ijol-btn-hapus-akun");
    if (hapus) hapus.addEventListener("click", function () {
      if (typeof global.ijolFormInline !== "function") {
        tampilPesan("Form konfirmasi belum termuat. Muat ulang halaman.", "error");
        return;
      }
      global.ijolFormInline({
        judul: "Minta hapus akun?",
        isi: "Permintaan ini dicatat untuk diproses pengelola Ijol " +
          "dan BELUM otomatis — akun/datamu belum terhapus sampai diproses.",
        labelTextarea: "Alasan (opsional, boleh kosong)",
        maxlength: 2000,
        labelKonfirmasi: "Kirim permintaan",
        anchor: hapus
      }).then(function (alasan) {
        if (alasan === null) return; // batal: tidak ada permintaan terkirim
        hapus.disabled = true;
        requestAccountDeletion(alasan).catch(function () {})
          .then(function () { hapus.disabled = false; });
      });
    });
  }

  // --- init -------------------------------------------------------------------------
  var sudahInit = false;
  function init() {
    if (sudahInit) return Promise.resolve(true);
    sudahInit = true;
    var c = getClient();
    if (!c) {
      // Jujur: auth tidak tersedia, browsing publik tetap jalan.
      var bar = el("auth-bar");
      if (bar) {
        bar.innerHTML = "<p class='aturan'>Login belum tersedia: Supabase belum " +
          "terkonfigurasi/terjangkau di halaman ini. Melihat-lihat tetap bisa.</p>";
      }
      return Promise.resolve(false);
    }
    c.auth.onAuthStateChange(function (event, session) {
      currentUser = session ? session.user : null;
      if (!currentUser) { currentProfile = null; profileLoadedFor = null; }
      renderAuthBar();
      kabariListeners(event, session);
    });
    return getSession().then(function () {
      return renderAuthBar();
    }).catch(function (err) {
      renderAuthBar();
      tampilError(err, "Gagal memeriksa sesi login");
      return false;
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { init(); });
    } else {
      init();
    }
  }

  var api = {
    LEGAL_VERSION: LEGAL_VERSION,
    LEGAL_SLUGS: LEGAL_SLUGS,
    LEGAL_URL: LEGAL_URL,
    init: init,
    getClient: getClient,
    signInGoogle: signInGoogle,
    signInEmailOtp: signInEmailOtp,
    verifyEmailOtp: verifyEmailOtp,
    signOut: signOut,
    getSession: getSession,
    getUser: getUser,
    getProfile: getProfile,
    loadProfile: loadProfile,
    saveProfile: saveProfile,
    onAuthStateChange: onAuthStateChange,
    requireVerifiedEmail: requireVerifiedEmail,
    requireCompleteProfile: requireCompleteProfile,
    requestAccountDeletion: requestAccountDeletion,
    exportMyData: exportMyData,
    renderAuthBar: renderAuthBar,
    // murni, untuk tes:
    isVerifiedEmail: isVerifiedEmail,
    profilLengkap: profilLengkap,
    validateProfileForm: validateProfileForm,
    pesanError: pesanError
  };
  global.IjolAuth = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
