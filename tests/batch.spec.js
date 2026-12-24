// Raise invoices → Monthly batch
const { test, expect } = require("@playwright/test");
const { openApp, openBatch, expectToast, toastOpen, mockAll } = require("./helpers");

const row = (page, id) => page.locator("label.row", { has: page.locator(`[data-p="${id}"]`) });
const box = (page, id) => page.locator(`[data-p="${id}"]`);
async function setMonth(page, m) { const b = page.locator("#bm"); await b.fill(m); await b.dispatchEvent("change"); }

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

test.describe("standard data", () => {
test.beforeEach(async ({ page }) => { await openApp(page); await openBatch(page); });

test("December: part-month amounts, and an already-invoiced placement is locked", async ({ page }) => {
  await expect(row(page, "p-tc")).toContainText("× 11 days");
  await expect(row(page, "p-tc")).toContainText("£738.57");
  await expect(row(page, "p-mb")).toContainText("× 10 days");
  await expect(row(page, "p-mb")).toContainText("£500.00");
  await expect(row(page, "p-js")).toContainText("already invoiced");
  await expect(box(page, "p-js")).toBeDisabled();
});

test("creates correct drafts: today's issue date, due dates per council rule", async ({ page }) => {
  await page.locator('[data-a="mk"]').click();
  await expect(page.locator("#fs")).toHaveValue("Draft");
  const all = await mockAll(page, "invoices");
  const tc = all.find((i) => i.placementId === "p-tc" && i.period === "2026-12");
  const mb = all.find((i) => i.placementId === "p-mb" && i.period === "2026-12");
  expect(tc).toMatchObject({ number: "TC001", amount: 738.57, invoiceDate: "2026-12-21", dueDate: "2027-01-05", status: "Draft" });
  expect(mb).toMatchObject({ number: "MB001", amount: 500, invoiceDate: "2026-12-21", dueDate: "2026-12-31", status: "Draft" });
  expect(tc.lines[0].d).toContain("21 Dec 2026 to 31 Dec 2026");
  expect(all.filter((i) => i.placementId === "p-js" && i.period === "2026-12").length).toBe(1);
});

test("running the same month twice does not double-bill", async ({ page }) => {
  await page.locator('[data-a="mk"]').click();
  await openBatch(page);
  await expect(box(page, "p-tc")).toBeDisabled();
  await expect(box(page, "p-mb")).toBeDisabled();
});

test("past month: placement not yet started is skipped; month-end council falls back to days", async ({ page }) => {
  await setMonth(page, "2026-11");
  await expect(row(page, "p-tc")).toContainText("not active this month");
  await expect(box(page, "p-tc")).toBeDisabled();
  await expect(row(page, "p-js")).toContainText("£3,000.00");
  await expect(row(page, "p-mb")).toContainText("£1,500.00");
  await page.locator('[data-a="mk"]').click();
  await expect(page.locator("#fs")).toHaveValue("Draft");
  const mb = (await mockAll(page, "invoices")).find((i) => i.placementId === "p-mb" && i.period === "2026-11");
  expect(mb).toMatchObject({ invoiceDate: "2026-12-21", dueDate: "2027-01-05" });
});

test("future month is blocked until 'bill in advance' is ticked", async ({ page }) => {
  await setMonth(page, "2027-01");
  await expect(row(page, "p-mb")).toContainText("not active this month");
  await page.locator('[data-a="mk"]').click();
  await expectToast(page, "is in the future");
  expect((await mockAll(page, "invoices")).some((i) => i.period === "2027-01")).toBe(false);
  await page.locator("#badv").check();
  await page.locator('[data-a="mk"]').click();
  await expect(page.locator("#fs")).toHaveValue("Draft");
  const jan = (await mockAll(page, "invoices")).filter((i) => i.period === "2027-01");
  expect(jan.map((i) => i.placementId).sort()).toEqual(["p-js", "p-tc"]);
  expect(jan.find((i) => i.placementId === "p-tc").amount).toBe(2081.43);
  for (const i of jan) expect(i.history.map((h) => h.t)).toContain("Billed in advance for January 2027");
});

test("changing the batch month closes an error pop-up", async ({ page }) => {
  await setMonth(page, "2027-01");
  await page.locator('[data-a="mk"]').click();
  expect(await toastOpen(page)).toBe(true);
  await setMonth(page, "2026-12");
  expect(await toastOpen(page)).toBe(false);
});

});

test.describe("with the December invoice cancelled", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page, { mutate: (s) => { s.invoices.find((i) => i.id === "i-jsdec").status = "Cancelled"; } });
    await openBatch(page);
  });
  test("placement becomes available again", async ({ page }) => {
    await expect(box(page, "p-js")).toBeEnabled();
    await expect(row(page, "p-js")).toContainText("£3,100.00");
  });
});
