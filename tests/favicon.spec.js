const { test, expect } = require("@playwright/test");
const { openApp } = require("./helpers");
test("the tab has the TPP icon", async ({ page }) => {
  await openApp(page);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "favicon.svg");
  const svg = await page.evaluate(() => fetch("favicon.svg").then((r) => (r.ok ? r.text() : "")));
  expect(svg).toContain(">TPP</text>");
});
