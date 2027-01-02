# Setting up your Invoice Portal on your own domain

**Result:** `https://invoice.theprosperingplace.com` — hosted on Cloudflare, data in Supabase (London), sign-in only with your company Google account, and only people you list can get in. No Claude account is needed by anyone.

Allow about 60–90 minutes the first time. Do the steps in order. Wherever it says **paste**, copy exactly, with no extra spaces.

> **Be honest about "secure from hackers":** nothing is unhackable. This setup closes the common doors (no passwords to steal, company-only sign-in, an allow-list, database rules that are enforced on the server, security headers, an audit log). Before real children's-services data goes in, have someone independent look it over (section 9).

---

## What's in this package

| File | What it is |
|---|---|
| `site/` | The website itself. You upload this folder to Cloudflare. |
| `site/config.js` | The only file you edit (two values from Supabase). |
| `site/_headers` | Security headers Cloudflare applies automatically. |
| `supabase/01_schema.sql` | Creates the database and all its access rules. |
| `supabase/02_import_councils.sql` | Your 15 real councils from the old version. |
| `supabase/05_attachments.sql` | Stage B: private storage for attached files (section 12). |
| `supabase/06_weekly_email_schedule.sql` | Stage B: the hourly timer for the weekly email (section 12). |
| `supabase/08_super_admin.sql` | Adds the Super Admin role and tightens who can delete invoices (section 13). |
| `supabase/07_weekly_email_server_access.sql` | Stage B: lets the email program read the portal data (section 12, step E). |
| `supabase/functions/weekly-overdue/` | Stage B: the small server program that builds and sends the weekly email. |
| `supabase/10_xero_sync.sql` | Xero part 1: the Xero records and the hourly Xero timer (section 15). |
| `supabase/functions/xero-sync/` | Xero part 1: the server program that sends invoices to Xero. |
| `tests/` | Automated tests (section 11). Not uploaded anywhere. |

---

## 1. Supabase (the database)

1. Go to supabase.com → sign in → **New project**.
2. Name: `prospering-portal`. **Region: West Europe (London)**. Choose a long random database password and store it in your password manager.
3. Wait for the project to finish creating.
4. **SQL Editor → New query**. Open `supabase/01_schema.sql`, paste everything, press **Run**. It should say *Success*.
   * Line near the top: `allowed_domain()` is set to `theprosperingplace.com`. Change it only if your Google Workspace emails use another domain.
5. New query again. Paste this with **your own work email and name**, and Run:
   ```sql
   insert into public.members(email, name, role)
   values ('you@theprosperingplace.com', 'Your Name', 'editor');
   ```
6. New query. Paste `supabase/02_import_councils.sql` and Run (loads your councils).
7. **Project Settings → API**. Copy two things:
   * **Project URL** (looks like `https://abcdxyz.supabase.co`)
   * **anon public** key.
   ⚠️ Never use or share the **service_role** key. It bypasses all protection.
8. Open `site/config.js` in a text editor and paste those two values between the quotes. Save.

## 2. Google sign-in (Google Cloud Console)

You need to be a Google Workspace admin (or ask yours).

1. console.cloud.google.com → create a project called `Prospering Portal`.
2. **APIs & Services → OAuth consent screen**. User type: **Internal** (this means only people in your Workspace can ever sign in). Fill in app name and support email.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
   * **Authorized JavaScript origins:** `https://invoice.theprosperingplace.com`
   * **Authorized redirect URIs:** the callback URL shown in Supabase under **Authentication → Providers → Google** (it looks like `https://abcdxyz.supabase.co/auth/v1/callback`).
4. Copy the **Client ID** and **Client secret**.
5. Back in Supabase: **Authentication → Providers → Google** → switch on, paste Client ID and secret, Save.
6. Supabase: **Authentication → URL Configuration**
   * **Site URL:** `https://invoice.theprosperingplace.com`
   * **Redirect URLs:** add `https://invoice.theprosperingplace.com/`
7. Supabase: **Authentication → Providers**: switch **Email** *off* (so nobody can sign up with a password), and make sure no other providers are on.

## 3. Require 2-step verification for everyone

Google Workspace admin console → **Security → Authentication → 2-step verification** → turn on and **enforce** for your organisation. Prefer security keys/passkeys for the Editors. This is what replaces passwords and codes in the portal: the portal trusts Google's login, which now includes the second step.

