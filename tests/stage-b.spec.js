// Stage B: attachments on invoices and placements, the weekly overdue email settings,
// and the email report itself (supabase/functions/weekly-overdue/report.js).
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { openApp, nav, expectToast, mockAll, TODAY } = require("./helpers");

const REPORT = path.join(__dirname, "..", "supabase", "functions", "weekly-overdue", "report.js");
const loadReport = () => import(pathToFileURL(REPORT).href);
const DOMAIN = "theprosperingplace.com";

async function openInvoice(page, id) { await nav(page, "Invoices"); await page.locator(`.row[data-i="${id}"]`).click(); await expect(page.locator("#dlg")).toBeVisible(); }
const pick = (page, sel, name, body = "hello", mimeType = "application/pdf") => page.locator(sel).setInputFiles({ name, mimeType, buffer: Buffer.from(body) });
const inv = async (page, id) => (await mockAll(page, "invoices")).find((i) => i.id === id);
const blobs = (page) => page.evaluate(() => window.__mock.blobs());

test.describe("Weekly report (server logic)", () => {
  test("status rules match the portal for every test invoice", async ({ page }) => {
    await openApp(page);
    const fromApp = await page.evaluate(() => S.invoices.map((i) => ({ i, s: st(i) })));
    const { status } = await loadReport();
    expect(fromApp.length).toBeGreaterThan(10);
    for (const { i, s } of fromApp) expect(status(i, TODAY), i.number).toBe(s);
    expect(page.__errors).toEqual([]);
  });

  test("report groups overdue invoices by council and lists disputes, follow-ups and drafts", async () => {
    const { buildReport } = await loadReport();
    const base = { amount: 1000, invoiceDate: "2026-11-01", period: "2026-11", status: "Sent" };
    const invoices = [
      { ...base, id: "a", number: "A1", councilId: "c1", customer: "Alpha <b>", dueDate: "2026-11-01", chases: [{ date: "2026-12-01" }] },
      { ...base, id: "b", number: "B1", councilId: "c2", customer: "Beta", dueDate: "2026-12-20", payments: [{ amount: 250 }] },
      { ...base, id: "c", number: "C1", councilId: "c1", customer: "Gamma", dueDate: "2026-12-30" },
      { ...base, id: "d", number: "D1", councilId: "c2", customer: "Delta", dueDate: "2026-11-01", status: "Disputed", dispute: { reason: "Wrong dates" } },
      { ...base, id: "e", number: "E1", councilId: "c2", customer: "Eps", dueDate: "2026-12-30", followUp: { date: "2026-12-21", note: "Ring finance" } },
      { ...base, id: "f", number: "F1", councilId: "c1", customer: "Phi", dueDate: "2026-11-01", status: "Draft" },
      { ...base, id: "g", number: "G1", councilId: "c1", customer: "Cancelled one", dueDate: "2026-11-01", status: "Cancelled" },
    ];
    const councils = [{ id: "c1", name: "North Council" }, { id: "c2", name: "South Council" }];
    const r = buildReport({ invoices, councils, today: TODAY, portalUrl: "https://portal.example", company: "Test Co" });
    expect(r.counts).toMatchObject({ overdue: 2, overdueTotal: 1750, disputed: 1, followUps: 1, drafts: 1, open: 5, openTotal: 4750 });
    expect(r.subject).toBe("Weekly overdue invoices: 2 overdue (£1,750.00) — 21 Dec 2026");
    expect(r.html).toContain("North Council — £1,000.00");
    expect(r.html).toContain("South Council — £750.00");
    expect(r.html).toContain("Alpha &lt;b&gt;");          // customer names are escaped
    expect(r.html).not.toContain("Alpha <b>");
    expect(r.html).not.toContain("Cancelled one");
    expect(r.html).toContain("https://portal.example");
    expect(r.text).toContain("A1  Alpha <b>  November 2026  due 1 Nov 2026  50 days overdue  £1,000.00  last chased 1 Dec 2026");
    expect(r.text).toContain("B1  Beta  November 2026  due 20 Dec 2026  1 days overdue  £750.00  last chased never");
    expect(r.text).toContain("Disputed (1)");
    expect(r.text).toContain("Ring finance");
    expect(r.text).toContain("Not yet sent (1)");
    // Options switch sections off
    const r2 = buildReport({ invoices, councils, today: TODAY, opts: { drafts: false, followUps: false } });
    expect(r2.counts).toMatchObject({ drafts: 0, followUps: 0 });
    expect(r2.text).not.toContain("Not yet sent");
    expect(r2.text).not.toContain("Follow-ups due");
    // Nothing overdue
    const r3 = buildReport({ invoices: [invoices[2]], councils, today: TODAY });
    expect(r3.subject).toBe("Weekly invoices: nothing overdue — 21 Dec 2026");
    expect(r3.text).toContain("Nothing is overdue this week.");
  });

  test("sends only on the chosen day and UK hour, once a day", async () => {
    const { shouldSend, londonNow } = await loadReport();
    const mon8 = { date: "2026-12-21", day: 1, hour: 8 };
    const w = { enabled: true, day: 1, hour: 8, to: ["a@x.com"] };
    expect(shouldSend(w, mon8, "").send).toBe(true);
    expect(shouldSend({ ...w, enabled: false }, mon8, "").send).toBe(false);
    expect(shouldSend({ ...w, hour: 9 }, mon8, "").send).toBe(false);
    expect(shouldSend({ ...w, day: 2 }, mon8, "").send).toBe(false);
    expect(shouldSend(w, mon8, "2026-12-21").send).toBe(false);
    expect(shouldSend(w, mon8, "2026-12-14").send).toBe(true);
    expect(shouldSend(undefined, mon8, "").send).toBe(false);
    // UK time, winter (GMT) and summer (BST)
    expect(londonNow(new Date("2026-12-21T08:05:00Z"))).toEqual({ date: "2026-12-21", day: 1, hour: 8 });
    expect(londonNow(new Date("2026-07-06T07:05:00Z"))).toEqual({ date: "2026-07-06", day: 1, hour: 8 });
    expect(londonNow(new Date("2026-07-05T23:30:00Z"))).toEqual({ date: "2026-07-06", day: 1, hour: 0 });
  });

  test("only internal addresses on the company domain are used", async () => {
    const { cleanRecipients } = await loadReport();
    expect(cleanRecipients([" Finance@" + DOMAIN, "finance@" + DOMAIN, "someone@council.gov.uk", "bad", "x@" + DOMAIN + ".evil.com", ""], DOMAIN))
      .toEqual(["finance@" + DOMAIN]);
    expect(cleanRecipients(undefined, DOMAIN)).toEqual([]);
  });

  test("the email is packaged so mail programs read £ and — correctly", async () => {
    let nodemailer, simpleParser;
    try { nodemailer = require("nodemailer"); ({ simpleParser } = require("mailparser")); } catch (e) { test.skip(true, "nodemailer/mailparser not installed in tpp-test-tools"); }
    const { buildReport, mailMessage } = await loadReport();
    const r = buildReport({ today: TODAY, councils: [{ id: "c1", name: "Test Borough" }], invoices: [{ id: "a", number: "A1", councilId: "c1", customer: "Alpha", amount: 2435.71, invoiceDate: "2026-11-01", period: "2026-11", dueDate: "2026-11-30", status: "Sent" }] });
    const info = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" }).sendMail(mailMessage({ report: r, test: true, fromName: "TPP Invoice Portal", fromAddress: "sender@example.test", to: ["a@example.test"] }));
    const head = info.message.toString().split("\r\n\r\n")[0];
    expect(head.split("\r\n").every((l) => l.length <= 78)).toBe(true);
    const m = await simpleParser(info.message);
    expect(m.subject).toBe("[TEST] Weekly overdue invoices: 1 overdue (£2,435.71) — 21 Dec 2026");
    expect(m.from.value[0]).toEqual({ name: "TPP Invoice Portal", address: "sender@example.test" });
    expect(m.text).toContain("Overdue: £2,435.71 (1 invoices)");
    expect(m.html).toContain("Test Borough — £2,435.71");
  });

  test("the server function keeps its secrets on the server", async () => {
    const src = fs.readFileSync(path.join(path.dirname(REPORT), "index.ts"), "utf8");
    expect(src).toContain('Deno.env.get');
    expect(src).not.toContain("denomailer");
    expect(src).not.toMatch(/SMTP_PASS\s*[:=]\s*["'][^"']+["']/);
    const site = fs.readdirSync(path.join(__dirname, "..", "site")).filter((f) => /\.(js|html)$/.test(f)).map((f) => fs.readFileSync(path.join(__dirname, "..", "site", f), "utf8")).join("\n");
    expect(site).not.toMatch(/SMTP_PASS|CRON_SECRET|sb_secret_/);
  });
});

