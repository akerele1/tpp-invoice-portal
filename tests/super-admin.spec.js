// Super Admin role, "Are you sure you want to delete…?" confirmations, the Invoice email label,
// date of birth on placements, and the placement upload from Excel.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const ExcelJS = require("exceljs");
const { openApp, nav, expectToast, mockAll } = require("./helpers");

const act = (page, a) => page.locator(`#dlg [data-a="${a}"]`);
const yes = (page) => page.locator("#askY");
async function openInvoice(page, id) { await nav(page, "Invoices"); await page.locator(`.row[data-i="${id}"]`).click(); await expect(page.locator("#dlg")).toBeVisible(); }
const ids = async (page, col) => (await mockAll(page, col)).map((x) => x.id);

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

test.describe("Super Admin", () => {
  test("can delete a paid invoice, after confirming", async ({ page }) => {
    await openApp(page, { role: "admin" });
    await openInvoice(page, "i-paid");
    await act(page, "deldraft").click();
    await expect(page.locator("#ask")).toContainText("Are you sure you want to delete invoice PD001? It is Paid, with payments, remittances or credits recorded on it.");
    await expect(yes(page)).toHaveText("Yes, delete");
    await page.locator("#askN").click();
    expect(await ids(page, "invoices")).toContain("i-paid");
    await act(page, "deldraft").click();
    await yes(page).click();
    await expectToast(page, "Invoice PD001 deleted.");
    expect(await ids(page, "invoices")).not.toContain("i-paid");
  });

  test("Editors still can't delete sent invoices (screen and database)", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-sent");
    await expect(act(page, "deldraft")).toHaveCount(0);
    const r = await page.evaluate(() => db.collection("invoices").doc("i-sent").delete().then(() => "deleted", (e) => e.message));
    expect(r).toBe("You don't have permission to do that.");
  });

  test("can delete a council with its invoices and placements — two confirmations", async ({ page }) => {
    await openApp(page, { role: "admin" });
    const before = (await mockAll(page, "invoices")).filter((i) => i.councilId === "c-afc").length;
    expect(before).toBeGreaterThan(5);
    await nav(page, "Councils");
    await page.locator('[data-a="cedit"][data-id="c-afc"]').click();
    await page.locator('[data-a="delc"]').click();
    await expect(page.locator("#ask")).toContainText(`Are you sure you want to delete the council “Achieving for Children”? This will ALSO permanently delete its ${before} invoices and 2 placements.`);
    await yes(page).click();
    await expect(page.locator("#ask")).toContainText("Final check");
    await expect(yes(page)).toHaveText("Yes, delete everything");
    await yes(page).click();
    await expectToast(page, `Council “Achieving for Children” deleted, with ${before} invoice(s) and 2 placement(s).`);
    expect(await ids(page, "councils")).toEqual(["c-rw"]);
    expect((await mockAll(page, "invoices")).filter((i) => i.councilId === "c-afc")).toEqual([]);
    expect(await ids(page, "placements")).toEqual(["p-mb"]);
  });

  test("Editors can't delete a council that has invoices", async ({ page }) => {
    await openApp(page);
    await nav(page, "Councils");
    await page.locator('[data-a="cedit"][data-id="c-afc"]').click();
    await page.locator('[data-a="delc"]').click();
    await expectToast(page, "invoices belong to this council, so it can't be deleted.");
    expect(await ids(page, "councils")).toContain("c-afc");
  });

  test("can delete a placement with its invoices", async ({ page }) => {
    await openApp(page, { role: "admin" });
    await nav(page, "Placements");
    await page.locator('.row[data-a="pedit"][data-id="p-js"]').click();
    await page.locator('[data-a="delp"]').click();
    await expect(page.locator("#ask")).toContainText("Are you sure you want to delete the placement “Jane Smith”? This will ALSO permanently delete its 1 invoice.");
    await yes(page).click(); await yes(page).click();
    await expectToast(page, "Placement “Jane Smith” deleted, with 1 invoice(s).");
    expect(await ids(page, "placements")).not.toContain("p-js");
    expect(await ids(page, "invoices")).not.toContain("i-jsdec");
  });

  test("only a Super Admin is offered the Super Admin role", async ({ page }) => {
    await openApp(page, { role: "admin" });
    await nav(page, "Settings");
    await expect(page.locator("#main")).toContainText("role: Super Admin");
    await expect(page.locator("#tm-role option")).toHaveText(["Viewer", "Contributor", "Editor", "Super Admin"]);
    await openApp(page);
    await nav(page, "Settings");
    await expect(page.locator("#tm-role option")).toHaveText(["Viewer", "Contributor", "Editor"]);
  });
});

