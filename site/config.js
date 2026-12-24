// Settings for the portal. These values are NOT secret:
// the "anon" key is meant to be public – the database rules (01_schema.sql) are what protect your data.
// NEVER paste the "service_role" key here.
//
// IMPORTANT: Keep PASTE_ placeholders in this file (the repo copy).
// Only paste real values into the copy you upload to Cloudflare — never this file.
window.APP_CONFIG = {
  SUPABASE_URL: "PASTE_PROJECT_URL_HERE",        // e.g. https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: "PASTE_ANON_PUBLIC_KEY_HERE",
  ALLOWED_DOMAIN: "theprosperingplace.com",    // only Google accounts on this domain can sign in
  IDLE_MINUTES: 60                               // automatic sign-out after this many idle minutes
};