test.describe("Attachments", () => {
  test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

  test("attach, download and delete a file on an invoice", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-over");
    await expect(page.locator("#att-inv")).toContainText("None yet.");
    await pick(page, '#dlg input[data-att="inv"]', "Remittance advice.pdf", "%PDF-1.4 test");
    await expectToast(page, "Attached Remittance advice.pdf.");
    await expect(page.locator("#att-inv")).toContainText("Remittance advice.pdf");
    const i = await inv(page, "i-over");
    expect(i.attachments).toHaveLength(1);
    expect(i.attachments[0]).toMatchObject({ name: "Remittance advice.pdf", size: 13, type: "application/pdf" });
    expect(i.attachments[0].path).toMatch(/^invoices\/i-over\/\d+-Remittance_advice\.pdf$/);
    expect(await blobs(page)).toEqual([i.attachments[0].path]);
    expect(i.history.some((h) => /Attached Remittance advice\.pdf/.test(h.t))).toBe(true);

    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('#att-inv [data-a="attget"]').click()]);
    expect(dl.suggestedFilename()).toBe("Remittance advice.pdf");
    expect(fs.readFileSync(await dl.path()).toString()).toBe("%PDF-1.4 test");

    await page.locator('#att-inv [data-a="attdel"]').click();
    await page.locator("#askY").click();
    await expectToast(page, "Deleted Remittance advice.pdf.");
    expect((await inv(page, "i-over")).attachments).toEqual([]);
    expect(await blobs(page)).toEqual([]);
  });

  test("refuses files that are too big or the wrong type", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-over");
    await pick(page, '#dlg input[data-att="inv"]', "run.exe", "MZ", "application/octet-stream");
    await expectToast(page, "That type of file can't be attached");
    await page.locator('#dlg input[data-att="inv"]').setInputFiles({ name: "huge.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
    await expectToast(page, "the limit is 10 MB");
    expect((await inv(page, "i-over")).attachments || []).toEqual([]);
    expect(await blobs(page)).toEqual([]);
  });

  test("contributors can delete only what they attached; viewers can only download", async ({ page }) => {
    const other = { name: "Old.pdf", path: "invoices/i-over/1-Old.pdf", size: 10, at: "2026-12-01", by: "Someone Else", byEmail: "else@example.test" };
    await openApp(page, { role: "contributor", mutate: (s) => { s.invoices.find((i) => i.id === "i-over").attachments = [other]; } });
    await openInvoice(page, "i-over");
    await expect(page.locator('#att-inv [data-a="attdel"]')).toHaveCount(0);
    await pick(page, '#dlg input[data-att="inv"]', "mine.txt", "x", "text/plain");
    await expectToast(page, "Attached mine.txt.");
    await expect(page.locator('#att-inv [data-a="attdel"]')).toHaveCount(1);
    await expect(page.locator('#att-inv .row', { hasText: "mine.txt" }).locator('[data-a="attdel"]')).toHaveCount(1);
  });

  test("viewers see attachments but can't add or delete", async ({ page }) => {
    const f = { name: "Old.pdf", path: "invoices/i-over/1-Old.pdf", size: 10, at: "2026-12-01", by: "Someone Else", byEmail: "test@example.test" };
    await openApp(page, { role: "viewer", mutate: (s) => { s.invoices.find((i) => i.id === "i-over").attachments = [f]; } });
    await openInvoice(page, "i-over");
    await expect(page.locator("#att-inv")).toContainText("Old.pdf");
    await expect(page.locator('#att-inv [data-a="attget"]')).toHaveCount(1);
    await expect(page.locator('#att-inv [data-a="attdel"]')).toHaveCount(0);
    await expect(page.locator('#dlg input[data-att="inv"]')).toHaveCount(0);
  });

  test("Editors can attach files to a placement", async ({ page }) => {
    await openApp(page);
    await nav(page, "Placements");
    await page.locator('.row[data-a="pedit"][data-id="p-js"]').click();
    await expect(page.locator("#att-pl")).toContainText("None yet.");
    await pick(page, 'input[data-att="pl"]', "Referral form.docx", "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    await expectToast(page, "Attached Referral form.docx.");
    await expect(page.locator("#att-pl")).toContainText("Referral form.docx");
    const p = (await mockAll(page, "placements")).find((x) => x.id === "p-js");
    expect(p.attachments[0].path).toMatch(/^placements\/p-js\/\d+-Referral_form\.docx$/);
    await pick(page, 'input[data-att="pl"]', "Council email.msg", "msg", "");
    await expectToast(page, "Attached Council email.msg.");
    expect((await mockAll(page, "placements")).find((x) => x.id === "p-js").attachments[1].type).toBe("application/vnd.ms-outlook");
    await page.locator('#att-pl .row', { hasText: "Council email.msg" }).locator('[data-a="attdel"]').click();
    await page.locator("#askY").click();
    await expectToast(page, "Deleted Council email.msg.");
    await page.locator('#att-pl [data-a="attdel"]').click();
    await page.locator("#askY").click();
    await expectToast(page, "Deleted Referral form.docx.");
    expect((await mockAll(page, "placements")).find((x) => x.id === "p-js").attachments).toEqual([]);
    expect(await blobs(page)).toEqual([]);
  });
});

