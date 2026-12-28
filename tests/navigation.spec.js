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

test("back and forward follow the menu and the Dashboard boxes", async ({ page }) => {
  await openApp(page);
  const start = await page.evaluate(() => history.length);
  await nav(page, "Councils");
  await nav(page, "Reports");
  await nav(page, "Reports"); // the same page again adds no extra step
  await nav(page, "Dashboard");
  await page.locator('.tile[data-go="Overdue"]').click();
  await onTab(page, "inv");
  expect(await page.evaluate(() => history.length)).toBe(start + 4);
  for (const v of ["dash", "reports", "councils", "dash"]) { await page.goBack(); await onTab(page, v); }
  for (const v of ["councils", "reports"]) { await page.goForward(); await onTab(page, v); }
  expect(page.__errors).toEqual([]);
});

test("a page someone can't see falls back to the Dashboard", async ({ page }) => {
  await openApp(page, { role: "contributor" });
  await page.goto("http://tpp.test/#activity");
  await page.reload();
  await onTab(page, "dash");
  await expect(page.locator('#nav button[data-v="activity"]')).toHaveCount(0);
  expect(page.__errors).toEqual([]);
});

test.describe("Menu", () => {
  test("on a computer it sits down the left, with the page beside it", async ({ page }) => {
    await openApp(page);
    await expect(page.locator("#menu")).toBeHidden();
    const h = await page.locator("header").boundingBox(), m = await page.locator("#main").boundingBox();
    expect(h.x + h.width).toBeLessThan(m.x + 17); expect(h.height).toBeGreaterThan(800);
    await expect(page.locator('#nav [aria-current="page"]')).toHaveText("Dashboard");
  });
  test("starts open, folds to icons to give the page more room, and remembers the choice", async ({ page }) => {
    await openApp(page);
    const left = async () => (await page.locator("#main .tile").first().boundingBox()).x;
    const edge = async () => { const h = await page.locator("header").boundingBox(); return h.x + h.width; };
    await expect(page.locator("#fold")).toHaveAttribute("aria-expanded", "true");
    expect(await left() - await edge()).toBeLessThanOrEqual(18);
    await page.setViewportSize({ width: 1850, height: 900 });                       // still close on a wide screen
    expect(await left() - await edge()).toBeLessThanOrEqual(18);
    await page.locator("#fold").click();
    await expect.poll(edge).toBeLessThan(100); await expect.poll(async () => await left() - await edge()).toBeLessThanOrEqual(18);
    await page.getByRole("button", { name: "Placements" }).click(); await onTab(page, "placements");   // icons keep their names
    await page.reload();
    await expect(page.locator("#fold")).toHaveAttribute("aria-expanded", "false");
    await page.locator("#fold").click(); await expect.poll(edge).toBeGreaterThan(200);
  });
  test("on a phone it opens from a button and closes after choosing a page", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openApp(page);
    await expect(page.locator("#nav")).toBeHidden();
    await page.locator("#menu").click();
    await expect(page.locator("#nav")).toBeVisible(); await expect(page.locator("#who")).toBeVisible();
    await page.keyboard.press("Escape"); await expect(page.locator("#nav")).toBeHidden();
    await page.locator("#menu").click(); await page.locator('#nav [data-v="placements"]').click();
    await expect(page.locator("#nav")).toBeHidden();
    await expect(page.locator(".pt h1")).toHaveText("Placements");
  });
  test("no page runs off the side, on a phone, tablet or computer", async ({ page }) => {
    test.slow(); // many pages and widths
    await openApp(page, { role: "admin" });
    for (const width of [390, 800, 910, 1010, 1160, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const v of ["dash", "inv", "batch", "reports", "councils", "placements", "settings", "auto", "activity", "help"]) {
        await page.evaluate((h) => { location.hash = h; }, v);
        await onTab(page, v);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${v} at ${width}px`).toBeLessThanOrEqual(0);
        if (v === "inv") expect(await page.locator(".ilw").evaluate((e) => e.scrollWidth - e.clientWidth), `invoice table at ${width}px`).toBeLessThanOrEqual(1);
      }
    }
  });
  test("Dashboard buttons: Record payment and Raise invoices", async ({ page }) => {
    await openApp(page);
    await page.locator('.welcome [data-a="alopen"]').click(); await expect(page.locator("#dlg")).toBeVisible();
    await page.evaluate(() => document.querySelector("#dlg").close());
    await page.locator('.welcome [data-v="batch"]').click(); await onTab(page, "batch");
  });
});
