// Static UI and asynchronous panels keep their original text for live switching.
// Listing and project cards translate their labels directly when rendered.
(function () {
  "use strict";
  var lang = document.documentElement.lang === "en" ? "en" : "id";
  var theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  var originals = new WeakMap();
  var attributes = new WeakMap();
  var dict = Object.assign(Object.create(null), window.IJOL_EN, window.IJOL_EN_MESSAGES);
  var skip = "script,style,textarea,[translate=no],#btn-bahasa,#btn-tema," +
    "#daftar-penawaran,#daftar-kebutuhan,#daftar-upcycle,#hasil-satu-pintu,#hitung,#catatan-wilayah";

  function english(key) {
    return dict[key] || key;
  }
  window.ijolT = function (text) {
    return lang === "en" ? english(text) : text;
  };

  // Country option values are stable ISO codes, including the app's XX fallback.
  window.NEGARA.forEach(function (country) {
    var suffix = " (" + country.kode + ")";
    dict[country.nama + suffix] = english(country.nama) + suffix;
  });

  // Match whole known message fragments only in system feedback, never listings,
  // contact details, profile names or input values.
  var fragments = Object.keys(window.IJOL_EN_MESSAGES);
  if (window.IjolExchange) fragments = fragments.concat(Object.values(IjolExchange.STATE_LABEL));
  var messagePattern = new RegExp(fragments.sort(function (a, b) {
    return b.length - a.length;
  }).map(function (s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("|"), "g");

  function translateNode(node) {
    var p = node.parentElement;
    if (!p || p.closest(skip) || !node.nodeValue.trim()) return;
    if (!originals.has(node)) originals.set(node, node.nodeValue);
    var orig = originals.get(node);
    var value = orig;
    if (lang === "en") {
      var key = orig.trim();
      var text = english(key);
      if (p.matches("time[datetime]")) {
        var date = new Date(p.dateTime);
        if (!isNaN(date.getTime())) {
          text = date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
        }
      } else if (text === key && p.closest(".ijol-pesan,.ijol-form-inline,.aturan")) {
        text = key.replace(messagePattern, english);
      }
      value = orig.replace(key, function () { return text; });
    }
    if (node.nodeValue !== value) node.nodeValue = value;
  }

  function translateAttributes(element) {
    if (element.closest(skip)) return;
    if (!attributes.has(element)) {
      var saved = {};
      ["placeholder", "aria-label", "alt", "title"].forEach(function (name) {
        if (element.hasAttribute(name)) saved[name] = element.getAttribute(name);
      });
      attributes.set(element, saved);
    }
    var saved = attributes.get(element);
    Object.keys(saved).forEach(function (name) {
      element.setAttribute(name, window.ijolT(saved[name]));
    });
  }

  function translateTree(root) {
    if (root.nodeType === 3) return translateNode(root);
    if (root.nodeType !== 1 || root.closest(skip)) return;
    translateAttributes(root);
    root.querySelectorAll("[placeholder],[aria-label],[alt],[title]").forEach(translateAttributes);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) translateNode(walker.currentNode);
  }

  function controls() {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = theme;
    var bl = document.getElementById("btn-bahasa");
    var bt = document.getElementById("btn-tema");
    bl.textContent = lang === "id" ? "🌐 EN" : "🌐 ID";
    bl.setAttribute("aria-label", lang === "id" ? "Ganti ke bahasa Inggris" : "Switch to Indonesian");
    bt.textContent = theme === "light" ? "☾ " + window.ijolT("Gelap") : "☀ " + window.ijolT("Terang");
    bt.setAttribute("aria-pressed", String(theme === "dark"));
  }
  function save(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* Session only */ }
  }
  window.ijolToggleLang = function () {
    lang = lang === "id" ? "en" : "id";
    save("ijol-lang", lang);
    controls();
    translateTree(document.body);
    renderAll();
    renderSatuPintu();
  };
  window.ijolToggleTheme = function () {
    theme = theme === "light" ? "dark" : "light";
    save("ijol-theme", theme);
    controls();
  };
  new MutationObserver(function (mutations) {
    if (lang !== "en") return;
    mutations.forEach(function (m) {
      if (!m.target.closest(skip)) m.addedNodes.forEach(translateTree);
    });
  }).observe(document.body, { childList: true, subtree: true });
  controls();
  translateTree(document.body);
})();
