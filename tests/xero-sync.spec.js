// Xero sync, part 1: the server logic that turns invoices into Xero invoices
// (supabase/functions/xero-sync/xero.js) and the portal screens around it.
const { test, expect } = require("@playwright/test");
const path = require("path");
const { pathToFileURL } = require("url");
const { openApp, nav, expectToast, mockAll } = require("./helpers");

const XJS = path.join(__dirname, "..", "supabase", "functions", "xero-sync", "xero.js");
const load = () => import(pathToFileURL(XJS).href);
const ON = { on: true, start: "2026-12-01", account: "200", tax: "NONE" };
const councils = [{ id: "c1", name: "North Council" }];
const base = { councilId: "c1", customer: "A B", po: "PO-1", invoiceDate: "2026-12-05", dueDate: "2026-12-20", amount: 1000, lines: [{ d: "Support", amount: 1000, mode: "fixed" }] };

test.describe("Xero sync (server logic)", () => {
  test("settings default to off, 1 Jan 2027, account 200, No VAT", async () => {
    const { cfgOf } = await load();
    expect(cfgOf({})).toEqual({ on: false, start: "2027-01-01", account: "200", tax: "NONE", pay: false });
    expect(cfgOf({ xero: { on: "yes", start: "bad" } })).toMatchObject({ on: false, start: "2027-01-01" });
    expect(cfgOf({ xero: ON })).toEqual({ ...ON, pay: false });
  });

  test("builds an AUTHORISED, no-VAT Xero invoice whose lines add up to the portal total", async () => {
    const { toXero } = await load();
    const i = { ...base, number: "AB001", amount: 1215.71, lines: [
      { d: "AB — Support, 1 Dec to 31 Dec (£300.00/wk × 31 days ÷ 7)", amount: 1328.57, mode: "wk", weekly: 300, days: 31 },
      { d: "Two nights", amount: 100, mode: "qty", qty: 2, unit: 50 },
      { d: "Deduction", amount: -212.86, mode: "fixed" },
    ] };
    const x = toXero(i, councils[0], ON);
    expect(x).toMatchObject({ Type: "ACCREC", Contact: { Name: "North Council" }, InvoiceNumber: "AB001", Reference: "PO-1", Date: "2026-12-05", DueDate: "2026-12-20", LineAmountTypes: "NoTax", CurrencyCode: "GBP", Status: "AUTHORISED" });
    expect(x.LineItems).toHaveLength(3);
    expect(x.LineItems[1]).toMatchObject({ Quantity: 2, UnitAmount: 50 });
    expect(x.LineItems[2]).toMatchObject({ Quantity: 1, UnitAmount: -212.86 });
    for (const l of x.LineItems) expect(l).toMatchObject({ AccountCode: "200", TaxType: "NONE" });
    const sum = Math.round(x.LineItems.reduce((t, l) => t + l.Quantity * l.UnitAmount, 0) * 100) / 100;
    expect(sum).toBe(1215.71);
  });

  test("adds a rounding line if the lines don't add up to the total", async () => {
    const { lineItems } = await load();
    const L = lineItems({ ...base, amount: 1000.01 }, ON);
    expect(L.at(-1)).toMatchObject({ Description: "Rounding", UnitAmount: 0.01 });
  });

  test("decides what to send: new, changed, cancelled and deleted invoices only", async () => {
    const { plan, toXero, sigOf } = await load();
    const inv = [
      { ...base, id: "new", number: "N1", status: "Approved" },
      { ...base, id: "sent", number: "S1", status: "Sent" },
      { ...base, id: "same", number: "U1", status: "Sent" },
      { ...base, id: "edited", number: "E1", status: "Sent", amount: 900, lines: [{ d: "Support", amount: 900, mode: "fixed" }] },
      { ...base, id: "draft", number: "D1", status: "Draft" },
      { ...base, id: "old", number: "O1", status: "Sent", invoiceDate: "2026-11-30" },
      { ...base, id: "canc", number: "C1", status: "Cancelled" },
      { ...base, id: "cancNever", number: "C2", status: "Cancelled" },
      { ...base, id: "refused", number: "R1", status: "Sent" },
      { ...base, id: "nocouncil", number: "X1", status: "Sent", councilId: "gone" },
      { ...base, id: "zero", number: "Z1", status: "Sent", amount: 0 },
    ];
    const sig = (id) => sigOf(toXero(inv.find((i) => i.id === id), councils[0], ON));
    const states = {
      same: { xeroId: "x-same", status: "AUTHORISED", sig: sig("same") },
      edited: { xeroId: "x-ed", status: "AUTHORISED", sig: "old-sig" },
      canc: { xeroId: "x-c", status: "AUTHORISED", sig: "s" },
      refused: { error: "Xero said no", errorSig: sig("refused") },
      deleted: { xeroId: "x-del", status: "AUTHORISED", number: "DEL1" },
      deletedVoided: { xeroId: "x-dv", status: "VOIDED" },
    };
    const w = plan({ invoices: inv, councils, states, cfg: ON });
    const got = Object.fromEntries(w.map((x) => [x.inv.id, x.kind]));
    expect(got).toEqual({ canc: "void", deleted: "void", edited: "update", nocouncil: "problem", new: "create", sent: "create" });
    expect(w[0].kind).toBe("void"); // fixes to Xero go first
    // Off by default: nothing would be sent before the start date
    expect(plan({ invoices: inv, councils, states: {}, cfg: { ...ON, start: "2027-01-01" } })).toEqual([]);
  });

  test("turns Xero's error replies into one readable sentence", async () => {
    const { xeroError } = await load();
    const body = { Elements: [{ ValidationErrors: [{ Message: "Invoice not of valid status for modification" }, { Message: "Invoice not of valid status for modification" }] }] };
    expect(xeroError(400, body)).toBe("Invoice not of valid status for modification");
    expect(xeroError(401, "")).toMatch(/refused the connection/);
    expect(xeroError(429, "")).toMatch(/next run/);
  });
});

