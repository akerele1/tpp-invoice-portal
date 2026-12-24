// Import invoices from a CSV file (Settings): preview, council/placement matching, duplicates, deductions.
const { test, expect } = require("@playwright/test");
const { openApp, nav } = require("./helpers");

const CSV = [
  "Invoice no,Reference,Council,Customer,Period,PO number,Weekly rate,Days,Line descriptions,Gross,Subtotal,VAT treatment,VAT amount,Total,Remitted,Paid in bank,Adjustments,Balance outstanding,Invoice date,Due date,Status,Sent via,Sent date",
  'JS0099,December Invoice,Achieving for Children,Smith Jane,2026-12,,700,31,"Jane Smith - Accommodation and Support\n1 Dec 2026 to 31 Dec 2026 | Housing benefit deduction £200",3100,2900,No VAT,0,2900,0,0,0,2900,01/12/2026,07/01/2027,Approved,Email,',
  "TC0050,December Invoice,Achieving,Testing Customer,2026-12,,470,31,Testing Customer - Accommodation,2081.43,2081.43,No VAT,0,2081.43,0,0,0,2081.43,01/12/2026,07/01/2027,Sent,Email,21/12/2026",
  "TC0050,December Invoice,Achieving,Testing Customer,2026-12,,470,31,Testing Customer - Accommodation,2081.43,2081.43,No VAT,0,2081.43,0,0,0,2081.43,01/12/2026,07/01/2027,Sent,Portal,22/12/2026",
  "MB0077,December Invoice,Richmond,Marcus Brownlow,2026-12,,350,31,Accommodation,1550,1550,No VAT,0,1550,0,0,0,1550,01/12/2026,07/01/2027,Sent,Email,22/12/2026",
  "ZZ001,December Invoice,Nowhere Council,Zed Zee,2026-12,,100,7,Accommodation,100,100,No VAT,0,100,0,0,0,100,01/12/2026,07/01/2027,Sent,Email,22/12/2026",
  "JS001,December Invoice,Achieving for Children,Jane Smith,2026-12,,700,31,Accommodation,3100,3100,No VAT,0,3100,0,0,0,3100,01/12/2026,07/01/2027,Sent,Email,22/12/2026",
].join("\n");

test("CSV invoices import with preview, matching, duplicates and deduction lines", async ({ page }) => {
  await openApp(page); await nav(page, "Settings");
  await page.locator("#ci-f").setInputFiles({ name: "invoices.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  const card = page.locator("#ci");
  await expect(card).toContainText("Import invoices from CSV — preview");
  // Unknown council is left out; known ones are matched to the portal's names
  await expect(card.locator('select[data-cic="Nowhere Council"]')).toHaveValue("skip");
  await expect(card.locator('select[data-cic="Achieving"]')).toHaveValue("c-afc");
  await expect(card.locator('select[data-cic="Richmond"]')).toHaveValue("c-rw");
  // JS001 already exists; TC0050 twice → later row (Portal, 22 Dec) used
  await expect(card).toContainText("already in the portal");
  await expect(card).toContainText("that later row is used");
  // Name in another word order links; different name in same council links by initials, flagged to check
  await expect(card.locator('select[data-cil="0"]')).toHaveValue("p-js");
  await expect(card.locator('select[data-cil="3"]')).toHaveValue("p-mb");
  await expect(card.locator("tr", { hasText: "MB0077" })).toContainText("name differs");
  await expect(card.locator('[data-a="cigo"]')).toHaveText("Import 3 invoices (£6,531.43)");
  await card.locator('[data-a="cigo"]').click(); await page.locator("#askY").click();
  await expect(page.locator("#ask")).toContainText("Import finished: 3 invoices imported.");
  await page.locator("#askY").click();
  const r = await page.evaluate(() => Object.fromEntries(window.__mock.all("invoices").filter(i => i.imported).map(i => [i.number, i])));
  expect(Object.keys(r).sort()).toEqual(["JS0099", "MB0077", "TC0050"]);
  expect(r.JS0099.status).toBe("Approved"); expect(r.JS0099.sentDate).toBeUndefined();
  expect(r.JS0099.lines.map(l => l.amount)).toEqual([3100, -200]);
  expect(r.JS0099.lines[0].d).toBe("Jane Smith - Accommodation and Support 1 Dec 2026 to 31 Dec 2026");
  expect(r.JS0099.lines[1].d).toBe("Housing benefit deduction £200");
  expect(r.JS0099.amount).toBe(2900); expect(r.JS0099.dueDate).toBe("2027-01-07"); expect(r.JS0099.invoiceDate).toBe("2026-12-01");
  expect(r.TC0050.sentDate).toBe("2026-12-22"); expect(r.TC0050.placementId).toBe("p-tc");
  expect(r.TC0050.history.some(h => h.t === "Sent via Portal")).toBe(true);
  expect(r.MB0077.councilId).toBe("c-rw");
});
