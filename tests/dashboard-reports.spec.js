// Dashboard charts (progress, money expected in, ageing) and the Reports page. "Today" is Monday 21 December 2026.
const { test, expect } = require("@playwright/test");
const { openApp, nav } = require("./helpers");

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });
const list = async (page) => (await page.locator("table.il tbody tr td:first-child").allInnerTexts()).sort();
const head = (page) => page.locator("#main .c small").first();
const money = (t) => t.match(/£[\d,.]+\d/)[0];

test("December progress counts each step, and each step opens what is left", async ({ page }) => {
  await openApp(page, { mutate: (s) => {
    s.invoices.forEach((i) => { if (["i-sent", "i-appr", "i-paid", "i-canc"].includes(i.id)) i.period = "2026-12"; });
    s.placements.push({ id: "p-new", ref: "Starts Later", initials: "SL", councilId: "c-afc", weekly: 100, start: "2027-02-01", end: "", active: true });
  } });
  const step = (n) => page.locator(".ps", { hasText: n });
  await expect(page.locator(".prog")).toContainText("December progress");
  await expect(page.locator(".prog")).toContainText("3 placements in service · 4 invoices");   // not the one starting in February
  await expect(step("Invoiced")).toContainText("1 of 3"); await expect(step("Invoiced")).toContainText("2 to raise");
  await expect(step("Approved")).toContainText("3 of 4"); await expect(step("Approved")).toContainText("1 to approve");
  await expect(step("Sent")).toContainText("2 of 4"); await expect(step("Sent")).toContainText("1 to send");
  await expect(step("Paid")).toContainText("1 of 4"); await expect(step("Paid")).toContainText("1 awaiting payment");
  for (const [n, want] of [["Approved", ["JS001"]], ["Sent", ["AP001"]], ["Paid", ["SE001"]]]) {
    await step(n).click(); expect(await list(page)).toEqual(want);
    await expect(page.locator("#fp")).toHaveValue("2026-12"); await nav(page, "Dashboard");
  }
  await step("Invoiced").click();
  await expect(page.locator("#bm")).toHaveValue("2026-12");
});

test("Money expected in: every bar matches the list it opens; disputed money is left out", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.invoices.find((i) => i.id === "i-rem").dueDate = "2027-03-10"; } });
  const bars = page.locator(".xb");
  await expect(bars.locator("span")).toHaveText(["Overdue now", "This week", "From 28 Dec", "From 4 Jan", "From 11 Jan", "From 18 Jan", "From 25 Jan", "Later"]);
  await expect(bars.locator("b")).toHaveText(["£1,600.00", "£1,000.00", "£1,600.00", "£0.00", "£0.00", "£0.00", "£0.00", "£1,000.00"]);
  await expect(page.locator(".ct")).toContainText("£2,600.00");
  await expect(page.locator("#main")).toContainText("£1,000.00 in dispute is not included.");
  for (const [k, want] of [[0, ["OV001", "PP002"]], [1, ["SE002"]], [2, ["PP001", "SE001"]], [7, ["RE001"]]]) {
    const v = await bars.nth(k).locator("b").innerText();
    await bars.nth(k).click(); expect(await list(page)).toEqual(want);
    await expect(head(page)).toContainText("balance " + v); await nav(page, "Dashboard");
  }
  await bars.nth(1).click(); await expect(page.locator(".info")).toContainText("due 21 Dec 2026 to 27 Dec 2026");
  await page.locator('[data-a="xclr"]').click(); await expect(page.locator(".info")).toHaveCount(0);
  await expect(page.locator("table.il tbody tr")).toHaveCount(13);
});

test("Ageing adds up to Still to collect, and each line matches the list it opens", async ({ page }) => {
  await openApp(page, { mutate: (s) => { const by = (id) => s.invoices.find((i) => i.id === id); by("i-over").dueDate = "2026-11-10"; by("i-partover").dueDate = "2026-10-01"; } });
  const L = page.locator(".al button");
  await expect(L.locator("b")).toHaveText(["£3,600.00", "£1,000.00", "£1,000.00", "£600.00"]);
  expect(await page.locator(".ring b").innerText()).toBe(await page.locator('[data-go="open"].tile .big').innerText());
  for (const [k, want] of [[0, ["PP001", "RE001", "SE001", "SE002"]], [1, ["DI001"]], [2, ["OV001"]], [3, ["PP002"]]]) {
    await L.nth(k).click(); expect(await list(page)).toEqual(want); await nav(page, "Dashboard");
  }
});

test("Needs attention shows five, with a link to all; councils open from the keyboard", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.invoices.forEach((i) => { if (["i-sent", "i-duetoday", "i-rem"].includes(i.id)) i.dueDate = "2026-12-05"; }); } });
  const card = page.locator(".two .c").first();
  await expect(card.locator(".row")).toHaveCount(5);
  await card.getByRole("button", { name: "View all 6" }).click();
  await expect(page.locator("table.il tbody tr")).toHaveCount(6);
  await nav(page, "Dashboard");
  await page.locator('.bcr[data-c="c-afc"] button').focus(); await page.keyboard.press("Enter");
  await expect(page.locator("#fc")).toHaveValue("c-afc");
});

