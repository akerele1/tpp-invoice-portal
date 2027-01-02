// Xero sync, part 2: payments matched in Xero come back to the portal
// (supabase/functions/xero-sync/payments.js) and the portal screens around it.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { openApp, nav, expectToast, mockAll } = require("./helpers");

const DIR = path.join(__dirname, "..", "supabase", "functions", "xero-sync");
const load = () => import(pathToFileURL(path.join(DIR, "payments.js")).href);
const CFG = { on: true, pay: true, start: "2027-01-01", account: "200", tax: "NONE" };
const TODAY = "2027-01-20";
const ms = (d) => "/Date(" + Date.parse(d + "T00:00:00Z") + "+0000)/";
const pay = (id, number, amount, date = "2027-01-10", o = {}) => ({ PaymentID: id, Date: ms(date), Amount: amount, Status: "AUTHORISED", PaymentType: "ACCRECPAYMENT", IsReconciled: true, Reference: "", Invoice: { InvoiceID: "x-" + number, InvoiceNumber: number, Type: "ACCREC" }, ...o });
const inv = (number, o = {}) => ({ id: "i-" + number, number, councilId: "c1", status: "Sent", invoiceDate: "2026-12-01", amount: 1000, payments: [], adjustments: [], history: [], rev: 2, ...o });

// A pretend Xero and a pretend database with the same "only if nobody saved it meanwhile" rule.
function world(invoices, payments, { states = {}, single = {}, status } = {}) {
  const store = Object.fromEntries(invoices.map((i) => [i.id, structuredClone(i)])), calls = [];
  const xero = async (method, p) => {
    calls.push(method + " " + p);
    if (status) return { ok: false, status, json: null, text: "" };
    const one = /^\/Payments\/(.+)$/.exec(p);
    if (one) { const x = single[one[1]]; return x ? { ok: true, status: 200, json: { Payments: [x] } } : { ok: false, status: 404, json: null, text: "" }; }
    const n = +/[?&]page=(\d+)/.exec(p)[1], sz = +/pageSize=(\d+)/.exec(p)[1];
    return { ok: true, status: 200, json: { Payments: payments.slice((n - 1) * sz, n * sz) } };
  };
  const saveInvoice = async (i, rev) => { if (store[i.id].rev !== rev) return false; store[i.id] = { ...i, rev: rev + 1 }; return true; };
  const run = async (dry = false, read) => (await load()).pullPayments({ xero, invoices: read || Object.values(structuredClone(store)), states, cfg: CFG, saveInvoice, today: TODAY, dry });
  return { store, run, calls };
}