const withXero = (on, xero = []) => (s) => {
  s.settings[0].xero = { ...ON, on };
  s.xero = xero;
  s.invoices.find((i) => i.id === "i-jsdec").invoiceDate = "2026-12-01";
};
async function openInvoice(page, id) {
  await nav(page, "Invoices");
  await page.locator(`.row[data-i="${id}"]`).click();
  await expect(page.locator("#dlg")).toBeVisible();
}
const xeroCalls = (page) => page.evaluate(() => window.__invoked.filter((c) => c.name === "xero-sync"));

test.describe("Xero sync (portal)", () => {
  test("Settings: switch on (with a confirmation), save the start date and account, test the connection", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    const card = page.locator("#xs");
    await expect(card).toContainText("Xero connection");
    await expect(card.locator('[data-a="xnow"]')).toBeDisabled();
    await card.locator("#xs-on").selectOption("1");
    await card.locator("#xs-start").fill("2026-12-01");
    await card.locator('[data-a="xsave"]').click();
    await expect(page.locator("#ask")).toContainText("Switch on sending to Xero");
    await page.locator("#askY").click();
    await expectToast(page, "Xero sending is on");
    const s = (await mockAll(page, "settings")).find((x) => x.id === "main");
    expect(s.xero).toEqual({ on: true, start: "2026-12-01", account: "200", tax: "NONE", pay: false });
    expect(s.company).toBe("Test Co"); // other settings kept
    await page.locator('#xs [data-a="xtest"]').click();
    await expectToast(page, "Connected to Test Org Ltd");
    expect((await xeroCalls(page)).some((c) => c.body.test)).toBe(true);
    expect(page.__errors).toEqual([]);
  });

  test("approving an invoice asks the server to send it to Xero; it shows as waiting until then", async ({ page }) => {
    await openApp(page, { mutate: withXero(true) });
    await openInvoice(page, "i-jsdec");
    await expect(page.locator("#xst")).toHaveText("");
    await page.locator('#dlg [data-a="appr"]').click();
    await expect(page.locator("#xst")).toContainText("waiting to send");
    await expect.poll(async () => (await xeroCalls(page)).length, { timeout: 6000 }).toBe(1);
    expect(page.__errors).toEqual([]);
  });

  test("when Xero is off, nothing is sent and the invoice shows no Xero line", async ({ page }) => {
    await openApp(page, { mutate: withXero(false) });
    await openInvoice(page, "i-jsdec");
    await page.locator('#dlg [data-a="appr"]').click();
    await page.waitForTimeout(3500);
    expect(await xeroCalls(page)).toEqual([]);
    await expect(page.locator("#xst")).toHaveText("");
  });

  test("shows ✓ in Xero, and a refused invoice shows why with Try again", async ({ page }) => {
    await openApp(page, { mutate: withXero(true, [
      { id: "i-sent", xeroId: "x1", status: "AUTHORISED", firstSentAt: "2026-12-05T10:00:00Z", sentAt: "2026-12-05T10:00:00Z" },
      { id: "i-appr", number: "AP001", error: "Invoice not of valid status for modification", errorSig: "abc", errorAt: "2026-12-06T09:00:00Z" },
    ]) });
    // these seeded invoices are dated 1 Nov: move them after the start date
    await page.evaluate(() => { for (const id of ["i-sent", "i-appr"]) { const i = window.__mock.get("invoices/" + id); i.invoiceDate = "2026-12-02"; window.__mock.external("invoices/" + id, i); } });
    await openInvoice(page, "i-sent");
    await expect(page.locator("#xst")).toContainText("✓ in Xero since 5 Dec 2026");
    await page.locator('#dlg [data-a="x"]').click();
    await openInvoice(page, "i-appr");
    await expect(page.locator("#xst")).toContainText("Invoice not of valid status for modification");
    await page.locator('#xst [data-a="xretry"]').click();
    await expectToast(page, "Xero: 1 new");
    expect((await xeroCalls(page)).at(-1).body).toEqual({ retry: "i-appr" });
    // Settings lists the problem
    await page.locator('#dlg [data-a="x"]').click();
    await nav(page, "Settings");
    await expect(page.locator("#xs")).toContainText("1 with a problem");
    await expect(page.locator("#xs")).toContainText("AP001");
    expect(page.__errors).toEqual([]);
  });

  test("invoices dated before the start say they go in with the opening balance file", async ({ page }) => {
    await openApp(page, { mutate: withXero(true) });
    await openInvoice(page, "i-sent");
    await expect(page.locator("#xst")).toContainText("goes in with the opening balance file");
  });

  test("a status update from the server refreshes the open invoice", async ({ page }) => {
    await openApp(page, { mutate: withXero(true) });
    await page.evaluate(() => { const i = window.__mock.get("invoices/i-appr"); i.invoiceDate = "2026-12-02"; window.__mock.external("invoices/i-appr", i); });
    await openInvoice(page, "i-appr");
    await expect(page.locator("#xst")).toContainText("waiting to send");
    await page.evaluate(() => window.__mock.external("xero/i-appr", { xeroId: "x9", status: "AUTHORISED", firstSentAt: "2026-12-21T10:00:00Z", sentAt: "2026-12-21T10:00:00Z" }, ""));
    await expect(page.locator("#xst")).toContainText("✓ in Xero");
  });
});

