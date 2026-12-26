// The real database rules (supabase/*.sql) run in a throwaway in-memory Postgres.
// Never touches the live Supabase project.
const { test, expect } = require("@playwright/test");
const { PGlite } = require("@electric-sql/pglite");
const fs = require("fs"), path = require("path");
const sqlFile = (f) => fs.readFileSync(path.join(__dirname, "..", "supabase", f), "utf8");
const D = "@theprosperingplace.com";
let db;

test.describe.configure({ mode: "default" }); // one database for the file; each test starts from fresh rows
test.beforeAll(async () => {
  db = new PGlite();
  // Stand-ins for the parts Supabase provides.
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('t.jwt', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
    grant usage on schema auth, public to authenticated, anon, service_role; create publication supabase_realtime;`);
  for (const f of ["01_schema.sql", "04_fix_locks_tidy_interval.sql", "07_weekly_email_server_access.sql", "08_super_admin.sql", "09_log_sign_ins.sql"]) await db.exec(sqlFile(f));
  await db.exec(sqlFile("10_xero_sync.sql").split("-- 2. The hourly job")[0]); // the timer needs Supabase's pg_cron
  await db.exec(sqlFile("11_close_delete_gaps.sql"));
  await db.exec(sqlFile("11_close_delete_gaps.sql")); // safe to run twice
  await db.exec(`insert into members(email, name, role) values
    ('admin${D}','A','admin'),('editor${D}','E','editor'),('contributor${D}','C','contributor'),('viewer${D}','V','viewer')`);
});
test.afterAll(async () => { if (db) await db.close(); });
test.beforeEach(async () => {
  await db.exec(`delete from docs; delete from audit_log;
    insert into docs(path, collection, id, data) values
    ('invoices/sent','invoices','sent','{"status":"Sent","rev":1}'),
    ('invoices/draft','invoices','draft','{"status":"Draft","rev":1}'),
    ('settings/main','settings','main','{"acct":"1"}')`);
});

async function as(who, sql) {
  await db.query("select set_config('t.jwt', $1, false)", [JSON.stringify({ email: who + D, sub: "00000000-0000-0000-0000-000000000001" })]);
  await db.exec("set role authenticated");
  try { return (await db.query(sql)).affectedRows; }
  finally { await db.exec("reset role; select set_config('t.jwt', '', false)"); }
}
const status = async (id) => (await db.query("select data->>'status' s from docs where path = $1", ["invoices/" + id])).rows[0]?.s;

for (const who of ["contributor", "editor", "admin"]) {
  test(`${who} can't turn an invoice into a lock`, async () => {
    await expect(as(who, "update docs set path = 'locks/x' where path = 'invoices/sent'")).rejects.toThrow("cannot be moved");
    expect(await status("sent")).toBe("Sent");
  });
}
for (const who of ["contributor", "editor"]) {
  test(`${who} can't set a sent invoice back to Draft, by any save route`, async () => {
    const msg = "Only a Super Admin can set an invoice back to Draft";
    await expect(as(who, `update docs set data = '{"status":"Draft"}' where path = 'invoices/sent'`)).rejects.toThrow(msg);
    await expect(as(who, `select doc_merge('invoices/sent', '{"status":"Draft"}')`)).rejects.toThrow(msg);
    await expect(as(who, `select doc_set('invoices/sent', '{"status":"Draft"}', 1)`)).rejects.toThrow(msg);
    expect(await as(who, "delete from docs where path = 'invoices/sent'")).toBe(0);
    expect(await status("sent")).toBe("Sent");
  });
}
test("normal work still saves: edit a draft, approve it, send it, edit it again", async () => {
  for (const s of ["Draft", "Approved", "Sent", "Disputed", "Sent"]) {
    await as("contributor", `select doc_set('invoices/draft', '{"status":"${s}","rev":1}', 1)`);
    expect(await status("draft")).toBe(s);
  }
  await as("contributor", `insert into docs(path, collection, id, data) values ('invoices/sent','invoices','sent','{"status":"Cancelled"}')
    on conflict (path) do update set path = excluded.path, collection = excluded.collection, id = excluded.id, data = excluded.data`);
  expect(await status("sent")).toBe("Cancelled");
});
test("edit locks still work", async () => {
  await as("contributor", "select doc_acquire('locks/sent', 'tab1', 30000)");
  await as("contributor", "select doc_acquire('locks/sent', 'tab1', 30000)");
  expect(await as("contributor", "delete from docs where path = 'locks/sent'")).toBe(1);
});
test("deleting: Editor drafts only, Super Admin anything, and it is logged", async () => {
  expect(await as("contributor", "delete from docs where path = 'invoices/draft'")).toBe(0);
  expect(await as("editor", "delete from docs where path = 'invoices/draft'")).toBe(1);
  expect(await as("admin", "delete from docs where path = 'invoices/sent'")).toBe(1);
  const log = (await db.query("select actor, path from audit_log where action = 'DELETE' order by id")).rows;
  expect(log).toEqual([{ actor: "editor" + D, path: "invoices/draft" }, { actor: "admin" + D, path: "invoices/sent" }]);
});
test("a Super Admin can set an invoice back to Draft", async () => {
  await as("admin", `select doc_merge('invoices/sent', '{"status":"Draft"}')`);
  expect(await status("sent")).toBe("Draft");
});
