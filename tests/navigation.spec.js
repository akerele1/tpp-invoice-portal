// Pages remember where you are (refresh stays put) and the name/logo go to the Dashboard.
const { test, expect } = require("@playwright/test");
const { openApp, nav } = require("./helpers");

const onTab = (page, v) => expect(page.locator(`#nav button[data-v="${v}"]`)).toHaveClass(/on/);

test("refreshing keeps you on the same page", async ({ page }) => {
  await openApp(page);
  for (const [label, v] of [["Invoices", "inv"], ["Placements", "placements"], ["Settings", "settings"], ["Activity log", "activity"], ["How to use", "help"]]) {
    await nav(page, label);
    await expect(page).toHaveURL(new RegExp("#" + v + "$"));
    await page.reload();
    await onTab(page, v);
  }
  expect(page.__errors).toEqual([]);
});

test("the name and logo at the top left go to the Dashboard from any page", async ({ page }) => {
  await openApp(page);
  await nav(page, "Councils");
  await onTab(page, "councils");
  await page.locator("header a.brand h1").click();
  await onTab(page, "dash");
  await expect(page.locator(".welcome")).toBeVisible();
  await nav(page, "Invoices");
  await page.locator(".row[data-i]").first().click();
  await expect(page.locator("#dlg")).toBeVisible();
  await page.evaluate(() => document.querySelector("#dlg").close()); // dialogs cover the header; close first
  await page.locator("#hlogo").click();
  await onTab(page, "dash");
  expect(page.__errors).toEqual([]);
});

test("the browser back button moves between pages", async ({ page }) => {
  await openApp(page);
  await nav(page, "Invoices");
  await page.locator("header a.brand").click();
  await onTab(page, "dash");
  await page.goBack();
  await onTab(page, "inv");
});

test("a page someone can't see falls back to the Dashboard", async ({ page }) => {
  await openApp(page, { role: "contributor" });
  await page.goto("http://tpp.test/#activity");
  await page.reload();
  await onTab(page, "dash");
  await expect(page.locator('#nav button[data-v="activity"]')).toHaveCount(0);
  expect(page.__errors).toEqual([]);
});
