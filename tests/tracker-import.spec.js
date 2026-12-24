// Excel tracker import: "clear" means paid, PO numbers, and the preview warning for short remittances.
const { test, expect } = require("@playwright/test");
const ExcelJS = require("exceljs");
const { openApp, nav, mockAll } = require("./helpers");

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

async function tracker() {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("RICHMOND");
  ws.addRow(["Invoice & Payment Tracking"]); ws.addRow([]); ws.addRow([]);
  ws.addRow(["Inv. Num", "Inv. Date", "Customer Name", "Invoice Amount", "Due Date", "Remittance Date", "Remittance Advice Amount", "Diff. Amount", "Adjustment", "Date of Payment", "Amount Paid", "Status of Invoice", "Month", "PO NUMBERS"]);
  const D = (s) => new Date(s + "T00:00:00Z");
  ws.addRow(["TT001", D("2026-09-01"), "Tess Test", 1000, D("2026-09-16"), D("2026-09-20"), 1000, null, null, null, null, "clear", "September", "PO-77"]);
  ws.addRow(["TT002", D("2026-10-01"), "Tess Test", 1000, D("2026-10-16"), D("2026-10-25"), 898.52, null, null, null, null, "clear", "October", ""]);
  ws.addRow(["TT003", D("2026-11-01"), "Tess Test", 1000, D("2026-11-16"), null, null, null, null, null, null, "overdue", "November", ""]);
  ws.addRow(["JS050", D("2026-11-01"), "SMITH  Jane", 500, D("2026-11-16"), D("2026-11-20"), 500, null, null, null, null, "clear", "November", ""]);
  ws.addRow(["JM001", D("2026-11-01"), "Jane Mary Smith", 300, D("2026-11-16"), D("2026-11-20"), 300, null, null, null, null, "clear", "November", ""]);
  ws.addRow(["OT001", D("2026-06-01"), "Old Timer", 700, D("2026-06-16"), D("2026-06-20"), 700, null, null, null, null, "clear", "June", ""]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
async function load(page) {
  await openApp(page);
  await nav(page, "Settings");
  await page.locator("#imp-f").setInputFiles({ name: "tracker.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: await tracker() });
  return page.locator(".c", { has: page.locator("h2", { hasText: "Import from Excel tracker — preview" }) });
}
const inv = async (page, n) => (await mockAll(page, "invoices")).find((i) => i.number === n);
const tag = async (page, n) => page.evaluate((num) => st(S.invoices.find((i) => i.number === num)), n);

test("“clear” rows come in as paid, short remittances stay owed, PO numbers kept", async ({ page }) => {
  const card = await load(page);
  await expect(card).toContainText("My tracker uses “clear” to mean paid.");
  await expect(card).toContainText("for the 5 rows marked clear (£3,398.52)");
  await expect(card).toContainText("1 of them had a remittance less than the invoice — the difference (£101.48) will still show as owed: RICHMOND TT002.");
  await expect(card.locator("#imp-clr")).toBeChecked();
  await expect(card).toContainText("Also create placements for the 2 customers not yet in the portal: 1 invoiced in the last two months (marked Active — add their weekly rate) and 1 former customer (marked Ended after their last service month). Names are matched in any word order. 1 more will be linked to existing placements (see below).");
  await expect(card.locator('select[data-implink="jane mary smith"]')).toHaveValue("p-js");
  await expect(card.locator('select[data-implink="jane mary smith"] option:checked')).toContainText("Link to: Jane Smith — Achieving for Children (suggested)");
  await card.locator('[data-a="impgo"]').click();
  await page.locator("#askY").click();
  await expect(page.locator("#ask")).toContainText("Import finished: 6 invoices imported, 2 placements created (1 former customer marked Ended) — add the weekly rate for the 1 active one on the Placements tab.");
  await page.locator("#askY").click();
  const a = await inv(page, "TT001"), b = await inv(page, "TT002"), c = await inv(page, "TT003");
  expect(a.payments).toEqual([{ date: "2026-09-20", amount: 1000, ref: "Imported — tracker marked clear" }]);
  expect(a.po).toBe("PO-77");
  expect(a.history.map((h) => h.t).join(" | ")).toContain("Bank payment of £1,000.00 recorded from the remittance — tracker marked the invoice “clear”");
  expect(b.payments[0].amount).toBe(898.52);
  expect(c.payments).toEqual([]);
  expect(await tag(page, "TT001")).toBe("Paid");
  expect(await tag(page, "TT002")).toBe("Overdue");
  expect(await tag(page, "TT003")).toBe("Overdue");
  // name in a different word order links to the existing placement; no duplicate created
  expect((await inv(page, "JS050")).placementId).toBe("p-js");
  expect((await inv(page, "JM001")).placementId).toBe("p-js");
  const P = await mockAll(page, "placements");
  expect(P.filter((p) => /smith/i.test(p.ref))).toHaveLength(1);
  expect(P.find((p) => p.ref === "Old Timer")).toMatchObject({ active: false, end: "2026-06-30", start: "2026-06-01", weekly: 0 });
  expect(P.find((p) => p.ref === "Tess Test")).toMatchObject({ active: true, end: "" });
});

test("choosing Create new instead of the suggested link makes a separate placement", async ({ page }) => {
  const card = await load(page);
  await card.locator('select[data-implink="jane mary smith"]').selectOption("new");
  await expect(card).toContainText("Also create placements for the 3 customers");
  await card.locator('[data-a="impgo"]').click();
  await page.locator("#askY").click();
  await page.locator("#askY").click();
  const P = await mockAll(page, "placements");
  const jm = P.find((p) => p.ref === "Jane Mary Smith");
  expect(jm).toBeTruthy();
  expect((await inv(page, "JM001")).placementId).toBe(jm.id);
});

test("unticking “clear means paid” keeps them as remittances only", async ({ page }) => {
  const card = await load(page);
  await card.locator("#imp-clr").uncheck();
  await card.locator('[data-a="impgo"]').click();
  await page.locator("#askY").click();
  await page.locator("#askY").click();
  const a = await inv(page, "TT001");
  expect(a.payments).toEqual([]);
  expect(a.remittances[0].amount).toBe(1000);
  expect(await tag(page, "TT001")).toBe("Overdue");
});
