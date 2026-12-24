// Settings → Xero opening balance: unpaid invoices before the start date, amount owed then, Xero import layout.
const { test, expect } = require("@playwright/test");
const { openApp, nav } = require("./helpers");

test("exports what was owed before the Xero start date, in Xero's import layout", async ({ page }) => {
  await openApp(page, {
    mutate: (s) => {
      // paid in January: still owed at 31 Dec, so it must be in full
      s.invoices.push({ id: "i-jan", number: "#JA001", councilId: "c-rw", placementId: "", customer: "Jan Payer", po: "PO-9", ref: "", notes: "", period: "2026-12", amount: 500, invoiceDate: "2026-12-01", dueDate: "2027-01-07", status: "Sent", lines: [{ d: "x", amount: 500, mode: "fixed" }], remittances: [], payments: [{ date: "2027-01-05", amount: 500, ref: "BACS" }], adjustments: [], chases: [], history: [], rev: 0 });
      // issued in January: belongs to 2027, not the opening balance
      s.invoices.push({ id: "i-new", number: "NW001", councilId: "c-afc", placementId: "", customer: "New Year", po: "", ref: "", notes: "", period: "2027-01", amount: 700, invoiceDate: "2027-01-02", dueDate: "2027-01-17", status: "Sent", lines: [{ d: "x", amount: 700, mode: "fixed" }], remittances: [], payments: [], adjustments: [], chases: [], history: [], rev: 0 });
    },
  });
  await nav(page, "Settings");
  const card = page.locator("#xo");
  // Sent 1000 + due today 1000 + overdue 1000 + remitted-not-banked 1000 + part-paid 600 + part-paid overdue 600 + disputed 1000 + January-paid 500
  await expect(card.locator('[data-a="xodl"]')).toHaveText("Download Xero file (8 invoices, £6,700.00)");
  await expect(card).toContainText("Owed at the close of 31 Dec 2026");
  await expect(card).toContainText("3 invoices are still Draft or Approved");
  await card.locator('[data-a="xodl"]').click();
  const dl = await page.evaluate(() => window.__lastDownload);
  expect(dl.filename).toBe("xero-opening-invoices-2026-12-31.csv");
  const lines = dl.data.trim().split("\r\n");
  expect(lines[0].split(",").slice(0, 3)).toEqual(["*ContactName", "EmailAddress", "POAddressLine1"]);
  expect(lines[0]).toContain("*InvoiceNumber,Reference,*InvoiceDate,*DueDate");
  expect(lines).toHaveLength(9);
  const row = (n) => lines.find((l) => l.includes("," + n + ","));
  // partial: only what's left
  expect(row("PP001")).toContain(",1,600.00,,200,No VAT,");
  expect(row("PP001")).toContain("remaining £600.00 of £1,000.00");
  // paid in January: full amount, original dates, PO as reference, # kept
  expect(row("#JA001")).toMatch(/^Richmond & Wandsworth,rw@example\.test,.*,#JA001,PO-9,01\/12\/2026,07\/01\/2027,.*,1,500\.00,,200,No VAT,.*,GBP,$/);
  // address with commas is quoted
  expect(row("SE001")).toContain('"1st Floor Civic Centre, 44 York Street, Twickenham, TW1 3BZ"');
  for (const n of ["PD001", "CR001", "DR001", "AP001", "CA001", "NW001", "JS001"]) expect(row(n)).toBeUndefined();
  // a later start date takes in January's invoice
  await card.locator("#xo-d").fill("2027-02-01"); await card.locator("#xo-d").dispatchEvent("change");
  await expect(page.locator('#xo [data-a="xodl"]')).toHaveText("Download Xero file (8 invoices, £6,900.00)");
});
