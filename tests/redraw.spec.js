// Background reloads (timer + other people's saves) must never undo what the user is doing on screen,
// and the activity log must show other people's actions and sign-ins.
const { test, expect } = require("@playwright/test");
const { openApp, nav, openBatch } = require("./helpers");

const colleagueSaves = (page, path, change) => page.evaluate(([p, c]) => window.__mock.external(p, Object.assign(window.__mock.get(p), c)), [path, change]);
const timerReload = (page) => page.evaluate(() => window.__mock.reload());
const settle = (page) => page.waitForTimeout(300);

test("a timed reload that brings nothing new doesn't redraw the page", async ({ page }) => {
  await openApp(page); await nav(page, "Invoices");
  await page.evaluate(() => document.querySelector("#main > *").setAttribute("data-marker", "1"));
  await timerReload(page); await settle(page);
  await expect(page.locator("#main [data-marker]")).toHaveCount(1);
  // …but a real change does redraw
  await colleagueSaves(page, "invoices/i-sent", { customer: "Renamed By Colleague" }); await settle(page);
  await expect(page.locator("#main [data-marker]")).toHaveCount(0);
  await expect(page.locator("#main")).toContainText("Renamed By Colleague");
});

test("Dashboard data-check lists stay open or closed as you left them", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.placements.push({ id: "p-x1", ref: "No Rate One", initials: "NO", councilId: "c-afc", weekly: 0, start: "2026-01-01", active: true }); } });
  const d = page.locator("#main details").first();
  await expect(d).toBeVisible();
  const was = await d.evaluate((e) => e.open);
  await d.locator("summary").click();
  await colleagueSaves(page, "councils/c-rw", { address: "2 New Road" }); await settle(page);
  expect(await page.locator("#main details").first().evaluate((e) => e.open)).toBe(!was);
});

test("How to use sections stay open while data reloads", async ({ page }) => {
  await openApp(page); await nav(page, "How to use");
  const d = page.locator("#main details.hlp").nth(2);
  await d.locator("summary").click();
  await expect(d).toHaveJSProperty("open", true);
  await colleagueSaves(page, "councils/c-rw", { address: "3 New Road" }); await settle(page);
  await expect(page.locator("#main details.hlp").nth(2)).toHaveJSProperty("open", true);
});

test("invoice pop-up: a half-typed remittance survives someone else's save", async ({ page }) => {
  await openApp(page); await nav(page, "Invoices");
  await page.locator('.row[data-i="i-sent"]').click();
  await page.locator('#dlg [data-a="remit"]').click();
  await page.locator("#fa").fill("250"); await page.locator("#fn").fill("RA-77");
  // a change to another invoice: nothing happens to the pop-up
  await colleagueSaves(page, "invoices/i-over", { notes: "x" }); await settle(page);
  await expect(page.locator("#fa")).toHaveValue("250");
  await expect(page.locator("#dchg")).toHaveCount(0);
  // a change to this invoice: the form is kept and a note explains
  await colleagueSaves(page, "invoices/i-sent", { po: "PO-NEW" }); await settle(page);
  await expect(page.locator("#fa")).toHaveValue("250");
  await expect(page.locator("#fn")).toHaveValue("RA-77");
  await expect(page.locator("#dchg")).toContainText("Someone has just changed this invoice");
  // a plain timer reload: still there
  await timerReload(page); await settle(page);
  await expect(page.locator("#fa")).toHaveValue("250");
});

test("invoice pop-up: after your own save it updates as before", async ({ page }) => {
  await openApp(page); await nav(page, "Invoices");
  await page.locator('.row[data-i="i-sent"]').click();
  await page.locator('#dlg [data-a="remit"]').click();
  await page.locator("#fa").fill("100");
  await page.locator('#dlg [data-a="go"]').click();
  await expect(page.locator("#dlg")).toContainText("Remittance £100");
  await expect(page.locator("#fa")).toHaveCount(0);
});

