/* Test-only stand-in for site/backend.js.
   Keeps every record in memory, so tests never touch the real Supabase database
   and need no Google sign-in. Exposes the same claude.use("db" | "user" | ...) interface.
   Seed data and role come from window.__SEED and window.__ROLE (set by the test). */
(function () {
  "use strict";
  var seed = window.__SEED || {};
  var role = window.__ROLE || "editor";
  var store = {};            // path -> data
  var listeners = [];        // {match(path), fire()}
  var counter = 0;
  var auditRows = (window.__AUDIT || []).slice();
  var actorNow = "test@example.test";
  function audit(action, path) { if (path.indexOf("locks/") === 0) return; auditRows.unshift({ id: auditRows.length + 1, at: new Date(Date.now() + auditRows.length).toISOString(), actor: actorNow, action: action, path: path }); }
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  Object.keys(seed).forEach(function (col) {
    (seed[col] || []).forEach(function (d) { var id = d.id; var data = clone(d); delete data.id; store[col + "/" + id] = data; });
  });
  function changed(path) {
    setTimeout(function () { listeners.slice().forEach(function (l) { if (l.match(path)) l.fire(); }); }, window.__LAG || 0); // __LAG: like the live site, changes come back a moment later
  }
  function snapDoc(path) { var row = store[path]; return { id: path.split("/")[1], exists: !!row, data: function () { return clone(row); } }; }
  function docRef(path) {
    var col = path.split("/")[0];
    return {
      id: path.split("/")[1], path: path,
      get: function () { return Promise.resolve(snapDoc(path)); },
      set: function (d, opt) {
        if (opt && opt.expectedRev != null) {
          var cur = store[path];
          if ((cur && (cur.rev || 0)) !== opt.expectedRev && !(cur == null && opt.expectedRev === 0))
            return Promise.reject(new Error("Not saved — this invoice was changed by someone else after you opened it."));
        }
        audit(store[path] ? "UPDATE" : "INSERT", path); store[path] = clone(d); changed(path); return Promise.resolve();
      },
      update: function (d) {
        if (!store[path]) return Promise.reject(new Error("That record no longer exists."));
        audit("UPDATE", path); store[path] = Object.assign({}, store[path], clone(d)); changed(path); return Promise.resolve();
      },
      delete: function () {
        if (role === "viewer") return Promise.reject(new Error("You don't have permission to do that."));
        // Same rule as the database (migration 08): invoices — Super Admin any, Editor Drafts only, nobody else.
        if (col === "invoices" && role !== "admin" && !(role === "editor" && store[path] && store[path].status === "Draft")) return Promise.reject(new Error("You don't have permission to do that."));
        if (["councils", "placements", "settings"].indexOf(col) >= 0 && role !== "admin" && role !== "editor") return Promise.reject(new Error("You don't have permission to do that."));
        audit("DELETE", path); delete store[path]; changed(path); return Promise.resolve();
      },
      acquire: function (o) { store[path] = Object.assign({ holder: o.holder, until: Date.now() + (o.ttlMs || 30000) }, o.data || {}); return Promise.resolve({ acquired: true }); },
      onSnapshot: function (cb) {
        var l = { match: function (p) { return p === path; }, fire: function () { cb(snapDoc(path)); } };
        listeners.push(l); setTimeout(l.fire, 0);
        return function () { listeners.splice(listeners.indexOf(l), 1); };
      }
    };
  }
  function colRef(col) {
    return {
      doc: function (id) { return docRef(col + "/" + id); },
      add: function (d) { var id = "t" + (++counter); return docRef(col + "/" + id).set(d).then(function () { return { id: id }; }); },
      onSnapshot: function (cb) {
        var l = {
          match: function (p) { return p.indexOf(col + "/") === 0; },
          fire: function () {
            var docs = Object.keys(store).filter(function (p) { return p.indexOf(col + "/") === 0; }).sort()
              .map(function (p) { return { id: p.split("/")[1], data: function () { return clone(store[p]); } }; });
            cb({ docs: docs });
          }
        };
        listeners.push(l); setTimeout(l.fire, 0);
        return function () { listeners.splice(listeners.indexOf(l), 1); };
      }
    };
  }
  var db = { collection: colRef, doc: docRef };
  var user = {
    can: function () { return Promise.resolve(role === "contributor" || role === "editor" || role === "admin"); },
    canEdit: function () { return Promise.resolve(role === "editor" || role === "admin"); },
    isAdmin: function () { return Promise.resolve(role === "admin"); },
    me: function () { return Promise.resolve({ name: "Test User", email: "test@example.test" }); }
  };
  var downloads = { save: function (o) { window.__lastDownload = o; return Promise.resolve(); } };
  var team = { list: function () { return Promise.resolve([{ email: "test@example.test", name: "Test User", role: role, active: true }].concat(window.__TEAM || [])); }, add: function () { return Promise.resolve(); }, setRole: function () { return Promise.resolve(); }, remove: function () { return Promise.resolve(); } };
  var auditApi = { list: function (o) { if (role !== "editor" && role !== "admin") return Promise.reject(new Error("You don't have permission to do that.")); o = o || {}; var r = auditRows.filter(function (x) { return (!o.before || x.at < o.before) && (o.actor == null || (x.actor || "") === o.actor) && (!o.kind || (o.kind === "signin" ? /^SIGN_IN/.test(x.action) : o.kind === "team" ? /^MEMBER_/.test(x.action) : String(x.path).indexOf(o.kind + "/") === 0)); }); return Promise.resolve(clone(r.slice(0, o.limit || 100))); } };
  var blobs = {};
  var filesApi = {
    upload: function (p, file, type) {
      if (role === "viewer" || (p.indexOf("placements/") === 0 && role !== "editor" && role !== "admin")) return Promise.reject(new Error("You don't have permission to do that."));
      if (blobs[p]) return Promise.reject(new Error("The resource already exists"));
      blobs[p] = { blob: file, type: type || file.type }; return Promise.resolve();
    },
    download: function (p) { return blobs[p] ? Promise.resolve(blobs[p].blob) : Promise.reject(new Error("Object not found")); },
    remove: function (ps) { if (role === "viewer") return Promise.reject(new Error("You don't have permission to do that.")); ps.forEach(function (p) { delete blobs[p]; }); return Promise.resolve(); }
  };
  window.__invoked = [];
  var fnApi = { invoke: function (name, body) { window.__invoked.push({ name: name, body: body }); if (window.__FN_FAIL) return Promise.reject(new Error(window.__FN_FAIL));
    if (name === "xero-sync" && body && body.testInvoice) { var ti = store["invoices/" + body.testInvoice] || {}; return Promise.resolve({ ok: true, test: { xeroId: "xt-1", number: "TEST-" + ti.number, portalTotal: ti.amount, xeroTotal: ti.amount, contact: "Achieving for Children", lines: (ti.lines || []).length, at: "2026-12-21T10:00:00Z" } }); }
    if (name === "xero-sync" && body && body.deleteTest) return Promise.resolve({ ok: true });
    if (name === "xero-sync" && body && (body.previewPayments || body.payments) && window.__XPAY) return Promise.resolve(window.__XPAY);
    if (name === "xero-sync") return Promise.resolve(body && body.test ? { ok: true, org: "Test Org Ltd", account: "200 – Sales" } : { ok: true, counts: { created: 1, updated: 0, voided: 0, failed: 0, waiting: 0 } });
    var w = (store["settings/main"] || {}).weekly || {}; return Promise.resolve({ sent: true, mode: "test", to: w.to || [] }); } };
  window.claude = { use: function (n) { return Promise.resolve({ db: db, user: user, downloads: downloads, team: team, audit: auditApi, files: filesApi, functions: fnApi }[n] || null); } };
  window.__mock = {
    all: function (col) { return Object.keys(store).filter(function (p) { return p.indexOf(col + "/") === 0; }).map(function (p) { return Object.assign({ id: p.split("/")[1] }, clone(store[p])); }); },
    get: function (path) { return clone(store[path]); },
    // Someone else saves (as the live database's realtime update would deliver it)
    external: function (path, data, who) { actorNow = who || "colleague@example.test"; try { docRef(path).set(data); } finally { actorNow = "test@example.test"; } },
    // The live database reloading with nothing new (the 20 s / 60 s timer)
    reload: function () { listeners.slice().forEach(function (l) { l.fire(); }); },
    auditAdd: function (row) { auditRows.unshift(Object.assign({ id: auditRows.length + 1, at: new Date().toISOString() }, row)); },
    blobs: function () { return Object.keys(blobs); }
  };
  window.__authReady = Promise.resolve();
})();
