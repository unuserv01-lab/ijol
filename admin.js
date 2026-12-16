// Ijol — Panel Admin / Moderasi (statis, vanilla JS + Supabase).
//
// Prinsip keamanan:
// - Halaman ini BUKAN penegak akses. Penegaknya RLS di Supabase:
//   hanya user dengan baris role='admin' di tabel user_roles yang boleh
//   membaca user_reports / audit_log dan mengubah moderation_status /
//   account_status. Cek role di sini hanya untuk menampilkan penolakan
//   yang jujur dan tidak menampilkan panel kosong yang membingungkan.
// - Semua teks dari database dirender lewat esc() (teks, bukan HTML).
// - Tidak ada service_role key di sini, tidak akan pernah. Anon key publik.
// - Setiap tindakan moderasi wajib beralasan dan dicatat ke
//   moderation_actions. Bila pencatatan gagal, kegagalan dilaporkan
//   apa adanya (tidak diklaim tercatat).
//
// Skema final: db/migration-20261216-trust.sql (sumber kebenaran).
//   user_roles(user_id uuid, role text, created_at)  -- role hanya 'admin';
//     client hanya bisa SELECT role sendiri; ubah role hanya service-role/
//     SQL Editor (tidak ada policy tulis untuk client).
//   user_reports(id, reporter_id, target_type, target_id, reason, details,
//     status in ('open','reviewing','resolved','dismissed'),
//     created_at, updated_at)
//   posts(id text, kind, jenis, jumlah, satuan, negara, kota, radius_km,
//     jadwal, untuk, catatan, daging_ikan, status, created_at,
//     owner_id uuid, is_simulation bool,
//     moderation_status in ('pending','approved','rejected','hidden')
//       default 'pending', updated_at)
//     Kolom kontak SUDAH DI-DROP migrasi; kontak privat ada di
//     post_contacts dan sengaja TIDAK ditampilkan panel ini.
//   profiles(id uuid, display_name, country_code, city, phone,
//     account_status in ('active','suspended','deleted') default 'active',
//     age_confirmed_at, tos_version, privacy_version, consent_at,
//     created_at, updated_at)  -- tidak ada kolom email; phone privat,
//     sengaja tidak ditampilkan panel ini.
//   moderation_actions(id, actor_id, target_type in
//     ('post','profile','exchange','upcycle','report'), target_id,
//     action in ('approve','reject','hide','unhide','hold','release',
//       'suspend_user','unsuspend_user','resolve_report','dismiss_report',
//       'note'), reason, created_at)
//   audit_log(id, actor_id, entity, entity_id, action, metadata jsonb,
//     created_at)  -- hanya SELECT admin; ditulis trigger (exchange +
//     perubahan moderation_status post), bukan client.