## 4. Cloudflare Pages (the hosting)

1. dash.cloudflare.com → **Workers & Pages → Create → Pages → Upload assets**.
2. Project name `prospering-portal`. Upload the **contents of the `site` folder** (index.html, app.js, backend.js, config.js, `_headers`, and the `vendor` folder — it now includes `jspdf.umd.min.js` for PDF downloads and `exceljs.min.js` for the Excel import). Deploy.
3. Open the project → **Custom domains → Set up a custom domain** → `invoice.theprosperingplace.com`.
   * If your domain's DNS is on Cloudflare, it is added for you.
   * If DNS is elsewhere (e.g. your registrar), Cloudflare shows a **CNAME** record: add it at your DNS provider (name `invoice`, target `prospering-portal.pages.dev`).
4. Wait for the certificate (usually minutes). Visit the address — you should see the sign-in screen.
5. In Cloudflare: **turn on 2-step verification on your Cloudflare login**, and the same on Supabase and Google Cloud. These three admin accounts are now the keys to your system.

## 5. First sign-in and adding your team

1. Visit `https://invoice.theprosperingplace.com` → **Sign in with Google** with the email you added in step 1.5.
2. **Settings** → *Who has access*: add colleagues by work email and choose a role:
   * **Viewer** — look only. **Contributor** — raise/edit invoices and payments. **Editor** — also councils, placements, bank details and this list.
   * Keep Editors to two or three people. The portal won't let you remove the last Editor.
3. **Settings → Company & bank details**: check and Save. (Nothing was saved in the old version, so the form shows defaults.)
4. Check **Councils** (15 were imported). Placements and invoices start empty: the old version only held test data, which was deliberately not copied.

## 6. Security checklist (tick each)

- [ ] Google OAuth consent screen is **Internal**
- [ ] 2-step verification enforced in Google Workspace
- [ ] Supabase **Email** sign-in is switched off
- [ ] Only Editors who need it exist; everyone else Viewer/Contributor
- [ ] 2-step verification on your Supabase, Cloudflare and Google admin logins
- [ ] `service_role` key is **not** in any file you uploaded (search `config.js`)
- [ ] The old Claude-hosted portal is deleted or locked (section 8)
- [ ] You've looked at Supabase **Table Editor → audit_log** (Editors can also read it in the portal's database) and it shows what you expect
- [ ] Backups: check your Supabase plan's backup/restore options, and export the data monthly as an extra copy

## 7. Xero

The website never talks to Xero directly, and **Xero credentials must never go in these files** (anyone can read them in a browser). Invoices go to Xero from a server program on Supabase (`xero-sync`), with its secrets kept in Supabase. Setting it up: section 15.

## 8. Close down the old Claude-hosted copy

Once this works, delete the Claude-hosted portal. It currently still has a few outside people invited and holds test data. Check who it's shared with first, then remove access or delete it.

## 9. Data protection (UK GDPR) — please read

The portal holds information about people supported through children's services. That is personal data, probably including special-category data.

* Register/confirm with the **ICO** and update your privacy notice to name the portal.
* Supabase and Cloudflare are processors: accept their data-processing terms in each dashboard.
* Keep personal detail in the portal to the minimum (initials/references, not full names, where you can).
* Have an independent person (or an IT/security contractor) do a short review before real data goes in. Show them this package.
* Decide who may see what, and how a leaver is removed (Settings → Remove, same day).
* If you ever suspect a breach: remove the person in Settings, then in Supabase **Authentication → Users** delete the user, and report to the ICO within 72 hours if personal data was affected.

## 10. Updating the site later

Website changes go live through GitHub (repository `akerele1/tpp-invoice-portal`, private):

