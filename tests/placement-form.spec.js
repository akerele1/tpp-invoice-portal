// Placement form: weekly rate and start date are optional; typed values survive background refreshes.
const { test, expect } = require("@playwright/test");
const { openApp, nav } = require("./helpers");

test("a placement can be saved without a weekly rate or start date", async ({ page }) => {
  await openApp(page); await nav(page, "Placements");
  await page.click('[data-a="pnew"]'); await page.locator("#pf-council").selectOption("c-afc");
  await page.fill("#pf-ref", "Later Details"); await page.fill("#pf-initials", "LD");
  await page.fill("#pf-start", "");
  await page.click('[data-a="psave"]');
  await expect(page.locator("#toast")).toContainText("still missing: weekly rate and start date");
  const row = page.locator("#pl-list .row", { hasText: "Later Details" });
  await expect(row).toContainText("no weekly rate");
  await expect(row).toContainText("no start date");
  // Come back later and complete it
  await row.click();
  await page.fill("#pf-weekly", "520"); await page.fill("#pf-start", "2026-12-01");
  await page.click('[data-a="psave"]');
  await expect(page.locator("#toast")).toHaveText("Placement saved.");
  await expect(page.locator("#pl-list .row", { hasText: "Later Details" })).toContainText("from 1 Dec 2026");
});

test("a negative rate is refused and the typed fields are kept, even after a background refresh", async ({ page }) => {
  await openApp(page); await nav(page, "Placements");
  await page.click('[data-a="pnew"]'); await page.locator("#pf-council").selectOption("c-afc");
  await page.fill("#pf-ref", "Keep Me"); await page.fill("#pf-po", "PO-KEEP"); await page.fill("#pf-weekly", "-5");
  await page.click('[data-a="psave"]');
  await expect(page.locator("#toast")).toContainText("can't be negative");
  await page.evaluate(() => render(1)); // what the live database's periodic refresh does
  await expect(page.locator("#pf-ref")).toHaveValue("Keep Me");
  await expect(page.locator("#pf-po")).toHaveValue("PO-KEEP");
  await expect(page.locator("#pf-weekly")).toHaveValue("-5");
});
