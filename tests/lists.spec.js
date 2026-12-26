// Placements tab filters, customers under each council, and invoice numbers that start with "#".
const { test, expect } = require("@playwright/test");
const { openApp, nav } = require("./helpers");

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });
const rows = (page) => page.locator('#pl-list .row[data-a="pedit"]');
const names = async (page) => (await rows(page).locator(".x b").allInnerTexts());

test("filter placements by council, service, weekly rate, start date, status and name", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.placements.find((p) => p.id === "p-mb").active = false; } });
  await nav(page, "Placements");
  // Starts on active placements; counts follow the filters.
  await expect(page.locator("#pq-st")).toHaveValue("a");
  await expect(page.locator("#pq-clear")).toBeHidden();
  expect(await names(page)).toEqual(["Jane Smith", "Testing Customer"]);
  await expect(page.locator("#pl-t")).toHaveText("Overall 3 · Active 2 · Ended 1");
  await expect(page.locator("#pl-n")).toContainText("Showing 2 of 3");
  await expect(page.locator("#pq-st option")).toHaveText(["Active and ended (3)", "Active only (2)", "Ended only (1)"]);
  await expect(page.locator("#pq-c option")).toHaveText(["All councils (2)", "Achieving for Children (2)", "Richmond & Wandsworth (0)"]);
  await page.locator("#pq-st").selectOption("e");
  await expect(page.locator("#pq-c option")).toHaveText(["All councils (1)", "Achieving for Children (0)", "Richmond & Wandsworth (1)"]);
  await page.locator("#pq-rmin").fill("500");                       // counts also follow typed filters
  await expect(page.locator("#pq-st option")).toHaveText(["Active and ended (1)", "Active only (1)", "Ended only (0)"]);
  await page.locator("#pq-rmin").fill("");
  await page.locator("#pq-st").selectOption("");
  expect(await names(page)).toEqual(["Jane Smith", "Mark Brown", "Testing Customer"]);
  await expect(page.locator("#pl-n")).toHaveText("Showing 3 of 3 · £1,170.00/wk across the active ones shown");

  await page.locator("#pq-c").selectOption("c-afc");
  expect(await names(page)).toEqual(["Jane Smith", "Testing Customer"]);
  await page.locator("#pq-svc").selectOption("Accommodation and Support");
  expect(await names(page)).toEqual(["Jane Smith", "Testing Customer"]);
  await page.locator("#pq-rmin").fill("500");
  expect(await names(page)).toEqual(["Jane Smith"]);
  await expect(page.locator("#pq-rmin")).toBeFocused();           // typing doesn't lose focus
  await page.locator("[data-a=pqclear]").click();
  expect(await names(page)).toHaveLength(2);                        // back to active only
  await page.locator("#pq-st").selectOption("");

  await page.locator("#pq-rmax").fill("400");
  expect(await names(page)).toEqual(["Mark Brown"]);
  await page.locator("#pq-rmax").fill("");
  await page.locator("#pq-from").fill("2026-06-01");
  await page.locator("#pq-to").fill("2026-12-31");
  expect(await names(page)).toEqual(["Mark Brown", "Testing Customer"]);
  await page.locator("#pq-st").selectOption("e");
  expect(await names(page)).toEqual(["Mark Brown"]);
  await page.locator("[data-a=pqclear]").click();
  await page.locator("#pq-st").selectOption("");
  await page.locator("#pq-svc").selectOption("Supported Living");
  expect(await names(page)).toEqual(["Mark Brown"]);
  await page.locator("[data-a=pqclear]").click();
  await expect(page.locator("#pq-clear")).toBeHidden();
  await page.locator("#pq-q").pressSequentially("ja");
  await expect(page.locator("#pq-q")).toBeFocused();
  await expect(page.locator("#pq-clear")).toBeVisible();
  await page.locator("#pq-q").fill("jane");
  expect(await names(page)).toEqual(["Jane Smith"]);
  await page.locator("#pq-q").fill("zzz");
  await expect(page.locator("#pl-list")).toHaveText("No placements match these filters.");
});

test("Councils tab shows the customers under each council", async ({ page }) => {
  await openApp(page);
  await nav(page, "Councils");
  const btn = page.locator('[data-a="ccust"][data-id="c-afc"]');
  await expect(btn).toHaveText("Customers (2)");
  await btn.click();
  const box = page.locator("#cc-c-afc");
  await expect(box).toContainText("Customers of Achieving for Children");
  await expect(box).toContainText("2 active · 0 ended · £1,170.00/wk");
  await expect(box.locator("tr[data-a=pgo]")).toHaveCount(2);
  await expect(box.locator("tr[data-a=pgo]").first()).toContainText("Jane Smith");
  await expect(box.locator("tr[data-a=pgo]").first()).toContainText("£700.00");
  await expect(page.locator("#frm")).toHaveCount(0);                // clicking the button didn't open the edit form
  // open a customer from the list
  await box.locator("tr[data-a=pgo]", { hasText: "Testing Customer" }).click();
  await expect(page.locator('#nav [data-v="placements"]')).toHaveClass(/on/);
  await expect(page.locator("#pf-ref")).toHaveValue("Testing Customer");
  // and "Open in Placements" applies the council filter
  await nav(page, "Councils");
  await page.locator("#cc-c-afc [data-a=cplf]").click();
  await expect(page.locator("#pq-c")).toHaveValue("c-afc");
  expect(await names(page)).toEqual(["Jane Smith", "Testing Customer"]);
  // hide again
  await nav(page, "Councils");
  await page.locator('[data-a="ccust"][data-id="c-afc"]').click();
  await expect(page.locator("#cc-c-afc")).toHaveCount(0);
});

test("invoice numbers starting with # count in the sequence", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.invoices.push({ ...s.invoices[0], id: "i-hash", number: "#JS007", placementId: "p-js", customer: "Jane Smith" }); } });
  expect(await page.evaluate(() => nextNo("JS"))).toBe("JS008");
});

test("an ended placement opened from the Councils tab still shows its form", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.placements.find((p) => p.id === "p-mb").active = false; } });
  await nav(page, "Councils");
  await page.locator('[data-a="ccust"][data-id="c-rw"]').click();
  await page.locator("#cc-c-rw tr[data-a=pgo]", { hasText: "Mark Brown" }).click();
  await expect(page.locator("#pf-ref")).toHaveValue("Mark Brown");
});