test.describe("Delete confirmations (Editor)", () => {
  test("council without invoices", async ({ page }) => {
    await openApp(page);
    await nav(page, "Councils");
    await page.locator('[data-a="cedit"][data-id="c-rw"]').click();
    await page.locator('[data-a="delc"]').click();
    await expect(page.locator("#ask")).toContainText("Are you sure you want to delete the council “Richmond & Wandsworth”? This can't be undone.");
    await page.locator("#askN").click();
    expect(await ids(page, "councils")).toContain("c-rw");
    await page.locator('[data-a="delc"]').click();
    await yes(page).click();
    await expectToast(page, "Council “Richmond & Wandsworth” deleted.");
    expect(await ids(page, "councils")).not.toContain("c-rw");
  });

  test("placement without invoices", async ({ page }) => {
    await openApp(page);
    await nav(page, "Placements");
    await page.locator('.row[data-a="pedit"][data-id="p-mb"]').click();
    await page.locator('[data-a="delp"]').click();
    await expect(page.locator("#ask")).toContainText("Are you sure you want to delete the placement “Mark Brown”?");
    await yes(page).click();
    await expectToast(page, "Placement “Mark Brown” deleted.");
    expect(await ids(page, "placements")).not.toContain("p-mb");
  });
});

test.describe("Councils and placements fields", () => {
  test("council form says Invoice email", async ({ page }) => {
    await openApp(page);
    await nav(page, "Councils");
    await page.locator('[data-a="cedit"][data-id="c-afc"]').click();
    await expect(page.locator('label[for="cf-email"]')).toHaveText("Invoice email");
  });
  test("placement date of birth is saved, and not shown on invoices", async ({ page }) => {
    await openApp(page);
    await nav(page, "Placements");
    await page.locator('.row[data-a="pedit"][data-id="p-js"]').click();
    await page.locator("#pf-dob").fill("2009-05-14");
    await page.locator('[data-a="psave"]').click();
    await expectToast(page, "Placement saved.");
    expect((await mockAll(page, "placements")).find((p) => p.id === "p-js").dob).toBe("2009-05-14");
  });
});

