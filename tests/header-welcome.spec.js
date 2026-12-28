// Header identity, Dashboard welcome, placement council choice and payment-terms hint.
const { test, expect } = require("@playwright/test");
const { openApp, nav } = require("./helpers");

test("header shows initials, name and a friendly role; Dashboard greets by first name", async ({ page }) => {
  await openApp(page, { role: "admin" });
  await expect(page.locator("header h1")).toHaveText("The Prospering Place");
  await expect(page.locator("header small").first()).toHaveText("Invoice Portal");
  await expect(page.locator("#who .av")).toHaveText("TU");
  await expect(page.locator("#who .who-t b")).toHaveText("Test User");
  await expect(page.locator("#who .rtag")).toHaveText("★ Super Admin");
  await expect(page.locator(".welcome h2")).toHaveText(/^Good (morning|afternoon|evening), Test 👋$/);
  await expect(page.locator(".welcome p")).toHaveText("Monday 21 December 2026 · 2 invoices are overdue");
  // The date starts exactly under the greeting's first letter.
  const textLeft = (sel) => page.locator(sel).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().left; });
  expect(Math.abs(await textLeft(".welcome h2") - await textLeft(".welcome p"))).toBeLessThan(1);
});

test("role tag for an Editor and a Contributor", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#who .rtag")).toHaveText("Editor");
});
test("role tag for a Contributor", async ({ page }) => {
  await openApp(page, { role: "contributor" });
  await expect(page.locator("#who .rtag")).toHaveText("Contributor");
});

test("company logo replaces the TPP tile when one is saved", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.settings[0].logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="; } });
  await expect(page.locator("#hlogo img")).toHaveCount(1);
});

test("new placement: no council chosen until you pick one; terms hint follows the council", async ({ page }) => {
  await openApp(page); await nav(page, "Placements");
  await page.click('[data-a="pnew"]');
  await expect(page.locator("#pf-council")).toHaveValue("");
  await expect(page.locator("#pf-council option:checked")).toHaveText("Choose a council…");
  await expect(page.locator("#pf-terms")).toHaveAttribute("placeholder", "council default");
  await page.fill("#pf-ref", "No Council Yet");
  await page.click('[data-a="psave"]');
  await expect(page.locator("#toast")).toHaveText("Choose a council.");
  await page.locator("#pf-council").selectOption("c-afc");
  await expect(page.locator("#pf-terms")).toHaveAttribute("placeholder", "council default: 15 days");
  await page.locator("#pf-council").selectOption("c-rw");
  await expect(page.locator("#pf-terms")).toHaveAttribute("placeholder", "council default: end of service month");
  await page.click('[data-a="psave"]');
  await expect(page.locator("#toast")).toContainText("Placement saved");
});

test("editing a placement shows its council's default terms", async ({ page }) => {
  await openApp(page); await nav(page, "Placements");
  await page.locator('#pl-list .row[data-id="p-js"]').click();
  await expect(page.locator("#pf-council")).toHaveValue("c-afc");
  await expect(page.locator("#pf-terms")).toHaveAttribute("placeholder", "council default: 15 days");
});