test.describe("Weekly overdue email settings", () => {
  test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

  test("Editors fill in recipients, day and time, and save", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    await expect(page.locator("#wk")).toBeVisible();
    await expect(page.locator("#wk-st")).toHaveText("No weekly email sent yet.");
    await page.locator("#wk-on").selectOption("1");
    await page.locator("[data-a=wksave]").click();
    await expectToast(page, "Add at least one email address");
    await page.locator("#wk-to").fill("finance@" + DOMAIN + "\nsomeone@council.gov.uk");
    await page.locator("[data-a=wksave]").click();
    await expectToast(page, "only @" + DOMAIN + " addresses are allowed: someone@council.gov.uk");
    await page.locator("#wk-to").fill("Finance@" + DOMAIN + "\n\nmanager@" + DOMAIN + ", finance@" + DOMAIN);
    await page.locator("#wk-day").selectOption("5");
    await page.locator("#wk-hour").selectOption("9");
    await page.locator("#wk-dr").uncheck();
    await page.locator("[data-a=wksave]").click();
    await expectToast(page, "The next email goes on Friday at about 09:05 (UK time).");
    const s = await page.evaluate(() => window.__mock.get("settings/main"));
    expect(s.weekly).toEqual({ enabled: true, to: ["finance@" + DOMAIN, "manager@" + DOMAIN], day: 5, hour: 9, drafts: false, followUps: true });
    // Re-opening Settings shows the saved values
    await nav(page, "Dashboard"); await nav(page, "Settings");
    await expect(page.locator("#wk-day")).toHaveValue("5");
    await expect(page.locator("#wk-hour")).toHaveValue("9");
    await expect(page.locator("#wk-to")).toHaveValue("finance@" + DOMAIN + "\nmanager@" + DOMAIN);
    await expect(page.locator("#wk-dr")).not.toBeChecked();
  });

  test("Send a test now saves first, calls the email service and reports back", async ({ page }) => {
    await openApp(page, { mutate: (s) => { s.settings[0].weekly = { enabled: false, to: [], day: 1, hour: 8 }; } });
    await nav(page, "Settings");
    await page.locator("[data-a=wktest]").click();
    await expectToast(page, "Add at least one email address first.");
    await page.locator("#wk-to").fill("finance@" + DOMAIN);
    await page.locator("[data-a=wktest]").click();
    await expectToast(page, "Test sent to finance@" + DOMAIN);
    expect(await page.evaluate(() => window.__invoked)).toEqual([{ name: "weekly-overdue", body: { test: true } }]);
    expect((await page.evaluate(() => window.__mock.get("settings/main"))).weekly.to).toEqual(["finance@" + DOMAIN]);
    await page.evaluate(() => { window.__FN_FAIL = "The email account isn't set up yet."; });
    await page.locator("[data-a=wktest]").click();
    await expectToast(page, "The test wasn't sent: The email account isn't set up yet.");
  });

  test("shows when the last email and test went", async ({ page }) => {
    await openApp(page, { mutate: (s) => { s.settings.push({ id: "weekly-status",  lastSent: "2026-12-14", lastTo: ["finance@" + DOMAIN], lastCounts: { overdue: 3 }, lastTest: "2026-12-20T10:15:00Z", lastTestTo: ["finance@" + DOMAIN] }); } });
    await nav(page, "Settings");
    await expect(page.locator("#wk-st")).toContainText("Last weekly email: 14 Dec 2026 to finance@" + DOMAIN + " · 3 overdue");
    await expect(page.locator("#wk-st")).toContainText("Last test: 20 Dec 2026");
  });

  test("Contributors don't see the weekly email settings", async ({ page }) => {
    await openApp(page, { role: "contributor" });
    await nav(page, "Settings");
    await expect(page.locator("#wk")).toHaveCount(0);
  });
});