test("on a phone the council totals stack, with a label on each figure", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await openApp(page);
  await expect(page.locator(".bch")).toBeHidden();
  expect(await page.locator(".bcs").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.locator('.bcr[data-c="c-afc"] [data-l]').first().evaluate((e) => getComputedStyle(e, "::before").content)).toBe('"Raised"');
});

test("Reports: totals agree with the Dashboard, by month and quarter, and change with the year", async ({ page }) => {
  await openApp(page, { mutate: (s) => {
    const by = (id) => s.invoices.find((i) => i.id === id);
    by("i-paid").period = "2025-12"; by("i-paid").payments[0].date = "2026-01-15";
  } });
  await page.locator('[data-bp="y"]').selectOption("2026");
  const raised = money(await page.locator('.bct [data-l="Raised"]').innerText()), unpaid = money(await page.locator('.bct [data-l="Unpaid"]').innerText());
  await nav(page, "Reports");
  const k = page.locator("#main .f .big");
  await expect(k).toHaveText([raised, "£2,700.00", unpaid]);
  const [m, q] = [page.locator("table.rt").nth(0), page.locator("table.rt").nth(1)];
  await expect(m.locator("tbody tr").nth(0)).toHaveText("January£0.00£1,000.00");       // banked in 2026 for a 2025 invoice
  await expect(m.locator("tbody tr").nth(11)).toHaveText("December£3,100.00£800.00");
  await expect(q.locator("tbody tr")).toHaveCount(4);
  await expect(q.locator("tfoot td")).toHaveText([raised, "£2,700.00"]);
  await page.locator('#main [data-go="open"]').click();
  await expect(page.locator("#fp")).toHaveValue("2026-"); await expect(head(page)).toContainText("balance " + unpaid);
  await nav(page, "Reports"); await page.locator("#rp-y").selectOption("2025");
  await expect(k).toHaveText(["£1,000.00", "£0.00", "£0.00"]);
});

test("Dashboard and Reports work with nothing owed or raised", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.invoices = []; } });
  await expect(page.locator(".ring b")).toHaveText("£0.00");
  await expect(page.locator(".ps").nth(1)).toContainText("None yet");
  await nav(page, "Reports");
  await expect(page.locator("#main .f .big")).toHaveText(["£0.00", "£0.00", "£0.00"]);
});

test("Reports for all years: totals match the Dashboard, newest first, and export as CSV", async ({ page }) => {
  await openApp(page, { mutate: (s) => { const p = s.invoices.find((i) => i.id === "i-paid"); p.period = "2025-12"; p.payments[0].date = "2026-01-15"; } });
  const raised = money(await page.locator('.bct [data-l="Raised"]').innerText()), owed = await page.locator('[data-go="open"].tile .big').innerText();
  await nav(page, "Reports");
  await expect(page.locator("#rp-y option")).toHaveText(["All", "2026", "2025"]);
  await expect(page.locator("#rp-y")).toHaveValue("2026");
  await page.locator("#rp-y").selectOption("all");
  await expect(page.locator("#main .f .big")).toHaveText([raised, "£2,700.00", owed]);
  const y = page.locator("table.rt").nth(0), m = page.locator("table.rt").nth(1);
  await expect(y.locator("tbody tr")).toHaveText([/^2026.*£2,700\.00$/, "2025£1,000.00£0.00"]);
  await expect(y.locator("tfoot td")).toHaveText([raised, "£2,700.00"]);
  await expect(m.locator("tbody tr")).toHaveCount(13);
  await expect(m.locator("tbody th").first()).toHaveText("December 2026"); await expect(m.locator("tbody th").last()).toHaveText("December 2025");
  await page.locator('[data-a="repcsv"]').click();
  await expect.poll(() => page.evaluate(() => window.__lastDownload && window.__lastDownload.filename)).toBe("report-all-years.csv");
  expect((await page.evaluate(() => window.__lastDownload.data)).split("\n")).toHaveLength(15); // heading, 13 months, total
  await page.locator('#main [data-go="open"]').click();
  await expect(page.locator("#fp")).toHaveValue(""); await expect(head(page)).toContainText("balance " + owed);
});

test("Placement filters: one labelled box each, lined up in rows", async ({ page }) => {
  await openApp(page); await nav(page, "Placements");
  await expect(page.locator("#pl-f label")).toHaveText(["Search name", "Council", "Service", "Status", "Weekly rate from (£)", "Weekly rate to (£)", "Started on or after", "Started on or before"]);
  const box = await page.locator("#pl-f input, #pl-f select").evaluateAll((L) => L.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }));
  expect(new Set(box.slice(0, 4).map(String)).size).toBe(1); expect(new Set(box.slice(4).map(String)).size).toBe(1);
});