test.describe("Xero test draft", () => {
  test("sends a chosen invoice as a TEST draft, shows the totals match, and deletes it", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    await page.locator("#xs-ti").selectOption("i-sent");
    await page.locator('[data-a="xtinv"]').click();
    await expectToast(page, "Test draft TEST-SE001 is in Xero");
    await expect(page.locator("#xs-tst")).toContainText("✓ matches the portal");
    await expect(page.locator("#xs-tst a")).toHaveAttribute("href", /InvoiceID=xt-1/);
    expect((await xeroCalls(page)).at(-1).body).toEqual({ testInvoice: "i-sent" });
    await page.locator('[data-a="xtdel"]').click();
    await expectToast(page, "Test draft deleted");
    expect((await xeroCalls(page)).at(-1).body).toEqual({ deleteTest: true });
    expect(page.__errors).toEqual([]);
  });

  test("the sales account code box lines up under its label like the others", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    const lab = await page.locator('label[for="xs-acc"]').boundingBox();
    const box = await page.locator("#xs-acc").boundingBox();
    const start = await page.locator("#xs-start").boundingBox();
    expect(box.y).toBeGreaterThan(lab.y + lab.height - 1); // below its label, not beside it
    expect(Math.abs(box.y - start.y)).toBeLessThan(2); // same row height as the start date
    expect(Math.abs(box.x - lab.x)).toBeLessThan(2);
  });
});
