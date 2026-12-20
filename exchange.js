// Ijol — modul pertukaran (vanilla JS, global IjolExchange).
// Selaras skema final migration-20261216-trust.sql:
//   exchange_requests.state (uppercase): INTERESTED -> REQUEST_ACCEPTED
//     -> CONTACT_SHARED -> SCHEDULED -> COMPLETED, plus CANCELLED,
//     DISPUTED, MODERATION_HOLD (admin), POSTED (tahap listing saja).
//   Tidak ada kolom message/status/*_contact_shared/*_confirmed/
//   scheduled_at/schedule_note. Selesai = cap owner_completed_at +
//   requester_completed_at saat SCHEDULED; DB otomatis COMPLETED.
//   post_contacts: SATU baris per postingan (PK post_id), milik pemilik
//   (owner_id, contact_type, contact_text). Kontak pemilik terbaca
//   pengaju sejak REQUEST_ACCEPTED (RLS), juga CONTACT_SHARED/
//   SCHEDULED/COMPLETED/DISPUTED; tidak saat INTERESTED/CANCELLED/
//   MODERATION_HOLD. Kontak pengaju TIDAK disimpan/dibagikan lewat
//   post_contacts — pengaju menghubungi pemilik lewat kontak itu.
// Uang tidak lewat Ijol; modul ini tidak menyentuh pembayaran apa pun.
// Kontak privat tidak pernah dirender publik: hanya panel peserta, dan
// RLS post_contacts yang menjadi pagar sebenarnya.
//
// Urutan muat: supabase-js CDN -> data.js -> app.js -> auth.js -> exchange.js
(function (global) {
  "use strict";

  // --- state machine (murni, bisa dites tanpa DOM/DB) -------------------------
  // Cermin trigger guard_exchange di DB (transisi klien saja; admin
  // menangani MODERATION_HOLD dan keluar dari DISPUTED):
  //   INTERESTED        -> REQUEST_ACCEPTED (owner)
  //   INTERESTED        -> CANCELLED        (owner = tolak, requester = batal)
  //   REQUEST_ACCEPTED  -> CONTACT_SHARED   (peserta)
  //   CONTACT_SHARED    -> SCHEDULED        (peserta, schedule_at future)
  //   SCHEDULED         -> SCHEDULED        (ubah jadwal / cap selesai sendiri)
  //   SCHEDULED         -> COMPLETED        (otomatis DB, kedua cap terisi)
  //   INTERESTED/REQUEST_ACCEPTED/CONTACT_SHARED/SCHEDULED -> CANCELLED
  //   REQUEST_ACCEPTED/CONTACT_SHARED/SCHEDULED/COMPLETED  -> DISPUTED
  // Terminal bagi klien: CANCELLED, DISPUTED, MODERATION_HOLD, COMPLETED
  // (COMPLETED hanya bisa -> DISPUTED).
  var STATES = ["POSTED", "INTERESTED", "REQUEST_ACCEPTED", "CONTACT_SHARED",
    "SCHEDULED", "COMPLETED", "CANCELLED", "DISPUTED", "MODERATION_HOLD"];
  var STATE_LABEL = {
    POSTED: "Postingan tayang",
    INTERESTED: "Menunggu jawaban pemilik",
    REQUEST_ACCEPTED: "Diterima — kontak pemilik bisa dibaca pengaju",
    CONTACT_SHARED: "Kontak dibagikan — atur jadwal",
    SCHEDULED: "Terjadwal",
    COMPLETED: "Selesai (dikonfirmasi kedua pihak)",
    CANCELLED: "Dibatalkan / ditolak",
    DISPUTED: "Sengketa — menunggu pengelola",
    MODERATION_HOLD: "Ditahan moderasi — menunggu pengelola"
  };
  var CONTACT_TYPES = ["whatsapp", "phone", "email", "other"];
  var CONTACT_TYPE_LABEL = {
    whatsapp: "WhatsApp", phone: "Telepon", email: "Email", other: "Kontak lain"
  };
  var REPORT_TARGET_TYPES = ["post", "profile", "exchange", "upcycle"];
  // State di mana RLS mengizinkan pengaju membaca post_contacts pemilik.
  var KONTAK_TERBACA = ["REQUEST_ACCEPTED", "CONTACT_SHARED", "SCHEDULED",
    "COMPLETED", "DISPUTED"];

  // role: "owner" | "requester" | null (bukan peserta)
  function roleOf(row, userId) {
    if (!row || !userId) return null;
    if (row.owner_id === userId) return "owner";
    if (row.requester_id === userId) return "requester";
    return null;
  }

  // Bolehkan `role` melakukan `action` pada state ini? (klien saja)
  // action: accept, reject, cancel, share_contact, schedule, confirm, dispute
  function canTransition(state, action, role) {
    if (!role) return false;
    switch (action) {
      case "accept":
      case "reject":
        return state === "INTERESTED" && role === "owner";
      case "cancel":
        return ["INTERESTED", "REQUEST_ACCEPTED", "CONTACT_SHARED",
          "SCHEDULED"].indexOf(state) !== -1;
      case "share_contact":
        return state === "REQUEST_ACCEPTED";
      case "schedule":
        return state === "CONTACT_SHARED" || state === "SCHEDULED";
      case "confirm":
        return state === "SCHEDULED";
      case "dispute":
        return ["REQUEST_ACCEPTED", "CONTACT_SHARED", "SCHEDULED",
          "COMPLETED"].indexOf(state) !== -1;
      default:
        return false;
    }
  }

  // State berikutnya setelah aksi. Untuk confirm, flags berisi cap
  // selesai SESUDAH aksi: {owner_completed_at, requester_completed_at}
  // (atau boolean ownerCompleted/requesterCompleted). COMPLETED hanya
  // bila kedua cap terisi — di DB transisi itu dilakukan trigger.
  function nextState(state, action, flags) {
    flags = flags || {};
    switch (action) {
      case "accept": return "REQUEST_ACCEPTED";
      case "reject": return "CANCELLED"; // tidak ada state REJECTED di DB
      case "cancel": return "CANCELLED";
      case "dispute": return "DISPUTED";
      case "share_contact": return "CONTACT_SHARED";
      case "schedule": return "SCHEDULED";
      case "confirm":
        if ((flags.owner_completed_at || flags.ownerCompleted) &&
            (flags.requester_completed_at || flags.requesterCompleted)) {
          return "COMPLETED";
        }
        return state;
      default: return state;
    }
  }

  // Kontak pemilik terlihat di panel peserta persis saat RLS
  // post_contacts mengizinkan pengaju membacanya.
  function contactVisible(row) {
    if (!row) return false;
    return KONTAK_TERBACA.indexOf(row.state) !== -1;
  }

  // Validasi murni kontak pemilik (check DB: type daftar, text 1-200).
  function validateContact(contactType, contactText) {
    var errors = [];
    var type = String(contactType || "whatsapp").trim().toLowerCase();
    var text = String(contactText || "").trim();
    if (CONTACT_TYPES.indexOf(type) === -1) {
      errors.push("Jenis kontak harus salah satu: " + CONTACT_TYPES.join(", ") + ".");
    }
    if (!text) errors.push("Isi kontak yang mau dibagikan (cth: WA 08xx).");
    if (text.length > 200) errors.push("Kontak maksimal 200 karakter.");
    return { ok: errors.length === 0, errors: errors,
      value: { contact_type: type, contact_text: text } };
  }

  // Jadwal harus valid dan di masa depan (trigger DB menolak SCHEDULED
  // tanpa schedule_at future; frontend menerapkan juga untuk ubah jadwal).
  function validateSchedule(scheduleAtIso, nowMs) {
    var kapan = scheduleAtIso ? new Date(scheduleAtIso) : null;
    if (!kapan || isNaN(kapan.getTime())) {
      return { ok: false, errors: ["Pilih tanggal & jam jadwal yang valid."] };
    }
    var now = (typeof nowMs === "number") ? nowMs : Date.now();
    if (kapan.getTime() <= now) {
      return { ok: false, errors: ["Jadwal harus di masa depan."] };
    }
    return { ok: true, errors: [], value: { schedule_at: kapan.toISOString() } };
  }

  // --- util ---------------------------------------------------------------------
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

  function getClient() {
    if (global.IjolAuth && global.IjolAuth.getClient) {
      var c = global.IjolAuth.getClient();
      if (c) return c;
    }
    if (typeof global.supabaseReady === "function") {
      try { global.supabaseReady(); } catch (e) { /* fallback di bawah */ }
    }
    if (global.supabaseClient) return global.supabaseClient;
    if (global.SUPABASE_URL && global.SUPABASE_ANON_KEY &&
        global.supabase && global.supabase.createClient) {
      try {
        global.supabaseClient = global.supabase.createClient(
          global.SUPABASE_URL, global.SUPABASE_ANON_KEY);
        return global.supabaseClient;
      } catch (e) { return null; }
    }
    return null;
  }
  function clientAtauError() {
    var c = getClient();
    if (!c) throw new Error("Supabase belum terkonfigurasi/terjangkau di halaman ini.");
    return c;
  }

  function tampilPesan(teks, jenis) {
    var box = el("ijol-exchange-pesan");
    if (box) {
      box.className = "ijol-pesan " + (jenis === "error" ? "ijol-pesan-error" : "ijol-pesan-info");
      box.textContent = teks;
      box.style.display = teks ? "block" : "none";
    }
    return teks;
  }
  function tampilError(err, konteks) {
    var msg = (err && err.message) ? err.message : String(err || "error tidak dikenal");
    return tampilPesan((konteks ? konteks + ": " : "") + msg, "error");
  }

  // Wajib login terverifikasi (+ profil lengkap bila IjolAuth tersedia).
  // Gerbang DB yang sama: profil active + age_confirmed_at + consent_at.
  function wajibLogin() {
    if (global.IjolAuth && global.IjolAuth.requireCompleteProfile) {
      return global.IjolAuth.requireCompleteProfile().then(function (cek) {
        if (!cek.ok) throw new Error(cek.alasan);
        return cek.user;
      });
    }
    var c = clientAtauError();
    return c.auth.getSession().then(function (res) {
      var user = res.data && res.data.session ? res.data.session.user : null;
      if (!user) throw new Error("Login dulu untuk mengajukan pertukaran.");
      if (!(user.email_confirmed_at || user.confirmed_at)) {
        throw new Error("Emailmu belum terverifikasi.");
      }
      return user;
    });
  }

  // Form inline bersama dari app.js (pengganti dialog bawaan browser).
  // Resolve null bila batal / form belum termuat — batal tidak mengubah apa pun.
  function formInline(opts) {
    if (typeof global.ijolFormInline !== "function") {
      tampilPesan("Form konfirmasi belum termuat. Muat ulang halaman.", "error");
      return Promise.resolve(null);
    }
    if (!opts.anchor && !opts.wadah) {
      opts.wadah = el("exchange-panel") || el("auth-bar") || document.body;
    }
    return global.ijolFormInline(opts);
  }

  // --- ajukan minat ---------------------------------------------------------------
  // postId: id posts (text). ownerId diterima untuk kompatibilitas tombol
  // kartu, tapi pemilik SELALU diambil dari posts.owner_id (trigger DB
  // juga memaksa begitu). DB tidak punya kolom pesan pengaju.
  // Postingan SIMULASI / belum approved / tanpa owner ditolak jujur;
  // RLS + trigger tetap pagar akhir.
  function requestExchange(postId, ownerId) {
    return wajibLogin().then(function (user) {
      var c = clientAtauError();
      return c.from("posts")
        .select("id,owner_id,is_simulation,moderation_status,status,kind,jenis,untuk,negara,catatan,daging_ikan")
        .eq("id", String(postId)).maybeSingle()
        .then(function (res) {
          if (res.error) throw res.error;
          var post = res.data;
          if (!post) {
            throw new Error("Postingan tidak ditemukan di database bersama " +
              "(atau belum disetujui moderasi sehingga belum tampil).");
          }
          if (post.is_simulation) {
            throw new Error("Ini postingan SIMULASI/contoh — minat nyata " +
              "tidak bisa diajukan ke postingan simulasi.");
          }
          if (!post.owner_id) {
            throw new Error("Postingan ini tidak punya pemilik terdaftar, " +
              "jadi minat tidak bisa diajukan.");
          }
          if (post.owner_id === user.id) {
            throw new Error("Ini postinganmu sendiri — tidak perlu mengajukan minat ke diri sendiri.");
          }
          if (["ditawarkan", "dicocokkan"].indexOf(post.status) === -1) {
            throw new Error("Postingan ini sudah tidak tersedia (status: " +
              post.status + "), jadi minat tidak bisa diajukan.");
          }
          if (post.kind === "need" && typeof aturanTujuan === "function") {
            var cekAturan = aturanTujuan(post.negara, post.jenis, post.untuk,
              false, post.catatan || "");
            if (!cekAturan.boleh) {
              throw new Error("Kebutuhan ini terblokir panduan aturan Ijol: " +
                cekAturan.alasan);
            }
          }
          if (post.moderation_status !== "approved") {
            throw new Error("Postingan ini belum disetujui moderasi " +
              "(status moderasi: " + post.moderation_status + "), " +
              "jadi minat belum bisa diajukan.");
          }
          return c.from("exchange_requests").insert({
            post_id: String(postId),
            requester_id: user.id,
            owner_id: post.owner_id,
            state: "INTERESTED"
          }).select("*").single();
        })
        .then(function (res) {
          if (res.error) throw res.error;
          tampilPesan("Minat terkirim. Pemilik postingan yang memutuskan menerima atau menolak; " +
            "kontak pemilik baru bisa kamu baca setelah permintaanmu diterima.", "info");
          refreshPanel();
          return res.data;
        });
    }).catch(function (err) {
      var msg = (err && err.message) || String(err);
      if (/duplicate key|unique/i.test(msg)) {
        err = new Error(msg + " — Kamu mungkin sudah punya permintaan aktif " +
          "untuk postingan ini (satu permintaan aktif per pengaju; sesudah " +
          "dibatalkan boleh mengajukan lagi), atau postingan ini sudah " +
          "diterima pengaju lain.");
      }
      tampilError(err, "Ajukan minat gagal");
      throw err;
    });
  }

  // Versi siap-pakai untuk tombol di kartu postingan (app.js memanggil ini).
  // Skema exchange_requests tidak punya kolom pesan/kontak pengaju,
  // jadi form ini konfirmasi saja — tidak ada pesan yang disimpan.
  function requestExchangePrompt(postId, ownerId) {
    return formInline({
      judul: "Ajukan minat ke postingan ini?",
      isi: "Kontak pemilik baru bisa kamu baca setelah dia menerima permintaanmu. " +
        "Uang tidak lewat Ijol. Ijol tidak menyimpan pesan/kontak pengaju — " +
        "kamu menghubungi pemilik lewat kontaknya setelah diterima.",
      labelKonfirmasi: "Ajukan minat"
    }).then(function (nilai) {
      if (nilai === null) return null; // batal oleh user
      return requestExchange(postId, ownerId);
    });
  }

  // --- daftar pertukaran saya -------------------------------------------------------
  function listMyExchanges() {
    return wajibLogin().then(function (user) {
      var c = clientAtauError();
      return c.from("exchange_requests").select("*")
        .or("requester_id.eq." + user.id + ",owner_id.eq." + user.id)
        .order("created_at", { ascending: false })
        .then(function (res) {
          if (res.error) throw res.error;
          var rows = res.data || [];
          return lampirkanPost(c, rows).then(function () { return rows; });
        });
    });
  }

  // Ringkasan postingan untuk label kartu (tanpa kontak — kontak tidak
  // pernah diambil dari posts; kolom posts.kontak sudah di-drop DB).
  function lampirkanPost(c, rows) {
    var ids = [];
    rows.forEach(function (r) { if (ids.indexOf(r.post_id) === -1) ids.push(r.post_id); });
    if (!ids.length) return Promise.resolve(rows);
    return c.from("posts")
      .select("id,kind,jenis,jumlah,satuan,negara,kota,status,owner_id,is_simulation,moderation_status")
      .in("id", ids)
      .then(function (res) {
        var peta = {};
        (res.data || []).forEach(function (p) { peta[p.id] = p; });
        rows.forEach(function (r) { r._post = peta[r.post_id] || null; });
        return rows;
      }).catch(function () { return rows; });
  }

  function ambilExchange(c, exchangeId) {
    return c.from("exchange_requests").select("*").eq("id", exchangeId).maybeSingle()
      .then(function (res) {
        if (res.error) throw res.error;
        if (!res.data) throw new Error("Pertukaran tidak ditemukan (atau bukan milikmu).");
        return res.data;
      });
  }

  // Update dengan pagar optimistis: hanya bila state + state_version
  // masih sama seperti yang dibaca — dua aksi bersamaan tidak saling
  // menimpa diam-diam. Trigger DB tetap memvalidasi transisi + aktor.
  function updateExchange(c, row, patch) {
    var q = c.from("exchange_requests").update(patch)
      .eq("id", row.id).eq("state", row.state);
    if (typeof row.state_version === "number") {
      q = q.eq("state_version", row.state_version);
    }
    return q.select("*").then(function (res) {
      if (res.error) throw res.error;
      if (!res.data || !res.data.length) {
        throw new Error("Status pertukaran sudah berubah (mungkin pihak lain baru saja bertindak). Muat ulang panel.");
      }
      return res.data[0];
    });
  }

  // Kerangka aksi: login -> baca baris -> cek state machine -> patch.
  function aksi(exchangeId, action, buatPatch, pesanSukses) {
    return wajibLogin().then(function (user) {
      var c = clientAtauError();
      return ambilExchange(c, exchangeId).then(function (row) {
        var role = roleOf(row, user.id);
        if (!role) throw new Error("Kamu bukan peserta pertukaran ini.");
        if (!canTransition(row.state, action, role)) {
          throw new Error("Aksi ini tidak bisa dilakukan pada status \"" +
            (STATE_LABEL[row.state] || row.state) + "\" oleh " +
            (role === "owner" ? "pemilik" : "pengaju") + ".");
        }
        return Promise.resolve(buatPatch(c, row, role, user)).then(function (patch) {
          return updateExchange(c, row, patch);
        });
      });
    }).then(function (row) {
      if (pesanSukses) tampilPesan(pesanSukses, "info");
      refreshPanel();
      return row;
    }).catch(function (err) {
      tampilError(err, "Aksi pertukaran gagal");
      refreshPanel();
      throw err;
    });
  }

  function acceptExchange(id) {
    return aksi(id, "accept", function () { return { state: "REQUEST_ACCEPTED" }; },
      "Pertukaran diterima. Pengaju sekarang bisa membaca kontak postinganmu; " +
      "berikutnya lanjutkan ke berbagi kontak lalu atur jadwal.");
  }
  // Tidak ada state REJECTED: penolakan pemilik = CANCELLED dari INTERESTED.
  function rejectExchange(id) {
    return aksi(id, "reject", function () { return { state: "CANCELLED" }; },
      "Pengajuan ditolak. Kontak tidak dibagikan.");
  }
  function cancelExchange(id) {
    return aksi(id, "cancel", function () { return { state: "CANCELLED" }; },
      "Pertukaran dibatalkan. Catatan: kontak yang sudah terlanjur dibaca " +
      "pihak lain tidak bisa ditarik kembali secara teknis.");
  }

  function ambilKontak(c, row) {
    return c.from("post_contacts")
      .select("post_id,owner_id,contact_type,contact_text,created_at,updated_at")
      .eq("post_id", row.post_id).maybeSingle()
      .then(function (res) {
        if (res.error) throw res.error;
        return res.data || null;
      });
  }

  function simpanKontakPemilik(c, row, user, contactType, contactText) {
    var hasil = validateContact(contactType, contactText);
    if (!hasil.ok) throw new Error(hasil.errors.join(" "));
    return c.from("post_contacts").upsert({
      post_id: row.post_id,
      owner_id: user.id,
      contact_type: hasil.value.contact_type,
      contact_text: hasil.value.contact_text
    }, { onConflict: "post_id" }).then(function (res) {
      if (res.error) throw res.error;
      return hasil.value;
    });
  }

  // Lanjut REQUEST_ACCEPTED -> CONTACT_SHARED.
  // Pemilik: contactText boleh diisi untuk menyimpan/memperbarui kontak
  // postingan; boleh kosong bila kontak sudah tersimpan saat posting.
  // Pengaju: tanpa kontak (kontak pengaju tidak disimpan Ijol) — aksi
  // ini tanda dia sudah menerima kontak pemilik dan siap atur jadwal.
  function shareContact(exchangeId, contactType, contactText) {
    var teks = String(contactText || "").trim();
    return aksi(exchangeId, "share_contact", function (c, row, role, user) {
      if (role === "requester") {
        if (teks) {
          throw new Error("Kontak pengaju tidak disimpan/dibagikan lewat Ijol. " +
            "Hubungi pemilik lewat kontak yang tampil di panel ini.");
        }
        return { state: "CONTACT_SHARED" };
      }
      if (teks) {
        return simpanKontakPemilik(c, row, user, contactType, teks)
          .then(function () { return { state: "CONTACT_SHARED" }; });
      }
      return ambilKontak(c, row).then(function (kontak) {
        if (!kontak) {
          throw new Error("Kontak postinganmu belum tersimpan. Isi kontak " +
            "di formulir ini dulu sebelum lanjut berbagi kontak.");
        }
        return { state: "CONTACT_SHARED" };
      });
    }, "Lanjut ke tahap kontak dibagikan. Berikutnya atur jadwal temu/jemput.");
  }

  // Pemilik memperbarui kontak postingan di luar transisi state
  // (mis. sebelum menerima, atau sesudah CONTACT_SHARED/SCHEDULED).
  function updateOwnerContact(exchangeId, contactType, contactText) {
    return wajibLogin().then(function (user) {
      var c = clientAtauError();
      return ambilExchange(c, exchangeId).then(function (row) {
        if (roleOf(row, user.id) !== "owner") {
          throw new Error("Hanya pemilik postingan yang bisa mengisi kontak postingan.");
        }
        return simpanKontakPemilik(c, row, user, contactType, contactText);
      });
    }).then(function (kontak) {
      tampilPesan("Kontak postingan tersimpan. Pengaju yang permintaannya " +
        "sudah diterima bisa membacanya di panel pertukaran.", "info");
      refreshPanel();
      return kontak;
    }).catch(function (err) {
      tampilError(err, "Simpan kontak gagal");
      throw err;
    });
  }

  // CONTACT_SHARED -> SCHEDULED, atau ubah jadwal saat SCHEDULED.
  // DB hanya menyimpan schedule_at (tidak ada catatan titik temu).
  function setSchedule(exchangeId, scheduleAtIso) {
    var hasil = validateSchedule(scheduleAtIso);
    if (!hasil.ok) {
      var e = new Error(hasil.errors.join(" "));
      tampilError(e);
      return Promise.reject(e);
    }
    return aksi(exchangeId, "schedule", function (c, row) {
      return {
        state: nextState(row.state, "schedule"),
        schedule_at: hasil.value.schedule_at
      };
    }, "Jadwal tersimpan. Sepakati titik temu yang aman lewat kontak pemilik; uang tidak lewat Ijol.");
  }

  // Cap selesai sendiri saat SCHEDULED. Patch TIDAK mengubah state:
  // trigger DB memaksa cap = now() dan otomatis COMPLETED saat kedua
  // cap terisi.
  function confirmComplete(exchangeId) {
    return aksi(exchangeId, "confirm", function (c, row, role) {
      var kolom = role + "_completed_at";
      if (row[kolom]) {
        throw new Error("Kamu sudah menandai pertukaran ini selesai; " +
          "menunggu konfirmasi pihak lain.");
      }
      var patch = {};
      patch[kolom] = new Date().toISOString();
      return patch;
    }, "Konfirmasi selesai tercatat. Status menjadi Selesai setelah pihak lain juga mengonfirmasi.");
  }

  // Sengketa: catat laporan + state DISPUTED. Keluar dari DISPUTED
  // hanya admin. Pengelola yang menindaklanjuti; tidak ada janji
  // hasil/uang dari Ijol.
  function disputeExchange(exchangeId, alasan) {
    return aksi(exchangeId, "dispute", function (c, row, role, user) {
      return c.from("user_reports").insert({
        reporter_id: user.id,
        target_type: "exchange",
        target_id: String(row.id),
        reason: "dispute",
        details: potong(String(alasan || "").trim(), 2000) || null
      }).then(function (res) {
        if (res.error) throw res.error;
        return { state: "DISPUTED" };
      });
    }, "Sengketa tercatat dan status dibekukan untuk ditinjau pengelola. Ijol tidak memegang uang/barang, jadi penyelesaian akhir tetap antara kalian berdua.");
  }

  // --- laporan ----------------------------------------------------------------------
  // user_reports final: target_type post/profile/exchange/upcycle,
  // reason 1-80, details <=2000, status awal 'open' dari DB.
  function buatLaporan(targetType, targetId, reason, details) {
    if (REPORT_TARGET_TYPES.indexOf(targetType) === -1) {
      var e = new Error("Jenis laporan tidak dikenal: " + targetType);
      tampilError(e);
      return Promise.reject(e);
    }
    return wajibLogin().then(function (user) {
      var c = clientAtauError();
      return c.from("user_reports").insert({
        reporter_id: user.id,
        target_type: targetType,
        target_id: String(targetId),
        reason: potong(String(reason || "report").trim(), 80) || "report",
        details: potong(String(details || "").trim(), 2000) || null
      }).then(function (res) {
        if (res.error) throw res.error;
        tampilPesan("Laporan terkirim untuk ditinjau pengelola. Terima kasih.", "info");
        return { ok: true };
      });
    }).catch(function (err) {
      tampilError(err, "Kirim laporan gagal");
      throw err;
    });
  }
  function reportPost(postId, details) {
    return buatLaporan("post", postId, "post_report", details);
  }
  function reportUser(userId, details) {
    return buatLaporan("profile", userId, "user_report", details);
  }
  function reportUpcycle(upcycleId, details) {
    return buatLaporan("upcycle", upcycleId, "upcycle_report", details);
  }
  function reportPostPrompt(postId, anchor) {
    return formInline({
      judul: "Laporkan postingan ini",
      labelTextarea: "Apa masalahnya?",
      maxlength: 2000,
      labelKonfirmasi: "Kirim laporan",
      anchor: anchor || null
    }).then(function (details) {
      if (details === null) return null; // batal: laporan tidak terkirim
      return reportPost(postId, details);
    });
  }

  // --- kontak peserta ------------------------------------------------------------------
  // Satu baris post_contacts per postingan (kontak pemilik), atau null.
  // Hanya dipanggil bila contactVisible(row). RLS menentukan boleh
  // tidaknya dibaca; hasil kosong ditampilkan jujur.
  function fetchPostContact(row) {
    var c = clientAtauError();
    return ambilKontak(c, row);
  }

  // --- render #exchange-panel --------------------------------------------------------------
  function labelPostHtml(row) {
    var p = row._post;
    if (!p) return "<span>Postingan</span> " + esc(row.post_id);
    var jenis = typeof global.jenisNama === "function" ? global.jenisNama(p.jenis) : p.jenis;
    var negara = typeof global.namaNegara === "function" ? global.namaNegara(p.negara) : p.negara;
    return (p.kind === "need" ? "Kebutuhan: " : "Penawaran: ") + "<span>" + esc(jenis) +
      "</span> — " + esc(p.jumlah) + " <span>" + esc(p.satuan || "kg") +
      "</span> • <span translate='no'>" + esc(p.kota) + "</span>, <span>" + esc(negara) +
      "</span>" + (p.is_simulation ? " • <span>SIMULASI</span>" : "");
  }

  function formatJadwal(row) {
    if (!row.schedule_at) return "";
    var d = new Date(row.schedule_at);
    return isNaN(d.getTime()) ? String(row.schedule_at)
      : d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  }

  function tombol(action, id, label, kelas) {
    return "<button type='button' class='" + esc(kelas || "") +
      "' data-ijol-action=\"" + esc(action) + "\" data-ijol-id=\"" + esc(id) +
      "\">" + esc(label) + "</button>";
  }

  function opsiKontakHtml() {
    return CONTACT_TYPES.map(function (t) {
      return "<option value=\"" + esc(t) + "\">" +
        esc(CONTACT_TYPE_LABEL[t]) + "</option>";
    }).join("");
  }

  function formKontakHtml(row, kelas, labelTombol, wajibIsi) {
    return "<form class='ijol-form " + kelas + "' data-ijol-id=\"" + esc(row.id) + "\">" +
      "<label>Jenis kontak<select name='contact_type'>" + opsiKontakHtml() +
      "</select></label>" +
      "<label>Kontak postinganmu (hanya terbaca pengaju yang kamu terima)" +
      "<input name='contact_text' maxlength='200'" + (wajibIsi ? " required" : "") +
      " placeholder='cth: 0812xxxxxxx'></label>" +
      "<button type='submit'>" + esc(labelTombol) + "</button></form>";
  }

  function kartuExchangeHtml(row, userId) {
    var role = roleOf(row, userId);
    var peran = role === "owner" ? "Kamu pemilik postingan" : "Kamu pengaju";
    var html = "<div class='kartu ijol-exchange-kartu'>" +
      "<h3>" + labelPostHtml(row) + "</h3>" +
      "<p><span>" + esc(peran) + "</span> • Status: <b>" +
      esc(STATE_LABEL[row.state] || row.state) + "</b></p>";
    if (row.state === "MODERATION_HOLD" && row.prev_state) {
      html += "<p class='catatan-form'>Status sebelum ditahan: <span>" +
        esc(STATE_LABEL[row.prev_state] || row.prev_state) + "</span>.</p>";
    }
    var jadwal = formatJadwal(row);
    if (jadwal) html += "<p>Jadwal: <time datetime='" + esc(row.schedule_at) + "'>" + esc(jadwal) + "</time></p>";
    html += "<p class='catatan-form'>Konfirmasi selesai: pengaju <span>" +
      (row.requester_completed_at ? "sudah" : "belum") + "</span>, pemilik <span>" +
      (row.owner_completed_at ? "sudah" : "belum") + "</span>.</p>";
    if (row.state === "INTERESTED" && role === "owner") {
      html += "<p class='catatan-form'>Kontak postinganmu belum dibagikan. " +
        "Pengaju baru bisa membacanya setelah kamu menerima permintaan ini.</p>";
    }
    if (row.state === "DISPUTED" || row.state === "MODERATION_HOLD") {
      html += "<p class='aturan'>Pertukaran ini menunggu pengelola. " +
        "Tidak ada aksi peserta yang bisa mengubah statusnya dari sini.</p>";
    }
    if (contactVisible(row)) {
      html += "<div class='ijol-kontak' data-ijol-kontak=\"" + esc(row.id) +
        "\"><p class='catatan-form'>Memuat kontak pemilik…</p></div>";
    }
    // Formulir kontak pemilik / lanjut berbagi kontak.
    if (role === "owner" && row.state === "REQUEST_ACCEPTED") {
      html += "<p class='catatan-form'>Isi/perbarui kontak di bawah, atau " +
        "kosongkan bila kontak saat posting sudah benar, lalu lanjut.</p>" +
        formKontakHtml(row, "ijol-form-kontak",
          "Bagikan kontak & lanjut ke jadwal", false);
    } else if (role === "owner" &&
        ["INTERESTED", "CONTACT_SHARED", "SCHEDULED"].indexOf(row.state) !== -1) {
      html += formKontakHtml(row, "ijol-form-kontak-owner",
        "Simpan/perbarui kontak postingan", true);
    }
    if (canTransition(row.state, "schedule", role)) {
      html += "<form class='ijol-form ijol-form-jadwal' data-ijol-id=\"" + esc(row.id) + "\">" +
        "<label>Jadwal temu/jemput<input name='schedule_at' type='datetime-local' required></label>" +
        "<p class='catatan-form'>Sepakati titik temu yang aman lewat kontak " +
        "pemilik — jangan alamat rumah persis.</p>" +
        "<button type='submit'>" +
        (row.state === "SCHEDULED" ? "Ubah jadwal" : "Simpan jadwal") +
        "</button></form>";
    }
    html += "<div class='ijol-aksi'>";
    if (canTransition(row.state, "accept", role)) {
      html += tombol("accept", row.id, "Terima", "ijol-tombol-utama");
      html += tombol("reject", row.id, "Tolak", "ijol-tombol-bahaya");
    }
    if (role === "requester" && canTransition(row.state, "share_contact", role)) {
      html += tombol("share_contact", row.id,
        "Kontak pemilik sudah kuterima — lanjut", "ijol-tombol-utama");
    }
    if (canTransition(row.state, "confirm", role) &&
        !row[role + "_completed_at"]) {
      html += tombol("confirm", row.id, "Konfirmasi selesai", "ijol-tombol-utama");
    }
    if (canTransition(row.state, "cancel", role)) {
      html += tombol("cancel", row.id, "Batalkan", "");
    }
    if (canTransition(row.state, "dispute", role)) {
      html += tombol("dispute", row.id, "Ajukan sengketa", "ijol-tombol-bahaya");
    }
    var lawanId = role === "owner" ? row.requester_id : row.owner_id;
    html += tombol("report_user", lawanId, "Laporkan pihak ini", "");
    html += tombol("report_post", row.post_id, "Laporkan postingan", "");
    html += "</div></div>";
    return html;
  }

  var panelUserId = null;
  function renderExchangePanel() {
    var panel = el("exchange-panel");
    if (!panel) return Promise.resolve(false);
    return wajibLogin().then(function (user) {
      panelUserId = user.id;
      return listMyExchanges().then(function (rows) {
        var html = "<div id='ijol-exchange-pesan' class='ijol-pesan' style='display:none'></div>" +
          "<h2>Pertukaran saya</h2>";
        if (!rows.length) {
          html += "<p class='pertama'>Belum ada pertukaran. Ajukan minat dari kartu " +
            "penawaran/kebutuhan nyata yang sudah disetujui moderasi (bukan SIMULASI) untuk memulai.</p>";
        } else {
          html += rows.map(function (r) { return kartuExchangeHtml(r, user.id); }).join("");
        }
        panel.innerHTML = html;
        pasangHandlerPanel(panel, rows);
        muatKontakPanel(panel, rows);
        return true;
      });
    }).catch(function (err) {
      panel.innerHTML = "<div id='ijol-exchange-pesan' class='ijol-pesan' style='display:none'></div>" +
        "<h2>Pertukaran saya</h2><p class='aturan'>" + esc(err.message || String(err)) + "</p>";
      return false;
    });
  }

  function muatKontakPanel(panel, rows) {
    rows.filter(contactVisible).forEach(function (row) {
      var wadah = panel.querySelector("[data-ijol-kontak=\"" + row.id + "\"]");
      if (!wadah) return;
      fetchPostContact(row).then(function (kontak) {
        if (!kontak) {
          wadah.innerHTML = "<p class='aturan'>Kontak pemilik belum tersimpan " +
            "di database, jadi belum ada yang bisa dibagikan. Pemilik perlu " +
            "mengisi kontak postingannya; coba muat ulang panel sesudah itu.</p>";
          return;
        }
        wadah.innerHTML = "<p><b>Kontak pemilik</b> (hanya peserta pertukaran " +
          "yang permintaannya diterima yang bisa membaca):</p><p><span>" +
          esc(CONTACT_TYPE_LABEL[kontak.contact_type] || kontak.contact_type) +
          "</span>: <span translate='no'>" + esc(kontak.contact_text) + "</span></p>" +
          "<p class='catatan-form'>Kontak pengaju tidak disimpan Ijol — " +
          "pengaju menghubungi pemilik lewat kontak ini.</p>";
      }).catch(function (err) {
        wadah.innerHTML = "<p class='aturan'><span>Gagal memuat kontak:</span> " +
          esc(err.message || String(err)) + "</p>";
      });
    });
  }

  function pasangHandlerPanel(panel, rows) {
    panel.querySelectorAll("[data-ijol-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var action = btn.getAttribute("data-ijol-action");
        var id = btn.getAttribute("data-ijol-id");
        btn.disabled = true;
        var janji;
        if (action === "accept") janji = acceptExchange(id);
        else if (action === "reject") janji = rejectExchange(id);
        else if (action === "share_contact") janji = shareContact(id);
        else if (action === "cancel") {
          janji = formInline({
            judul: "Batalkan pertukaran ini?",
            labelKonfirmasi: "Ya, batalkan",
            anchor: btn
          }).then(function (nilai) {
            return nilai === null ? null : cancelExchange(id);
          });
        } else if (action === "confirm") janji = confirmComplete(id);
        else if (action === "dispute") {
          janji = formInline({
            judul: "Ajukan sengketa",
            labelTextarea: "Ceritakan masalahnya",
            maxlength: 2000,
            labelKonfirmasi: "Kirim sengketa",
            anchor: btn
          }).then(function (alasan) {
            return alasan === null ? null : disputeExchange(id, alasan);
          });
        } else if (action === "report_user") {
          janji = formInline({
            judul: "Laporkan pengguna ini",
            labelTextarea: "Apa masalahnya?",
            maxlength: 2000,
            labelKonfirmasi: "Kirim laporan",
            anchor: btn
          }).then(function (detailsU) {
            return detailsU === null ? null : reportUser(id, detailsU);
          });
        } else if (action === "report_post") {
          janji = reportPostPrompt(id, btn);
        } else janji = Promise.resolve(null);
        janji.catch(function () {}).then(function () { btn.disabled = false; });
      });
    });
    panel.querySelectorAll(".ijol-form-kontak").forEach(function (f) {
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        shareContact(f.getAttribute("data-ijol-id"),
          f.contact_type.value, f.contact_text.value).catch(function () {});
      });
    });
    panel.querySelectorAll(".ijol-form-kontak-owner").forEach(function (f) {
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        updateOwnerContact(f.getAttribute("data-ijol-id"),
          f.contact_type.value, f.contact_text.value).catch(function () {});
      });
    });
    panel.querySelectorAll(".ijol-form-jadwal").forEach(function (f) {
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        // datetime-local = waktu lokal perangkat; Date mengonversi ke ISO/UTC.
        setSchedule(f.getAttribute("data-ijol-id"),
          f.schedule_at.value).catch(function () {});
      });
    });
  }

  var refreshTimer = null;
  function refreshPanel() {
    if (!el("exchange-panel")) return;
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () { renderExchangePanel(); }, 50);
  }

  // --- init ----------------------------------------------------------------------------
  var sudahInit = false;
  function init() {
    if (sudahInit) return;
    sudahInit = true;
    if (global.IjolAuth && global.IjolAuth.onAuthStateChange) {
      global.IjolAuth.onAuthStateChange(function () { refreshPanel(); });
    }
    renderExchangePanel();
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  var api = {
    init: init,
    requestExchange: requestExchange,
    requestExchangePrompt: requestExchangePrompt,
    listMyExchanges: listMyExchanges,
    acceptExchange: acceptExchange,
    rejectExchange: rejectExchange,
    cancelExchange: cancelExchange,
    shareContact: shareContact,
    updateOwnerContact: updateOwnerContact,
    setSchedule: setSchedule,
    confirmComplete: confirmComplete,
    disputeExchange: disputeExchange,
    reportPost: reportPost,
    reportUser: reportUser,
    reportUpcycle: reportUpcycle,
    reportPostPrompt: reportPostPrompt,
    fetchPostContact: fetchPostContact,
    renderExchangePanel: renderExchangePanel,
    refreshPanel: refreshPanel,
    // murni, untuk tes:
    STATES: STATES,
    STATE_LABEL: STATE_LABEL,
    CONTACT_TYPES: CONTACT_TYPES,
    REPORT_TARGET_TYPES: REPORT_TARGET_TYPES,
    roleOf: roleOf,
    canTransition: canTransition,
    nextState: nextState,
    contactVisible: contactVisible,
    validateContact: validateContact,
    validateSchedule: validateSchedule,
    // alias nama lama (nilai sudah uppercase final):
    STATUSES: STATES,
    STATUS_LABEL: STATE_LABEL,
    nextStatus: nextState
  };
  global.IjolExchange = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