test.describe("Payments from Xero (server logic)", () => {
  test("adds a matched payment once, however often it runs, and only reads from Xero", async () => {
    const w = world([inv("AB1")], [pay("p1", "AB1", 400)]);
    expect((await w.run()).counts).toMatchObject({ added: 1, problems: 0 });
    expect(w.store["i-AB1"].payments).toEqual([{ date: "2027-01-10", amount: 400, ref: "Xero", xid: "p1", src: "xero" }]);
    expect(w.store["i-AB1"].history.at(-1)).toEqual({ d: TODAY, t: "Bank payment £400.00 from Xero, banked 10/01/2027" });
    expect((await w.run()).counts).toMatchObject({ added: 0, linked: 0, removed: 0 });
    expect(w.store["i-AB1"].payments).toHaveLength(1);
    expect(w.store["i-AB1"].rev).toBe(3);
    expect(w.calls.every((c) => c.startsWith("GET "))).toBe(true);
  });

  test("finds the invoice by Xero ID first, and opening-balance invoices by number", async () => {
    const w = world([inv("NEW1", { invoiceDate: "2027-01-02" }), inv("#NS190753")], [pay("p1", "renamed", 100, "2027-01-10", { Invoice: { InvoiceID: "xx", InvoiceNumber: "other", Type: "ACCREC" } }), pay("p2", "#ns190753 ", 1000)], { states: { "i-NEW1": { xeroId: "xx" } } });
    expect((await w.run()).counts).toMatchObject({ added: 2, problems: 0 });
    expect(w.store["i-NEW1"].payments[0].xid).toBe("p1");
    expect(w.store["i-#NS190753"].payments[0].xid).toBe("p2");
  });

  test("a payment already typed in by hand is linked, not counted twice", async () => {
    const hand = { date: "2027-01-08", amount: 1000, ref: "BACS" };
    const w = world([inv("AB1", { payments: [hand] })], [pay("p1", "AB1", 1000)]);
    expect((await w.run()).counts).toMatchObject({ added: 0, linked: 1 });
    expect(w.store["i-AB1"].payments).toEqual([{ ...hand, xid: "p1" }]);
    // two equal part payments, one typed in: one is linked, the other added
    const v = world([inv("AB2", { payments: [{ date: "2027-01-08", amount: 500, ref: "" }] })], [pay("a", "AB2", 500, "2027-01-08"), pay("b", "AB2", 500, "2027-01-15")]);
    expect((await v.run()).counts).toMatchObject({ added: 1, linked: 1, problems: 0 });
    expect(v.store["i-AB2"].payments.map((p) => p.xid)).toEqual(["a", "b"]);
  });

  test("never takes an invoice over its total: lists it to check instead", async () => {
    const w = world([inv("AB1", { payments: [{ date: "2027-01-08", amount: 600, ref: "" }], adjustments: [{ date: "2027-01-08", amount: 100 }] })], [pay("p1", "AB1", 500)]);
    const r = await w.run();
    expect(r.counts).toMatchObject({ added: 0, problems: 1 });
    expect(r.problems[0]).toMatchObject({ number: "AB1", id: "i-AB1", amount: 500 });
    expect(r.problems[0].why).toContain("£300.00");
    expect(w.store["i-AB1"].rev).toBe(2); // untouched
  });

  test("lists payments with no clear home: missing, cancelled, draft or repeated numbers", async () => {
    const w = world([inv("C1", { status: "Cancelled" }), inv("D1", { status: "Draft" }), inv("T1"), inv("T1", { id: "i-T1b" })], ["NONE", "C1", "D1", "T1"].map((n, k) => pay("p" + k, n, 100)));
    const r = await w.run();
    expect(r.counts).toMatchObject({ added: 0, problems: 4 });
    expect(r.problems.map((p) => p.why).join(" ")).toMatch(/isn't in the portal.*cancelled.*Draft.*More than one/);
  });

  test("ignores supplier payments, refunds, unmatched payments and money from before the start date", async () => {
    const w = world([inv("AB1")], [
      pay("bill", "AB1", 100, "2027-01-10", { PaymentType: "ACCPAYPAYMENT" }), pay("refund", "AB1", 100, "2027-01-10", { PaymentType: "ARCREDITPAYMENT" }),
      pay("del", "AB1", 100, "2027-01-10", { Status: "DELETED" }), pay("unrec", "AB1", 100, "2027-01-10", { IsReconciled: false }), pay("old", "AB1", 100, "2026-12-31"),
    ]);
    expect((await w.run()).counts).toMatchObject({ added: 0, problems: 0, unmatched: 1 });
  });

  test("a match undone in Xero is taken off; one typed in by hand stays, with a note", async () => {
    const w = world([inv("AB1", { payments: [{ date: "2027-01-10", amount: 400, ref: "Xero", xid: "p1", src: "xero" }, { date: "2027-01-09", amount: 50, ref: "BACS", xid: "p2" }] })], [], { single: { p1: { PaymentID: "p1", Status: "DELETED" }, p2: { PaymentID: "p2", Status: "DELETED" } } });
    expect((await w.run()).counts).toMatchObject({ removed: 2 });
    expect(w.store["i-AB1"].payments).toEqual([{ date: "2027-01-09", amount: 50, ref: "BACS" }]);
    expect(w.store["i-AB1"].history.map((h) => h.t).join(" ")).toMatch(/£400.00 taken off.*£50.00 was removed in Xero.*left/);
  });

  test("a payment Xero simply doesn't show is left alone and listed, never removed", async () => {
    const w = world([inv("AB1", { payments: [{ date: "2027-01-10", amount: 400, ref: "Xero", xid: "p1", src: "xero" }] })], []);
    expect((await w.run()).counts).toMatchObject({ removed: 0, problems: 1 });
    expect(w.store["i-AB1"].payments).toHaveLength(1);
  });

  test("if someone saves the invoice in the meantime nothing is overwritten; the next run adds it", async () => {
    const w = world([inv("AB1")], [pay("p1", "AB1", 400)]);
    const stale = Object.values(structuredClone(w.store));
    w.store["i-AB1"] = { ...w.store["i-AB1"], notes: "typed meanwhile", rev: 3 };
    expect((await w.run(false, stale)).counts).toMatchObject({ added: 0, busy: 1 });
    expect(w.store["i-AB1"]).toMatchObject({ notes: "typed meanwhile", payments: [], rev: 3 });
    expect((await w.run()).counts).toMatchObject({ added: 1, busy: 0 });
  });

  test("the preview says what would happen and changes nothing", async () => {
    const w = world([inv("AB1"), inv("AB2", { payments: [{ date: "2027-01-08", amount: 1000, ref: "" }] })], [pay("p1", "AB1", 400), pay("p2", "AB2", 1000), pay("p3", "GONE", 5)]);
    const before = structuredClone(w.store), r = await w.run(true);
    expect(r.preview.map((p) => [p.kind, p.number, p.amount]).sort()).toEqual([["add", "AB1", 400], ["link", "AB2", 1000]]);
    expect(r.problems).toHaveLength(1);
    expect(w.store).toEqual(before);
  });

  test("an Approved invoice that gets paid is marked sent", async () => {
    const w = world([inv("AB1", { status: "Approved" })], [pay("p1", "AB1", 1000)]);
    await w.run();
    expect(w.store["i-AB1"].status).toBe("Sent");
    expect(w.store["i-AB1"].history.at(-1).t).toContain("Marked sent");
  });

  test("reads every page, and explains a missing permission", async () => {
    const many = Array.from({ length: 230 }, (_, k) => inv("M" + k));
    const w = world(many, many.map((i, k) => pay("p" + k, i.number, 10)));
    expect((await w.run()).counts.added).toBe(230);
    expect(w.calls).toHaveLength(3);
    await expect(world([inv("AB1")], [], { status: 403 }).run()).rejects.toThrow(/allowed to read payments/);
  });

  test("the server saves with the version check, and a preview can't save", async () => {
    const src = fs.readFileSync(path.join(DIR, "index.ts"), "utf8");
    expect(src).toContain('q.eq("data->>rev", String(oldRev))');
    expect(src).toContain("payments(await xeroToken(), true)");
    expect(src).toContain('cfg.pay && (mode === "cron" || body.payments)');
  });
});

const setup = (o = {}, status) => (s) => { s.settings[0].xero = { on: true, start: "2026-12-01", account: "200", tax: "NONE", ...o }; if (status) s.settings.push({ id: "xero-status", ...status }); };
const calls = (page) => page.evaluate(() => window.__invoked.filter((c) => c.name === "xero-sync").map((c) => c.body));

test.describe("Payments from Xero (portal)", () => {
  test("preview, then switch on with a confirmation", async ({ page }) => {
    await openApp(page, { mutate: setup() });
    await nav(page, "Settings");
    const card = page.locator("#xs");
    await expect(card.locator("#xs-pay")).toHaveValue("0");
    await expect(card.locator('[data-a="xpay"]')).toBeDisabled();
    await page.evaluate(() => { window.__XPAY = { ok: true, counts: { unmatched: 2 }, preview: [{ kind: "add", id: "i-sent", number: "SE001", amount: 1000, date: "2026-12-20" }, { kind: "link", id: "i-part", number: "PP001", amount: 400, date: "2026-12-15" }], problems: [{ number: "ZZ9<b>", amount: 5, date: "2026-12-19", why: "This invoice isn't in the portal." }] }; });
    await card.locator('[data-a="xpv"]').click();
    const pv = page.locator("#xs-pv");
    await expect(pv).toContainText("Nothing has been changed");
    await expect(pv).toContainText("Added to the invoice");
    await expect(pv).toContainText("linked, not added again");
    await expect(pv).toContainText("ZZ9<b>"); // shown as text
    await expect(pv).toContainText("2 payments are recorded in Xero but not matched");
    expect((await calls(page)).at(-1)).toEqual({ previewPayments: true });
    await card.locator("#xs-pay").selectOption("1");
    await card.locator('[data-a="xsave"]').click();
    await expect(page.locator("#ask")).toContainText("Bring payments back from Xero?");
    await page.locator("#askY").click();
    await expectToast(page, "payments come back every hour");
    expect((await mockAll(page, "settings")).find((x) => x.id === "main").xero).toMatchObject({ on: true, pay: true, start: "2026-12-01" });
    await page.evaluate(() => { window.__XPAY = { ok: true, payments: { added: 1, linked: 1 } }; });
    await page.locator('#xs [data-a="xpay"]').click();
    await expectToast(page, "1 added, 1 already here and linked");
    expect(page.__errors).toEqual([]);
  });

  test("can't be on while sending is off", async ({ page }) => {
    await openApp(page, { mutate: setup({ on: false }) });
    await nav(page, "Settings");
    await page.locator("#xs-pay").selectOption("1");
    await page.locator('#xs [data-a="xsave"]').click();
    await expectToast(page, "only come back while sending");
    expect((await mockAll(page, "settings")).find((x) => x.id === "main").xero.pay).toBeUndefined();
  });

  const st = { payRun: "2026-12-21T09:20:00Z", payCounts: { added: 2, problems: 1 }, payProblems: [{ id: "i-sent", number: "SE001", amount: 1500, date: "2026-12-20", why: "Adding £1,500.00 would be more than the £1,000.00 the portal says is owed." }] };
  test("payments to check show on the Dashboard and in Settings, and open the invoice", async ({ page }) => {
    await openApp(page, { mutate: setup({ pay: true }, st) });
    await expect(page.locator("#main")).toContainText("1 payment from Xero needs checking");
    await page.locator('#main [data-v="settings"]').click();
    await expect(page.locator("#xs-pp")).toContainText("2 added, 1 to check");
    await page.locator('#xs-pp [data-a="xopen"]').click();
    await expect(page.locator("#dlg")).toContainText("SE001");
    expect(page.__errors).toEqual([]);
  });

  test("Contributors don't see that notice, but are told payments arrive by themselves", async ({ page }) => {
    await openApp(page, { role: "contributor", mutate: setup({ pay: true }, st) });
    await nav(page, "Invoices");
    await page.locator('.row[data-i="i-sent"]').click();
    await page.locator('#dlg [data-a="pay"]').click();
    await expect(page.locator("#form")).toContainText("arrive here by themselves");
    await page.locator('#dlg [data-a="x"]').click();
    await nav(page, "Dashboard");
    await expect(page.locator("#main")).not.toContainText("from Xero needs checking");
  });
});