test("monthly batch: your ticks and 'bill in advance' survive a reload", async ({ page }) => {
  await openApp(page); await openBatch(page);
  const box = page.locator("[data-p]:not([disabled])").first();
  const id = await box.getAttribute("data-p");
  await box.uncheck();
  await colleagueSaves(page, "councils/c-rw", { address: "4 New Road" }); await settle(page);
  await expect(page.locator(`[data-p="${id}"]`)).not.toBeChecked();
});

test("Invoices search: typing isn't interrupted by a reload", async ({ page }) => {
  await openApp(page); await nav(page, "Invoices");
  await page.locator("#q").click(); await page.keyboard.type("SE");
  await colleagueSaves(page, "councils/c-rw", { address: "5 New Road" }); await settle(page);
  await page.keyboard.type("0");
  await expect(page.locator("#q")).toHaveValue("SE0");
  await expect(page.locator("#q")).toBeFocused();
});

test("Placements: a half-typed rate filter keeps focus through a reload", async ({ page }) => {
  await openApp(page); await nav(page, "Placements");
  await page.locator("#pq-rmin").click(); await page.keyboard.type("40");
  await colleagueSaves(page, "councils/c-rw", { address: "6 New Road" }); await settle(page);
  await page.keyboard.type("0");
  await expect(page.locator("#pq-rmin")).toHaveValue("400");
});

test.describe("Activity log", () => {
  test("shows a colleague's save by itself while the page is open", async ({ page }) => {
    await openApp(page); await nav(page, "Activity log");
    await expect(page.locator("#main")).toContainText("No activity found");
    await colleagueSaves(page, "councils/c-rw", { address: "7 New Road" });
    await expect(page.locator("table.ht")).toContainText("colleague@example.test", { timeout: 5000 });
    await expect(page.locator("table.ht")).toContainText("Council Richmond & Wandsworth");
  });

  test("Person filter searches the whole history, not just the newest 100", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      window.__TEAM = [{ email: "david@example.test", name: "David", role: "editor", active: true }];
      window.__mock.auditAdd({ at: "2026-12-01T09:00:00.000Z", actor: "david@example.test", action: "UPDATE", path: "invoices/i-sent" });
      for (let k = 0; k < 150; k++) window.__mock.auditAdd({ at: new Date(Date.UTC(2026, 11, 20, 0, k)).toISOString(), actor: "test@example.test", action: "INSERT", path: "invoices/i-over" });
    });
    await nav(page, "Activity log");
    await expect(page.locator("table.ht tr")).toHaveCount(101);
    await expect(page.locator("table.ht")).not.toContainText("david@example.test");
    await page.locator("#act-w").selectOption("david@example.test");
    await expect(page.locator("table.ht tr")).toHaveCount(2);
    await expect(page.locator("table.ht")).toContainText("Invoice SE001");
  });

  test("sign-ins, refused sign-ins and automatic entries are labelled", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      window.__mock.auditAdd({ actor: "david@example.test", action: "SIGN_IN", path: "sign-in/david@example.test" });
      window.__mock.auditAdd({ actor: "referrals@example.test", action: "SIGN_IN_REFUSED", path: "sign-in/referrals@example.test" });
      window.__mock.auditAdd({ actor: "", action: "UPDATE", path: "settings/main" });
    });
    await nav(page, "Activity log");
    const t = page.locator("table.ht");
    await expect(t).toContainText("Signed in");
    await expect(t).toContainText("Sign-in refused — not on the team");
    await expect(t).toContainText("Automatic (system)");
    await page.locator("#act-k").selectOption("signin");
    await expect(page.locator("table.ht tr")).toHaveCount(3);
    await page.locator("#act-k").selectOption("");
    await page.locator("#act-w").selectOption("~auto");
    await expect(page.locator("table.ht tr")).toHaveCount(2);
    await expect(t).toContainText("Settings");
  });
});