async function makeUpload(rows) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Placements");
  ws.addRow(["S/N", "Customer name", "Customer date of birth", "Council name", "Council address", "Invoice email", "Date of arrival", "Type of service", "Weekly rate"]);
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const pick = (page, buf) => page.locator("#pi-f").setInputFiles({ name: "placements.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: buf });

test.describe("Placement upload", () => {
  test("template has the agreed columns", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-a="pitpl"]').click()]);
    expect(dl.suggestedFilename()).toBe("Placements upload template.xlsx");
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(fs.readFileSync(await dl.path()));
    expect(wb.worksheets[0].getRow(1).values.slice(1)).toEqual(["S/N", "Customer name", "Customer date of birth", "Council name", "Council address", "Invoice email", "Date of arrival", "Type of service", "Weekly rate"]);
  });

  test("preview, choose council updates, then import", async ({ page }) => {
    const D = (s) => new Date(s + "T00:00:00Z");
    const buf = await makeUpload([
      [1, "Amy Lee", D("2010-03-02"), "Achieving for Children", "New Address 1, Twickenham", "afc-new@example.test", D("2026-11-15"), "Supported Living", 650],
      [2, "Ben Ola", "14/07/2011", "West Sussex", "County Hall, Chichester", "invoices@westsussex.example", "01/12/2026", "", "820.50"],
      [3, "Jane Smith", D("2009-05-14"), "Achieving for Children", "", "", D("2026-01-01"), "", 750],
      [4, "", "", "Achieving for Children", "", "", D("2026-12-01"), "", 500],
      [5, "Cara Dee", "", "West Sussex", "", "", "", "", 400],
      [6, "Amy Lee", "", "Achieving for Children", "", "", D("2026-11-15"), "", 650],
      [7, "Dan Fox", "", "Richmond and Wandsworth", "", "not-an-email", D("2026-12-05"), "", ""],
    ]);
    await openApp(page);
    await nav(page, "Settings");
    await pick(page, buf);
    const card = page.locator(".c", { has: page.locator("h2", { hasText: "Upload placements" }) });
    await expect(card).toContainText("File: placements.xlsx");
    await expect(card.locator("table.ht")).toContainText("New placements3");
    await expect(card.locator("table.ht")).toContainText("Existing placements updated1");
    await expect(card.locator("table.ht")).toContainText("New councils1");
    await expect(card).toContainText("West Sussex — County Hall, Chichester — invoices@westsussex.example");
    await expect(card).toContainText("Address: 1st Floor Civic Centre, 44 York Street, Twickenham, TW1 3BZ → New Address 1, Twickenham");
    await expect(card).toContainText("Invoice email: afc@example.test → afc-new@example.test");
    await expect(card).toContainText("Row 5 (S/N 4) : no customer name");
    await expect(card).toContainText("Row 6 (S/N 5) Cara Dee: no date of arrival");
    await expect(card).toContainText("Row 7 (S/N 6) Amy Lee: customer appears more than once in the file");
    await expect(card).toContainText("weekly rate in the portal is £700.00, file says £750.00 — portal kept");
    await expect(card).toContainText("invoice email “not-an-email” doesn't look right — ignored");
    await expect(card).toContainText("no weekly rate — add it on the Placements tab before invoicing");
    await card.locator('input[data-pid="0:e"]').check();
    await card.locator('input[data-pid="0:a"]').check();
    await card.locator('input[data-pid="0:a"]').uncheck();
    await card.locator('[data-a="pigo"]').click();
    await expect(page.locator("#ask")).toContainText("Import now? This adds 3 placement(s), updates 1, creates 1 council(s) and updates 1 council(s).");
    await yes(page).click();
    await expect(page.locator("#ask")).toContainText("Placement upload finished: 3 added, 1 updated, 1 council(s) created, 1 council(s) updated.");
    await yes(page).click();

    const C = await mockAll(page, "councils"), P = await mockAll(page, "placements");
    const ws = C.find((c) => c.name === "West Sussex");
    expect(ws).toMatchObject({ address: "County Hall, Chichester", email: "invoices@westsussex.example", dueRule: "days", terms: 15 });
    expect(C.find((c) => c.id === "c-afc")).toMatchObject({ address: "1st Floor Civic Centre, 44 York Street, Twickenham, TW1 3BZ", email: "afc-new@example.test", name: "Achieving for Children" });
    expect(P.find((p) => p.ref === "Amy Lee")).toMatchObject({ initials: "AL", dob: "2010-03-02", councilId: "c-afc", service: "Supported Living", weekly: 650, start: "2026-11-15", active: true });
    expect(P.find((p) => p.ref === "Ben Ola")).toMatchObject({ initials: "BO", dob: "2011-07-14", councilId: ws.id, service: "Accommodation and Support", weekly: 820.5, start: "2026-12-01" });
    expect(P.find((p) => p.ref === "Dan Fox")).toMatchObject({ councilId: "c-rw", weekly: 0, start: "2026-12-05" });
    expect(P.find((p) => p.id === "p-js")).toMatchObject({ dob: "2009-05-14", weekly: 700, start: "2026-01-01" });
    expect(P.filter((p) => p.ref === "Amy Lee")).toHaveLength(1);
  });

  test("a file without the needed columns is refused clearly", async ({ page }) => {
    const wb = new ExcelJS.Workbook(); wb.addWorksheet("x").addRow(["Customer name", "Council name"]);
    await openApp(page);
    await nav(page, "Settings");
    await pick(page, Buffer.from(await wb.xlsx.writeBuffer()));
    await expectToast(page, "Could not read that file: these columns are missing: Date of arrival, Weekly rate");
  });
});