(function () {
  "use strict";

  // URL + anon key publik (by design; keamanan di RLS). Sama dengan yang
  // sudah dipakai app.js utama. JANGAN pernah ganti dengan service_role.
  var SUPABASE_URL = (typeof window !== "undefined" && window.SUPABASE_URL) ||
    "https://xxzgsclmmbkgmxgefyjf.supabase.co";
  var SUPABASE_ANON_KEY =
    (typeof window !== "undefined" && window.SUPABASE_ANON_KEY) ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh4emdzY2xtbWJrZ214Z2VmeWpmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3Nzc1NjIsImV4cCI6MjExMjM1MzU2Mn0.Ya-rH6t6d-3Qs0uyRpc5mW3GOYxpaJ9WaNCWtKUxTyk";

  function el(id) { return document.getElementById(id); }

  // Escaping teks: satu-satunya jalan teks database masuk ke DOM.
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function konfigurasiSiap() {
    return !!SUPABASE_URL &&
      SUPABASE_URL.indexOf("ISI_") !== 0 &&
      !!SUPABASE_ANON_KEY &&
      SUPABASE_ANON_KEY.indexOf("ISI_") !== 0 &&
      typeof supabase !== "undefined" && !!supabase.createClient;
  }

  var client = null;
  var penggunaSaatIni = null;

  function pesan(id, teks) { el(id).textContent = teks || ""; }

  function tampilkan(id, ya) { el(id).hidden = !ya; }

  // --- Sesi & role -------------------------------------------------------

  function perbaruiTampilanSesi() {
    if (!penggunaSaatIni) {
      el("status-sesi").textContent = "Belum masuk. Masuk dulu dengan akun admin.";
      tampilkan("bagian-login", true);
      tampilkan("bagian-ditolak", false);
      tampilkan("bagian-admin", false);
      return;
    }
    el("status-sesi").textContent =
      "Masuk sebagai " + (penggunaSaatIni.email || penggunaSaatIni.id) +
      ". Memeriksa role admin di tabel user_roles…";
    tampilkan("bagian-login", false);
  }

  // Cek role. RLS tetap penegak sebenarnya: query ini bisa saja
  // mengembalikan kosong karena RLS, dan itu diperlakukan sebagai
  // "bukan admin" — jujur, bukan error yang disembunyikan.
  function cekRoleAdmin() {
    return client
      .from("user_roles")
      .select("role")
      .eq("user_id", penggunaSaatIni.id)
      .eq("role", "admin")
      .maybeSingle()
      .then(function (res) {
        if (res.error) {
          throw new Error("Gagal memeriksa role: " + res.error.message);
        }
        return !!res.data;
      });
  }

  function tolakBukanAdmin() {
    el("status-sesi").textContent =
      "Masuk sebagai " + (penggunaSaatIni.email || penggunaSaatIni.id) + ".";
    el("teks-ditolak").textContent =
      "Akun ini tidak punya role 'admin' di tabel user_roles, jadi panel " +
      "moderasi tidak dibuka. Ini bukan sekadar tombol yang disembunyikan: " +
      "RLS di database juga menolak akun ini membaca laporan/audit log " +
      "dan mengubah status listing/akun. Bila kamu memang admin, minta " +
      "pemilik proyek menambahkan baris user_roles lewat SQL Editor " +
      "(lihat KONFIGURASI.md).";
    tampilkan("bagian-login", false);
    tampilkan("bagian-ditolak", true);
    tampilkan("bagian-admin", false);
  }

  function bukaPanel() {
    el("status-sesi").textContent =
      "Masuk sebagai " + (penggunaSaatIni.email || penggunaSaatIni.id) +
      " — role admin terkonfirmasi dari user_roles. RLS tetap menegakkan " +
      "setiap query di bawah.";
    tampilkan("bagian-login", false);
    tampilkan("bagian-ditolak", false);
    tampilkan("bagian-admin", true);
    muatSemua();
  }

  function setelahSesiBerubah(session) {
    penggunaSaatIni = session && session.user ? session.user : null;
    perbaruiTampilanSesi();
    if (!penggunaSaatIni) return;
    cekRoleAdmin()
      .then(function (admin) { if (admin) bukaPanel(); else tolakBukanAdmin(); })
      .catch(function (e) {
        el("teks-ditolak").textContent =
          "Pemeriksaan role gagal, panel tidak dibuka. " + e.message;
        tampilkan("bagian-ditolak", true);
        tampilkan("bagian-admin", false);
      });
  }

  // --- Pencatatan tindakan ----------------------------------------------

  // Catat ke moderation_actions. Mengembalikan Promise<boolean>:
  // false = pencatatan gagal dan pemanggil WAJIB melaporkannya.
  function catatModerasi(action, targetType, targetId, reason) {
    return client.from("moderation_actions").insert({
      actor_id: penggunaSaatIni.id,
      action: action,
      target_type: targetType,
      target_id: String(targetId),
      reason: reason
    }).then(function (res) {
      if (res.error) {
        pesan("pesan-aksi",
          "PERINGATAN: tindakan berjalan tetapi pencatatan ke " +
          "moderation_actions GAGAL: " + res.error.message);
        return false;
      }
      return true;
    });
  }

  // Form alasan inline (pengganti dialog bawaan browser, yang tidak bisa
  // diisi di browser otomatis dan buruk di HP). Klik aksi moderasi membuka
  // form kecil ini; lanjut(alasan) hanya dipanggil sesudah Konfirmasi
  // dengan alasan tidak kosong. Batal menutup form tanpa mengubah apa pun.
  var formAlasanAktif = null;

  function mintaAlasan(judul, lanjut) {
    if (formAlasanAktif) formAlasanAktif.remove();

    var form = document.createElement("div");
    form.id = "form-alasan-moderasi";
    form.className = "kartu peringatan";

    var judulEl = document.createElement("p");
    var judulTebal = document.createElement("b");
    judulTebal.textContent = judul;
    judulEl.appendChild(judulTebal);
    form.appendChild(judulEl);

    var label = document.createElement("label");
    label.textContent = "Alasan (wajib, akan dicatat):";
    var area = document.createElement("textarea");
    area.id = "input-alasan-moderasi";
    area.rows = 3;
    area.maxLength = 500;
    label.appendChild(area);
    form.appendChild(label);

    var galat = document.createElement("p");
    galat.className = "kecil";
    galat.setAttribute("role", "alert");
    form.appendChild(galat);

    var tombolKonfirmasi = document.createElement("button");
    tombolKonfirmasi.type = "button";
    tombolKonfirmasi.textContent = "Konfirmasi";
    var tombolBatal = document.createElement("button");
    tombolBatal.type = "button";
    tombolBatal.className = "sekunder";
    tombolBatal.textContent = "Batal";
    form.appendChild(tombolKonfirmasi);
    form.appendChild(tombolBatal);

    function tutup() {
      form.remove();
      if (formAlasanAktif === form) formAlasanAktif = null;
    }
    tombolBatal.addEventListener("click", function () {
      tutup();
      pesan("pesan-aksi", "Dibatalkan: tidak ada perubahan.");
    });
    tombolKonfirmasi.addEventListener("click", function () {
      var alasan = area.value.trim();
      if (!alasan) {
        galat.textContent =
          "Alasan wajib diisi untuk tindakan moderasi.";
        pesan("pesan-aksi",
          "Ditolak: alasan wajib diisi untuk tindakan moderasi.");
        area.focus();
        return;
      }
      tutup();
      lanjut(alasan.slice(0, 500));
    });

    var penanda = el("pesan-aksi");
    penanda.parentNode.insertBefore(form, penanda.nextSibling);
    formAlasanAktif = form;
    form.scrollIntoView({ block: "nearest" });
    area.focus();
  }

  // --- Tindakan ----------------------------------------------------------

  function ubahModerationStatus(postId, statusBaru, aksiModerasi) {
    var label = { approved: "Setujui/tampilkan", rejected: "Tolak",
                  hidden: "Sembunyikan" }[statusBaru] || statusBaru;
    mintaAlasan(label + " listing " + postId +
      " (moderation_status -> " + statusBaru + ")?", function (alasan) {
    client.from("posts")
      .update({ moderation_status: statusBaru })
      .eq("id", postId)
      .select("id")
      .then(function (res) {
        if (res.error) throw new Error(res.error.message);
        if (!res.data || res.data.length === 0) {
          throw new Error(
            "Database tidak mengubah baris apa pun (kemungkinan RLS " +
            "menolak atau listing tidak ada). Tidak diklaim berhasil.");
        }
        // action harus salah satu nilai check constraint moderation_actions.
        // 'approved' dari pending = approve; dari hidden = unhide — panel
        // tidak tahu status sebelumnya di sini, jadi pemanggil meneruskan
        // action yang tepat lewat argumen ketiga fungsi ini.
        return catatModerasi(aksiModerasi, "post", postId, alasan);
      })
      .then(function (tercatat) {
        if (tercatat) {
          pesan("pesan-aksi",
            "Listing " + postId + " sekarang moderation_status=" +
            statusBaru + ", tercatat di moderation_actions.");
        }
        muatSemua();
      })
      .catch(function (e) {
        pesan("pesan-aksi", "Gagal mengubah listing: " + e.message);
      });
    });
  }

  function ubahAccountStatus(profileId, statusBaru) {
    mintaAlasan(
      (statusBaru === "suspended" ? "Suspend" : "Restore") +
      " akun " + profileId + "?", function (alasan) {
    client.from("profiles")
      .update({ account_status: statusBaru })
      .eq("id", profileId)
      .select("id")
      .then(function (res) {
        if (res.error) throw new Error(res.error.message);
        if (!res.data || res.data.length === 0) {
          throw new Error(
            "Database tidak mengubah baris apa pun (kemungkinan RLS " +
            "menolak atau profil tidak ada). Tidak diklaim berhasil.");
        }
        return catatModerasi(
          statusBaru === "suspended" ? "suspend_user" : "unsuspend_user",
          "profile", profileId, alasan);
      })
      .then(function (tercatat) {
        if (tercatat) {
          pesan("pesan-aksi",
            "Akun " + profileId + " sekarang account_status=" + statusBaru +
            ", tercatat di moderation_actions.");
        }
        muatSemua();
      })
      .catch(function (e) {
        pesan("pesan-aksi", "Gagal mengubah akun: " + e.message);
      });
    });
  }

  function ubahStatusLaporan(reportId, statusBaru) {
    mintaAlasan(
      "Ubah status laporan " + reportId + " menjadi " + statusBaru + "?",
      function (alasan) {
    client.from("user_reports")
      .update({ status: statusBaru })
      .eq("id", reportId)
      .select("id")
      .then(function (res) {
        if (res.error) throw new Error(res.error.message);
        if (!res.data || res.data.length === 0) {
          throw new Error("Database tidak mengubah baris apa pun (RLS?).");
        }
        // target_type laporan = 'report'; action sesuai check constraint:
        // resolved->resolve_report, dismissed->dismiss_report,
        // reviewing tidak punya action khusus -> 'note'.
        var aksi = statusBaru === "resolved" ? "resolve_report"
          : statusBaru === "dismissed" ? "dismiss_report" : "note";
        return catatModerasi(aksi, "report", reportId, alasan);
      })
      .then(function (tercatat) {
        if (tercatat) {
          pesan("pesan-aksi", "Laporan " + reportId + " -> " + statusBaru +
            ", tercatat.");
        }
        muatSemua();
      })
      .catch(function (e) {
        pesan("pesan-aksi", "Gagal mengubah laporan: " + e.message);
      });
    });
  }

  // --- Render daftar (semua teks lewat esc) ------------------------------

  function tabelDariBaris(kolom, baris, tombolHtml) {
    if (!baris || baris.length === 0) {
      return "<p class='kecil'>Tidak ada data (atau RLS tidak mengizinkan " +
        "membacanya — keduanya ditampilkan apa adanya, bukan sebagai " +
        "keberhasilan).</p>";
    }
    var html = "<table><thead><tr>" +
      kolom.map(function (k) { return "<th>" + esc(k.judul) + "</th>"; }).join("") +
      (tombolHtml ? "<th>Aksi</th>" : "") +
      "</tr></thead><tbody>";
    baris.forEach(function (r) {
      html += "<tr>" + kolom.map(function (k) {
        var v = r[k.kunci];
        if (v != null && typeof v === "object") v = JSON.stringify(v);
        return "<td>" + esc(v) + "</td>";
      }).join("");
      if (tombolHtml) html += "<td>" + tombolHtml(r) + "</td>";
      html += "</tr>";
    });
    return html + "</tbody></table>";
  }

  function muatDaftar(idWadah, query, render) {
    el(idWadah).innerHTML = "<p class='kecil'>Memuat…</p>";
    return query.then(function (res) {
      if (res.error) {
        el(idWadah).innerHTML =
          "<p class='kecil'>Gagal memuat: " + esc(res.error.message) +
          " (bila ini soal izin, RLS memang menolak akun ini).</p>";
        return;
      }
      el(idWadah).innerHTML = render(res.data || []);
    }).catch(function (e) {
      el(idWadah).innerHTML =
        "<p class='kecil'>Gagal memuat: " + esc(e.message) + "</p>";
    });
  }

  function muatSemua() {
    if (!client || !penggunaSaatIni) return;

    muatDaftar("daftar-laporan",
      client.from("user_reports")
        .select("id, reporter_id, target_type, target_id, reason, details, status, created_at, updated_at")
        .order("created_at", { ascending: false }).limit(100),
      function (baris) {
        return tabelDariBaris([
          { kunci: "id", judul: "ID" },
          { kunci: "reporter_id", judul: "Pelapor" },
          { kunci: "target_type", judul: "Target" },
          { kunci: "target_id", judul: "ID target" },
          { kunci: "reason", judul: "Alasan laporan" },
          { kunci: "details", judul: "Detail" },
          { kunci: "status", judul: "Status" },
          { kunci: "created_at", judul: "Dibuat" }
        ], baris, function (r) {
          // status final: open -> reviewing -> resolved | dismissed
          if (r.status === "resolved" || r.status === "dismissed") return "";
          var html = "";
          if (r.status === "open") {
            html += "<button type='button' data-aksi='laporan-ditinjau' " +
              "data-id='" + esc(r.id) + "'>Tandai reviewing</button>";
          }
          html += "<button type='button' data-aksi='laporan-selesai' " +
            "data-id='" + esc(r.id) + "'>Resolved</button>" +
            "<button type='button' class='sekunder' data-aksi='laporan-ditolak' " +
            "data-id='" + esc(r.id) + "'>Dismissed</button>";
          return html;
        });
      });

    muatDaftar("daftar-listing",
      client.from("posts")
        .select("id, kind, jenis, jumlah, satuan, kota, negara, catatan, status, owner_id, is_simulation, moderation_status, created_at")
        .order("created_at", { ascending: false }).limit(100),
      function (baris) {
        return tabelDariBaris([
          { kunci: "id", judul: "ID" },
          { kunci: "kind", judul: "Jenis pos" },
          { kunci: "jenis", judul: "Sampah" },
          { kunci: "kota", judul: "Kota" },
          { kunci: "negara", judul: "Negara" },
          { kunci: "catatan", judul: "Catatan" },
          { kunci: "owner_id", judul: "Pemilik" },
          { kunci: "is_simulation", judul: "Simulasi" },
          { kunci: "status", judul: "Status tukar" },
          { kunci: "moderation_status", judul: "Moderasi" },
          { kunci: "created_at", judul: "Dibuat" }
        ], baris, function (r) {
          // moderation_status final: pending/approved/rejected/hidden
          var id = esc(r.id);
          if (r.moderation_status === "pending") {
            return "<button type='button' data-aksi='setujui-listing' " +
              "data-id='" + id + "'>Approve</button>" +
              "<button type='button' class='bahaya' data-aksi='tolak-listing' " +
              "data-id='" + id + "'>Reject</button>";
          }
          if (r.moderation_status === "hidden") {
            return "<button type='button' data-aksi='tampilkan-listing' " +
              "data-id='" + id + "'>Unhide (approved)</button>";
          }
          if (r.moderation_status === "rejected") {
            return "<button type='button' data-aksi='setujui-listing' " +
              "data-id='" + id + "'>Approve</button>";
          }
          return "<button type='button' class='bahaya' data-aksi='sembunyikan-listing' " +
            "data-id='" + id + "'>Hide</button>";
        });
      });

    muatDaftar("daftar-profil",
      client.from("profiles")
        .select("id, display_name, country_code, city, account_status, created_at")
        .order("created_at", { ascending: false }).limit(100),
      function (baris) {
        return tabelDariBaris([
          { kunci: "id", judul: "ID" },
          { kunci: "display_name", judul: "Nama" },
          { kunci: "country_code", judul: "Negara" },
          { kunci: "city", judul: "Kota" },
          { kunci: "account_status", judul: "Status akun" },
          { kunci: "created_at", judul: "Dibuat" }
        ], baris, function (r) {
          // account_status final: active/suspended/deleted
          if (r.account_status === "suspended") {
            return "<button type='button' data-aksi='restore-akun' " +
              "data-id='" + esc(r.id) + "'>Unsuspend (active)</button>";
          }
          if (r.account_status === "deleted") return "";
          return "<button type='button' class='bahaya' data-aksi='suspend-akun' " +
            "data-id='" + esc(r.id) + "'>Suspend</button>";
        });
      });

    muatDaftar("daftar-moderasi",
      client.from("moderation_actions")
        .select("id, actor_id, action, target_type, target_id, reason, created_at")
        .order("created_at", { ascending: false }).limit(100),
      function (baris) {
        return tabelDariBaris([
          { kunci: "id", judul: "ID" },
          { kunci: "actor_id", judul: "Admin (actor_id)" },
          { kunci: "action", judul: "Tindakan" },
          { kunci: "target_type", judul: "Target" },
          { kunci: "target_id", judul: "ID target" },
          { kunci: "reason", judul: "Alasan" },
          { kunci: "created_at", judul: "Waktu" }
        ], baris, null);
      });

    muatDaftar("daftar-audit",
      client.from("audit_log")
        .select("id, actor_id, entity, entity_id, action, metadata, created_at")
        .order("created_at", { ascending: false }).limit(100),
      function (baris) {
        return tabelDariBaris([
          { kunci: "id", judul: "ID" },
          { kunci: "actor_id", judul: "Pelaku" },
          { kunci: "entity", judul: "Entitas" },
          { kunci: "entity_id", judul: "ID entitas" },
          { kunci: "action", judul: "Aksi" },
          { kunci: "metadata", judul: "Metadata" },
          { kunci: "created_at", judul: "Waktu" }
        ], baris, null);
      });
  }

  // --- Event -------------------------------------------------------------

  function pasangEvent() {
    el("tombol-google").addEventListener("click", function () {
      pesan("pesan-login", "Mengalihkan ke Google…");
      client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.href.split("#")[0] }
      }).then(function (res) {
        if (res.error) {
          pesan("pesan-login",
            "Login Google gagal: " + res.error.message +
            " (provider Google mungkin belum diaktifkan di Supabase — " +
            "lihat KONFIGURASI.md).");
        }
      });
    });

    el("form-otp").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = el("input-email").value.trim();
      if (!email) return;
      pesan("pesan-login", "Mengirim kode OTP…");
      client.auth.signInWithOtp({
        email: email,
        options: { shouldCreateUser: false }
      }).then(function (res) {
        if (res.error) {
          pesan("pesan-login", "Gagal mengirim OTP: " + res.error.message +
            " (akun harus sudah terdaftar; shouldCreateUser=false " +
            "sengaja, panel admin tidak membuat akun baru).");
        } else {
          pesan("pesan-login",
            "Kode OTP dikirim ke " + email + ". Periksa kotak masuk/spam, " +
            "lalu isi kode di bawah. Bila email tidak datang, provider " +
            "email Supabase mungkin belum dikonfigurasi — itu kegagalan " +
            "nyata, bukan terkirim.");
        }
      });
    });

    el("form-verifikasi-otp").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = el("input-email").value.trim();
      var kode = el("input-otp").value.trim();
      if (!email || !kode) {
        pesan("pesan-login", "Isi email dan kode OTP dulu.");
        return;
      }
      client.auth.verifyOtp({ email: email, token: kode, type: "email" })
        .then(function (res) {
          if (res.error) {
            pesan("pesan-login", "Verifikasi gagal: " + res.error.message);
          } else {
            pesan("pesan-login", "OTP terverifikasi.");
            // onAuthStateChange membuka panel / menolak.
          }
        });
    });

    function keluar() {
      client.auth.signOut().then(function () { setelahSesiBerubah(null); });
    }
    el("tombol-keluar-1").addEventListener("click", keluar);
    el("tombol-keluar-2").addEventListener("click", keluar);
    el("tombol-muat-ulang").addEventListener("click", muatSemua);

    // Delegasi klik tombol aksi (id lewat data-id, bukan inline handler).
    document.addEventListener("click", function (ev) {
      var tombol = ev.target.closest ? ev.target.closest("[data-aksi]") : null;
      if (!tombol) return;
      var id = tombol.getAttribute("data-id");
      switch (tombol.getAttribute("data-aksi")) {
        case "setujui-listing": ubahModerationStatus(id, "approved", "approve"); break;
        case "tolak-listing": ubahModerationStatus(id, "rejected", "reject"); break;
        case "sembunyikan-listing": ubahModerationStatus(id, "hidden", "hide"); break;
        case "tampilkan-listing": ubahModerationStatus(id, "approved", "unhide"); break;
        case "suspend-akun": ubahAccountStatus(id, "suspended"); break;
        case "restore-akun": ubahAccountStatus(id, "active"); break;
        case "laporan-ditinjau": ubahStatusLaporan(id, "reviewing"); break;
        case "laporan-selesai": ubahStatusLaporan(id, "resolved"); break;
        case "laporan-ditolak": ubahStatusLaporan(id, "dismissed"); break;
      }
    });
  }

  // --- Mulai -------------------------------------------------------------

  function mulai() {
    if (!konfigurasiSiap()) {
      el("status-konfig").innerHTML =
        "<div class='kartu peringatan'><b>Konfigurasi belum lengkap.</b> " +
        "Pustaka Supabase gagal dimuat (CDN tidak terjangkau) atau " +
        "window.SUPABASE_ANON_KEY ditimpa placeholder. Anon key publik " +
        "sudah tertanam sebagai default di admin.js. Panel tidak " +
        "berpura-pura terhubung.</div>";
      el("status-sesi").textContent = "Panel belum bisa dipakai.";
      return;
    }
    client = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    pasangEvent();
    client.auth.getSession().then(function (res) {
      setelahSesiBerubah(res.data ? res.data.session : null);
    });
    client.auth.onAuthStateChange(function (_event, session) {
      setelahSesiBerubah(session);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mulai);
  } else {
    mulai();
  }
})();
