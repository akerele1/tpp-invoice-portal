/* Backend adapter: Google sign-in + Supabase database, exposed through the same
   claude.use("db" | "user" | "downloads" | "team") interface the app already uses. */
(function () {
  "use strict";
  var C = window.APP_CONFIG || {};
  var DOMAIN = String(C.ALLOWED_DOMAIN || "").toLowerCase();
  var T = "docs";
  var role = null, me = { name: "Someone", email: null };
  var sb = null;
  var ready; window.__authReady = new Promise(function (r) { ready = r; });

  /* ---------- gate screen (login / no access / errors) ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var gate = document.createElement("div");
  gate.id = "gate";
  gate.style.cssText = "position:fixed;inset:0;z-index:99999;background:#f1f2f5;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
  function showGate(html) {
    gate.innerHTML = '<div style="background:#fff;max-width:420px;width:100%;border-radius:20px;padding:28px;box-shadow:0 10px 40px rgba(20,28,45,.12);text-align:center">' +
      '<div style="font-size:14px;color:#5a616c">The Prospering Place</div><h1 style="margin:4px 0 16px;font-size:22px;color:#16181d">Invoice Portal</h1>' + html + '</div>';
    if (!gate.parentNode) document.body.appendChild(gate);
  }
  var BTN = "display:inline-block;padding:11px 18px;border-radius:11px;border:0;background:#0a62d0;color:#fff;font-size:15px;cursor:pointer;margin-top:6px";
  function loginScreen(msg) {
    showGate((msg ? '<p style="color:#b42318;margin:0 0 12px">' + esc(msg) + '</p>' : '') +
      '<p style="color:#334;margin:0 0 14px">Sign in with your <b>@' + esc(DOMAIN) + '</b> Google account.</p>' +
      '<button id="gsi" style="' + BTN + '">Sign in with Google</button>' +
      '<p style="color:#5b6b82;font-size:12px;margin:16px 0 0">Authorised staff only. Activity is logged.</p>');
    document.getElementById("gsi").onclick = function () {
      sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/", queryParams: { hd: DOMAIN, prompt: "select_account" } } })
        .then(function (r) { if (r.error) loginScreen(r.error.message); });
    };
  }
  function noAccess(email) {
    showGate('<p style="color:#334;margin:0 0 6px">You are signed in as <b>' + esc(email) + '</b>,</p><p style="color:#b42318;margin:0 0 14px">but this account has not been given access to the portal.</p><p style="color:#5b6b82;font-size:13px;margin:0 0 12px">Ask an Editor to add your work email, then sign in again.</p><button id="gso" style="' + BTN + '">Sign out</button>');
    document.getElementById("gso").onclick = signOut;
  }
  function fatal(msg) { showGate('<p style="color:#b42318">' + esc(msg) + '</p>'); }
  function signOut() { try { localStorage.removeItem("tpp_last"); } catch (e) { } return sb.auth.signOut().then(function () { location.replace("/"); }, function () { location.replace("/"); }); }

  /* ---------- error mapping ---------- */
  function err(e) {
    var m = (e && e.message) || "Something went wrong";
    if (e && (e.code === "42501" || /row-level security|permission denied/i.test(m))) m = "You don't have permission to do that.";
    else if (/JWT|expired/i.test(m)) m = "Your session has expired — please refresh and sign in again.";
    var x = new Error(m); x.code = e && e.code; return x;
  }
  function rid() { var a = new Uint8Array(15); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return (b % 36).toString(36); }).join(""); }

  /* ---------- db shim ---------- */
  function snapDoc(path, row) { return { id: path.split("/")[1], exists: !!row, data: function () { return row ? row.data : undefined; } }; }
  function listen(filter, load, onRows, eb, every) {
    var dead = false, ch = null, loaded = false;
    function run() { return load().then(function (rows) { if (!dead) { loaded = true; onRows(rows); } }).catch(function (e) { if (!dead && eb) eb(err(e)); }); }
    run();
    // Someone saved: wait a moment so a burst of saves (e.g. an import) is one reload, not dozens.
    var soon = null; function later() { clearTimeout(soon); soon = setTimeout(run, 1500); }
    ch = sb.channel("rt-" + rid()).on("postgres_changes", { event: "*", schema: "public", table: T, filter: filter }, later)
      .subscribe(function (st) { if (st === "SUBSCRIBED" && loaded) run(); });
    var timer = setInterval(run, every);
    return function () { dead = true; clearInterval(timer); clearTimeout(soon); try { sb.removeChannel(ch); } catch (e) { } };
  }
  function docRef(path) {
    var parts = path.split("/"), col = parts[0], id = parts[1];
    return {
      id: id, path: path,
      get: function () { return sb.from(T).select("data").eq("path", path).maybeSingle().then(function (r) { if (r.error) throw err(r.error); return snapDoc(path, r.data); }); },
      set: function (d, opt) {
        if (opt && opt.expectedRev != null) {
          return sb.rpc("doc_set", { p_path: path, p_data: d, p_expected_rev: opt.expectedRev }).then(function (r) {
            if (r.error) throw err(r.error);
            if (!r.data || !r.data.ok) throw new Error("Not saved — this invoice was changed by someone else after you opened it. Close it (or Cancel the edit), open it again to see their changes, then redo yours.");
          });
        }
        return sb.from(T).upsert({ path: path, collection: col, id: id, data: d }).then(function (r) { if (r.error) throw err(r.error); });
      },
      update: function (d) { return sb.rpc("doc_merge", { p_path: path, p_data: d }).then(function (r) { if (r.error) throw err(r.error); if (!r.data || !r.data.ok) throw new Error("That record no longer exists."); }); },
      delete: function () { return sb.from(T).delete().eq("path", path).then(function (r) { if (r.error) throw err(r.error); }); },
      acquire: function (o) {
        return sb.rpc("doc_acquire", { p_path: path, p_holder: String(o.holder), p_ttl_ms: o.ttlMs || 30000, p_extra: o.data || {} })
          .then(function (r) { if (r.error) throw err(r.error); return { acquired: !!(r.data && r.data.acquired) }; });
      },
      onSnapshot: function (cb, eb) {
        return listen("path=eq." + path, function () { return sb.from(T).select("data").eq("path", path).maybeSingle().then(function (r) { if (r.error) throw r.error; return r.data; }); },
          function (row) { cb(snapDoc(path, row)); }, eb, 20000);
      }
    };
  }
  function colRef(col) {
    return {
      doc: function (id) { return docRef(col + "/" + id); },
      add: function (d) { var id = rid(); return docRef(col + "/" + id).set(d).then(function () { return { id: id }; }); },
      onSnapshot: function (cb, eb) {
        function load() {
          var all = [];
          function page(from) {
            return sb.from(T).select("id,data").eq("collection", col).order("path").range(from, from + 999).then(function (r) {
              if (r.error) throw r.error; all = all.concat(r.data);
              return r.data.length === 1000 ? page(from + 1000) : all;
            });
          }
          return page(0);
        }
        return listen("collection=eq." + col, load, function (rows) {
          cb({ docs: rows.map(function (r) { return { id: r.id, data: function () { return r.data; } }; }) });
        }, eb, 60000);
      }
    };
  }
  var db = { collection: colRef, doc: docRef };

  /* ---------- user, downloads, team shims ---------- */
  var user = {
    can: function () { return Promise.resolve(role === "contributor" || role === "editor" || role === "admin"); },
    canEdit: function () { return Promise.resolve(role === "editor" || role === "admin"); },
    isAdmin: function () { return Promise.resolve(role === "admin"); },
    me: function () { return Promise.resolve(me); }
  };
  var downloads = {
    save: function (o) {
      var b = new Blob([o.data], { type: "text/csv;charset=utf-8" }), a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = o.filename || "download.csv"; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return Promise.resolve();
    }
  };
  var team = {
    list: function () { return sb.from("members").select("email,name,role,active").order("email").then(function (r) { if (r.error) throw err(r.error); return r.data; }); },
    add: function (email, name, r) {
      email = String(email).trim().toLowerCase();
      if (email.split("@")[1] !== DOMAIN) return Promise.reject(new Error("Only @" + DOMAIN + " email addresses can be added."));
      return sb.from("members").insert({ email: email, name: name || "", role: r }).then(function (x) { if (x.error) throw err(x.error); });
    },
    setRole: function (email, r) { return sb.from("members").update({ role: r }).eq("email", email).then(function (x) { if (x.error) throw new Error(x.error.message.indexOf("at least one") >= 0 ? "There must always be at least one Editor." : err(x.error).message); }); },
    remove: function (email) { return sb.from("members").delete().eq("email", email).then(function (x) { if (x.error) throw new Error(x.error.message.indexOf("at least one") >= 0 ? "There must always be at least one Editor." : err(x.error).message); }); }
  };
  /* Activity log: read-only, newest first. The database only lets Editors read it. */
  var audit = {
    list: function (o) {
      o = o || {};
      var q = sb.from("audit_log").select("id,at,actor,action,path").order("at", { ascending: false }).limit(o.limit || 100);
      if (o.before) q = q.lt("at", o.before);
      // Filters run in the database, so they search the whole history.
      if (o.actor != null) q = q.eq("actor", o.actor);   // "" = automatic (server / database admin)
      if (o.kind === "signin") q = q.in("action", ["SIGN_IN", "SIGN_IN_REFUSED"]);
      else if (o.kind === "team") q = q.like("action", "MEMBER_%");
      else if (o.kind) q = q.like("path", o.kind + "/%");
      return q.then(function (r) { if (r.error) throw err(r.error); return r.data; });
    }
  };
  /* Attachments: a private storage bucket; the database rules decide who may read, add or delete. */
  var BUCKET = "attachments";
  var fileErr = function (e) { return /bucket not found/i.test((e && e.message) || "") ? new Error("File storage isn't set up yet (SETUP.md section 12, step A).") : err(e); };
  var files = {
    upload: function (path, file, type) { return sb.storage.from(BUCKET).upload(path, file, { contentType: type || file.type || "application/octet-stream", upsert: false }).then(function (r) { if (r.error) throw fileErr(r.error); }); },
    download: function (path) { return sb.storage.from(BUCKET).download(path).then(function (r) { if (r.error) throw fileErr(r.error); return r.data; }); },
    remove: function (paths) { return sb.storage.from(BUCKET).remove(paths).then(function (r) { if (r.error) throw fileErr(r.error); }); }
  };
  /* Server-side functions (e.g. weekly-overdue). The signed-in user's session is sent automatically. */
  var functions = {
    invoke: function (name, body) {
      return sb.functions.invoke(name, { body: body || {} }).then(function (r) {
        if (!r.error) return r.data;
        var ctx = r.error.context, m = r.error.message || "Something went wrong";
        var read = ctx && typeof ctx.json === "function" ? ctx.json().then(function (j) { return (j && j.error) || m; }, function () { return m; }) : Promise.resolve(m);
        return read.then(function (msg) {
          if (/Failed to send a request|FunctionsFetchError|FunctionsRelayError|not found/i.test(msg)) msg = "Could not reach the email service. Check it is deployed (SETUP.md section 12, step C) and that the PORTAL_URL secret is this site's address.";
          throw new Error(msg);
        });
      });
    }
  };
  window.claude = { use: function (n) { return Promise.resolve({ db: db, user: user, downloads: downloads, team: team, audit: audit, files: files, functions: functions }[n] || null); } };

  /* ---------- idle sign-out + sign-out button ---------- */
  function idleGuard() {
    var lim = (C.IDLE_MINUTES || 60) * 60000;
    function touch() { try { localStorage.setItem("tpp_last", String(Date.now())); } catch (e) { } }
    var last = 0; ["click", "keydown", "pointerdown", "touchstart", "scroll"].forEach(function (ev) { addEventListener(ev, function () { var n = Date.now(); if (n - last > 5000) { last = n; touch(); } }, { passive: true }); });
    touch();
    setInterval(function () { var t = +localStorage.getItem("tpp_last") || Date.now(); if (Date.now() - t > lim) signOut(); }, 30000);
  }
  function addSignOut() {
    var w = document.getElementById("who"); if (!w) return;
    w.textContent = me.name + " · " + role;
    var b = document.createElement("button"); b.id = "signout"; b.textContent = "Sign out"; b.onclick = signOut;
    w.insertAdjacentElement("afterend", b);
  }

  /* ---------- start ---------- */
  function start() {
    if (!C.SUPABASE_URL || /PASTE_/.test(C.SUPABASE_URL + C.SUPABASE_ANON_KEY)) { fatal("Setup not finished: open config.js and paste in your Supabase project URL and anon key."); return; }
    sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    var q = new URLSearchParams(location.search + "&" + location.hash.replace(/^#/, ""));
    var urlErr = q.get("error_description");
    sb.auth.onAuthStateChange(function (ev) { if (ev === "SIGNED_OUT" && role) location.replace("/"); });
    sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (!s) return loginScreen(urlErr ? urlErr.replace(/\+/g, " ") : "");
      var email = String(s.user.email || "").toLowerCase();
      if (email.split("@")[1] !== DOMAIN) return sb.auth.signOut().then(function () { loginScreen("Please use your @" + DOMAIN + " account."); });
      return sb.rpc("my_role").then(function (x) {
        // Note the sign-in in the activity log (refused ones too). Never blocks or fails the sign-in.
        try { sb.rpc("log_sign_in").then(function () { }, function () { }); } catch (e) { }
        if (x.error) return fatal("Could not check your access: " + x.error.message);
        if (!x.data) return noAccess(email);
        role = x.data;
        var md = s.user.user_metadata || {};
        me = { name: (md.full_name || md.name || email.split("@")[0]).trim(), email: email };
        // Clear sign-in leftovers from the address, but keep the page the person was on (e.g. #inv).
        history.replaceState(null, "", location.pathname + (/^#[a-z]+$/.test(location.hash) ? location.hash : ""));
        gate.remove(); idleGuard(); addSignOut(); ready();
      });
    }).catch(function (e) { fatal("Could not start: " + e.message); });
  }
  // Going Back can bring up the browser's saved copy of the sign-in screen. Load it afresh, so someone still signed in goes straight in.
  addEventListener("pageshow", function (e) { if (e.persisted && gate && gate.isConnected) location.reload(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
