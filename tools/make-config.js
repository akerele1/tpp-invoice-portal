// Builds the site to publish: copies site/ to dist/ and writes dist/config.js from settings
// (SUPABASE_URL, SUPABASE_ANON_KEY). The repo's site/config.js keeps its PASTE_ placeholders.
// Refuses to build if the key looks like a secret/service_role key — those must never reach a browser.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), src = path.join(root, "site"), out = path.join(root, "dist");
const url = (process.env.SUPABASE_URL || "").trim(), key = (process.env.SUPABASE_ANON_KEY || "").trim();
const fail = (m) => { console.error("BUILD STOPPED: " + m); process.exit(1); };
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) fail("SUPABASE_URL is missing or not a Supabase project address.");
if (!key) fail("SUPABASE_ANON_KEY is missing.");
if (/^sb_secret_/.test(key) || /service_role/i.test(key)) fail("That is a SECRET key. Only the publishable (anon) key may be used in the website.");
if (/^eyJ/.test(key)) { try { if (JSON.parse(Buffer.from(key.split(".")[1], "base64").toString()).role !== "anon") fail("That key is not the anon key."); } catch (e) { fail("SUPABASE_ANON_KEY could not be read."); } }
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true, filter: (p) => !/[\\/]supabase[\\/]\.temp/.test(p) });
const cfgPath = path.join(out, "config.js");
let cfg = fs.readFileSync(cfgPath, "utf8");
if (!cfg.includes("PASTE_PROJECT_URL_HERE") || !cfg.includes("PASTE_ANON_PUBLIC_KEY_HERE")) fail("site/config.js should keep its PASTE_ placeholders.");
cfg = cfg.replace("PASTE_PROJECT_URL_HERE", url).replace("PASTE_ANON_PUBLIC_KEY_HERE", key);
fs.writeFileSync(cfgPath, cfg);
console.log("Built dist/ (" + fs.readdirSync(out).length + " items) with config for " + url);