1. A change is made on a separate branch and opened as a **pull request** on GitHub.
2. GitHub runs all the end-to-end tests on it (green tick = passed, red cross = don't merge).
3. **Merging** the pull request into `main` is the approval: GitHub runs the tests again, builds the
   site (`tools/make-config.js` fills in `config.js` from the repository variables) and publishes it to
   the Cloudflare Pages project. Takes a few minutes; progress is on the repository's **Actions** tab.
4. To undo a bad release: Cloudflare → the Pages project → **Deployments** → pick the previous one →
   **Rollback**.

Settings it relies on (GitHub → Settings → Secrets and variables → Actions):
variables `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable key), `CF_PAGES_PROJECT`; secrets
`CLOUDFLARE_API_TOKEN` (Cloudflare Pages: Edit only, renew yearly) and `CLOUDFLARE_ACCOUNT_ID`.

Database changes (new SQL files in `supabase/`) and the email function are **not** published
automatically: they are run separately, with an explanation first.

## 11. Automated tests (run before every upload)

The `tests` folder holds an end-to-end test suite (114 checks) that drives the app in a real Chrome browser: downloading invoice PDFs, the How to use guide, the colour theme, raising single and monthly invoices, service periods, issue and due dates, billing in advance, double-billing protection, invoice statuses, payments, deleting drafts, cancelling, and Viewer / Contributor / Editor permissions, attachments, the weekly email settings and the weekly email's contents.

* It uses a **pretend in-memory database** (`tests/mock-backend.js`) — your real Supabase data is never read or changed, and no sign-in is needed. "Today" is fixed at 21 Dec 2026 so date rules give the same answer every run.
* Run it from PowerShell:
  `powershell -ExecutionPolicy Bypass -File "G:\My Drive\TPP Invoice Portal\tests\run-tests.ps1"`
  Add a word to run only some tests, e.g. `... run-tests.ps1 batch`.
* The first run installs Playwright into `C:\Users\<you>\tpp-test-tools` (kept **outside Google Drive**). Results and screenshots of any failures go to `tpp-test-tools\results`.
* All tests passing = safe to upload. If any fail, don't upload — the list says which behaviour broke.
* The main database rules are tested in a throwaway database on your computer (`tests/db-rules.spec.js`).
* Not covered: the live Supabase project itself, the attachment storage rules and Google sign-in (that needs a separate test Supabase project).

## 12. Stage B: attachments and the weekly overdue email

Do these once, in order. Nothing here changes your existing data. Allow about 30 minutes.
The new website files (attachments, Settings → Weekly overdue email) are in `site/` as usual: upload it as in section 10. Until steps A–E are done, those parts show a friendly "not set up yet" message instead of working.

### A. Storage for attachments (5 min)
1. Supabase → **SQL Editor → New query**. Paste all of `supabase/05_attachments.sql` → **Run** → *Success*.
2. Check: **Storage** now shows a bucket called `attachments`, marked **Private**.
   *What it does:* makes a private file store. The rules inside mean only signed-in portal members can open files; Contributors can add files to invoices; only Editors can add files to placements; people can delete their own uploads, and Editors can delete any. 10 MB per file, document and picture types only.

### B. The mailbox that sends the email (10 min)
The email is sent from one of your Google Workspace mailboxes. A shared one such as `invoices@theprosperingplace.com` is best.
1. Sign in to Google as that mailbox. **2-Step Verification must be on** for it.
2. Go to **myaccount.google.com/apppasswords**. Name it `Invoice portal` → **Create**. Google shows a 16-letter password **once**. Keep that tab open for step D. Don't email it or paste it into any file.
   * If the page says app passwords aren't available, 2-Step Verification is off for that mailbox, or your Workspace admin has blocked it.
   * To stop the email at any time, delete this app password. Nothing else is affected.

### C. Put the email program on Supabase (5 min)
**Option 1, in the browser (easiest):**
1. Supabase → **Edge Functions → Deploy a new function → Via Editor**.
2. Name it exactly `weekly-overdue`.
3. Replace the sample code with everything in `supabase/functions/weekly-overdue/index.ts`.
4. Add a second file named exactly `report.js` (the **+** / Add file button) and paste everything from `supabase/functions/weekly-overdue/report.js`.
5. **Deploy**.
6. Open the function → **Details / Settings** → turn **Verify JWT** (Enforce JWT verification) **off** → Save. The function does its own, stricter check: only an Editor or the timer may run it.

**Option 2, with the command line:** in PowerShell, from the `TPP Invoice Portal` folder:
`npx supabase login` (a browser window opens, so you sign in yourself), then
`npx supabase functions deploy weekly-overdue --no-verify-jwt --project-ref YOUR-PROJECT-REF`
(add `--use-api` if it mentions Docker).

### D. The function's secrets (5 min)
Supabase → **Edge Functions → Secrets** (or Project Settings → Edge Functions). Add each **name** and **value**:

| Name | Value |
|---|---|
| `SMTP_USER` | the sending mailbox, e.g. `invoices@theprosperingplace.com` |
| `SMTP_PASS` | the 16-letter app password from step B (spaces don't matter) |
| `ALLOWED_DOMAIN` | `theprosperingplace.com`. Email will never go to any other domain. |
| `PORTAL_URL` | `https://invoice.theprosperingplace.com` |
| `CRON_SECRET` | a long random text. Make one in PowerShell: `[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")`. Keep it for step E. |
| `MAIL_FROM_NAME` | optional, e.g. `TPP Invoice Portal` |

These live only on Supabase's server. They are never in the website, `config.js` or these files.

### E. The weekly timer (5 min)
1. Open `supabase/06_weekly_email_schedule.sql` in Notepad. **Don't save your changes into the file.** Copy it all into Supabase **SQL Editor → New query**, then replace in the query:
   * `YOUR-PROJECT-REF`: the part of your Project URL before `.supabase.co`.
   * `PASTE-CRON-SECRET`: the same CRON_SECRET as step D.
2. **Run** → *Success*.
3. New query: paste all of `supabase/07_weekly_email_server_access.sql` → **Run**. (Newer Supabase projects need this so the email program can read the portal's settings and members list. Without it a test fails with *Only Editors can send a test email*.)
   *What it does:* every hour at 5 past, the database asks the function "is it time?". The function sends only on the day and hour chosen in Settings, only if it's switched on, and only once that day. The secret is stored encrypted in Supabase Vault.

### F. Fill in the details yourself (2 min)
1. In the portal: **Settings → Weekly overdue email** (Editors only).
2. Switch it **On**, choose the day and time (UK time) and add the people, one company address per line.
3. **Save**, then **Send a test now**. A `[TEST]` email should arrive within a minute (check spam the first time).
4. The card then shows when the last test and the last weekly email went.

**If the test fails,** the message says why. Common ones: *email account isn't set up* (step D), *Only Editors* (your role), *could not be sent: … Username and Password not accepted* (wrong app password or wrong SMTP_USER), *isn't switched on yet* (step C not done).
**To check the timer later:** SQL Editor → `select status, start_time, return_message from cron.job_run_details order by start_time desc limit 10;`
**To stop the weekly email:** switch it Off in Settings. To remove it completely, also run `select cron.unschedule('tpp-weekly-overdue');`.

**Backups and attachments:** the "Download full backup" file holds the attachment *list*, not the files themselves. The files stay in Supabase Storage.

## 13. Super Admin role

Run `supabase/08_super_admin.sql` once in the SQL Editor. Then make yourself Super Admin (your own email):
```sql
update public.members set role = 'admin' where email = 'you@theprosperingplace.com';
```
* **Super Admin** can delete anything: sent or paid invoices, and councils or placements together with their invoices. Every delete asks for confirmation, and deletions stay in the Activity log, which nobody can edit.
* Only a Super Admin can make, change or remove a Super Admin. There must always be at least one.
* **Editor** is unchanged: can delete Drafts only. The database now enforces this too (before, it relied on the screens).

## 14. Sign-ins in the Activity log (migration 09)

Run `supabase/09_log_sign_ins.sql` once (SQL Editor, or the Supabase CLI). It adds `log_sign_in()`,
which the portal calls when someone opens it after signing in. The Activity log then shows
**Signed in** (team members) and **Sign-in refused — not on the team** (company addresses without
access), at most once per person per 30 minutes. Until it is run, the portal works as before and
simply doesn't record sign-ins.

## 15. Xero part 1: sending invoices to Xero

**What it does.** When Settings → **Xero connection** is On, every invoice dated on or after the start
date (1 Jan 2027) goes to Xero as soon as it's Approved or Sent: same number, the council as the contact,
account 200 Sales, No VAT, as an *Awaiting payment* invoice. Editing it in the portal updates Xero;
cancelling it voids it in Xero. Drafts never go. Invoices dated before the start date go in once, with the
**Xero opening balance** file. The portal asks the server to send straight after each change, and the
server also checks every hour (20 past). Each invoice shows **✓ in Xero**, or why Xero refused it, with
**Try again**. Payments come back with part 2 (section 17).

**Cost.** Xero charges a monthly fee for a Custom Connection. Supabase: nothing extra (about 24 runs a day).

**A. Create the Custom Connection in Xero** (you, as a Xero admin)
1. Go to developer.xero.com → sign in → **New app**. App name: `TPP Invoice Portal`.
2. *Who will use the app?* **Just my organisation**. *What are you building?* **Workflow automation,
   data syncs or AI tools** (auth type: client credentials). Not "Web apps, portals…": that one needs
   someone to sign in to Xero again now and then.
3. *Scopes* — tick: invoices (read and write), contacts (read and write), settings (read),
   and payments (read, for part 2). Names look like `accounting.invoices`, `accounting.contacts`,
   `accounting.settings.read`, `accounting.payments.read`.
4. *Authorised user*: a Xero user with admin (Adviser) rights in The Prospering Place. Best a company
   address: if it isn't a Xero user yet, invite it first in Xero → Settings → Users (role Adviser).
   That person gets an email → chooses The Prospering Place → **Allow**. Buy the plan when Xero asks.
5. In the app's page, copy the **Client ID**, then generate a **Client secret** and copy it.
   Don't email or paste these anywhere except step B. Whoever owns the developer login owns the app
   (can see and regenerate the secret) — keep it a trusted, ideally company, login.

**B. Put the two values in Supabase** (you type them; never into these files)
Supabase → Edge Functions → **Secrets** → add `XERO_CLIENT_ID` and `XERO_CLIENT_SECRET`.
`CRON_SECRET`, `ALLOWED_DOMAIN` and `PORTAL_URL` are already there from the weekly email.

**C. Deploy the program:** `npx supabase functions deploy xero-sync --no-verify-jwt --remote=<your ref>`.
(`--no-verify-jwt` because the hourly timer calls it with its own secret; the program itself checks every caller.)

**D. Run `supabase/10_xero_sync.sql` once.** It adds the Xero records (only the server can write them)
and the hourly timer, which reuses the weekly email's secret from the Vault.

**E. Test, then switch on.** Settings → Xero connection → **Test connection** should say
"Connected to The Prospering Place · account 200 – Sales". Leave it **Off** until the opening balance
file is imported into Xero (end of December), then set start date 1 Jan 2027 → **On** → Save.

**To stop it:** set it to Off (nothing more goes to Xero). To remove the timer: `select cron.unschedule('tpp-xero-sync');`

## 16. Closing two gaps in the delete rules (migration 11)

Run `supabase/11_close_delete_gaps.sql` once in the SQL Editor. It changes no existing data.
* A record can no longer be moved or renamed. Before, a Contributor with technical knowledge could turn an
  invoice into an edit lock and delete it without the Activity log showing it.
* Only a Super Admin can set an invoice back to Draft. Before, an Editor could do that to a sent invoice and
  then delete it as a Draft.

## 17. Xero part 2: payments come back to the portal

**What it does.** When **Bring payments back** is On, every hour the server reads the customer payments that
were matched to the bank in Xero and adds them to the same invoices in the portal, including the
opening-balance invoices (found by invoice number). Only payments dated from the start date count.
* Each one carries Xero's payment ID, so it can't be added twice. One typed in by hand for the same amount is linked.
* A payment that would take an invoice over its total, or has no matching invoice, is listed to check, not added.
* If a match is undone in Xero, the payment is taken off here (one typed in by hand is left, with a note).
* It never changes anything in Xero. Credits, overpayments and prepayments applied in Xero don't come across.

**Set it up** (no database change is needed):
1. Merge the website release.
2. Deploy the program again: `npx supabase functions deploy xero-sync --no-verify-jwt --remote=<your ref>`.
3. Settings → Xero connection → **Preview payments**. Nothing is changed. If Xero won't allow it, give the
   connection permission to read payments (`accounting.payments.read`) in the Xero developer page and authorise it again.
4. If the preview looks right: **Bring payments back** → On → **Save**.

**To stop it:** set it to Off. Payments already brought back stay.

## What changed from the Claude version

* Sign-in is Google only (no passwords, one-time links or codes — Google's 2-step handles that).
* The Excel-tracker import is back (Settings → Import from Excel tracker, Editors only). Its library is now stored inside the site (`site/vendor/`), so nothing is loaded from outside.
* The "load example data" button is removed so test rows can't reach your live data.
* Everything else (invoices, Xero-style layout, edit lock, version check, data checks, totals by council) is as before.

**Not verified:** this package was tested against a simulated database in a browser, not your real Supabase, Google or Cloudflare accounts. The first sign-in is the real test — tell me exactly what you see if anything differs.
