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

test.describe("Invoices table", () => {
  const nums = (page) => page.locator("table.il tbody tr td:first-child").allInnerTexts();
  const head = (page, name) => page.locator("table.il th button", { hasText: name });
  const set = (s) => { // four invoices with easy-to-check order
    const pick = { "i-sent": ["AB2", "Zoe", "2026-10", "2026-12-30", 300], "i-over": ["AB10", "Adam", "2026-12", "2026-12-20", 200], "i-paid": ["AB1", "Mia", "2026-11", "2026-12-01", 1000], "i-draft": ["AB3", "Ben", "2026-11", "2027-01-05", 50] };
    s.invoices = s.invoices.filter((i) => pick[i.id]).map((i) => { const [number, customer, period, dueDate, amount] = pick[i.id]; return { ...i, number, customer, period, dueDate, amount, lines: [{ d: "x", amount, mode: "fixed" }] }; });
  };

  test("eight headings; newest service month first; headings sort and reverse", async ({ page }) => {
    await openApp(page, { mutate: set }); await nav(page, "Invoices");
    await expect(page.locator("table.il th")).toHaveText(["Number", "Customer", "Council", "Service month ▼", "Due date", "Total", "Balance", "Status"]);
    expect(await nums(page)).toEqual(["AB10", "AB3", "AB1", "AB2"]);
    await head(page, "Number").click();
    expect(await nums(page)).toEqual(["AB1", "AB2", "AB3", "AB10"]);   // 10 comes after 3
    await expect(head(page, "Number")).toBeFocused();
    await expect(page.locator("table.il th").first()).toHaveAttribute("aria-sort", "ascending");
    await head(page, "Number").click();
    expect(await nums(page)).toEqual(["AB10", "AB3", "AB2", "AB1"]);
    await head(page, "Customer").click();
    expect(await nums(page)).toEqual(["AB10", "AB3", "AB1", "AB2"]);
    await head(page, "Due date").click();
    expect(await nums(page)).toEqual(["AB1", "AB10", "AB2", "AB3"]);
    await head(page, "Total").click();
    expect(await nums(page)).toEqual(["AB3", "AB10", "AB2", "AB1"]);
    await head(page, "Balance").click();                               // AB1 is paid, so £0 owed
    expect(await nums(page)).toEqual(["AB1", "AB3", "AB10", "AB2"]);
  });
  test("the order is kept while searching and after opening an invoice; overdue dates are red", async ({ page }) => {
    await openApp(page, { mutate: set }); await nav(page, "Invoices");
    await head(page, "Total").click();
    await page.locator("#q").pressSequentially("AB1");
    expect(await nums(page)).toEqual(["AB10", "AB1"]);
    await expect(page.locator('tr[data-i="i-over"] td.late')).toHaveText("20 Dec 2026");
    await expect(page.locator('tr[data-i="i-paid"] td.late')).toHaveCount(0);
    await page.locator('tr[data-i="i-over"]').click();
    await expect(page.locator("#dlg")).toContainText("AB10");
    await page.locator('#dlg [data-a="x"]').click();
    expect(await nums(page)).toEqual(["AB10", "AB1"]);
  });
  test("on a phone: cards with a Sort by list, and nothing runs off the side", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openApp(page, { mutate: set }); await nav(page, "Invoices");
    await expect(page.locator("table.il thead")).toBeHidden();
    await page.locator("#isel").selectOption({ label: "Balance, highest first" });
    expect(await nums(page)).toEqual(["AB2", "AB10", "AB3", "AB1"]);
    expect(await page.locator("table.il").evaluate((t) => t.scrollWidth <= t.clientWidth + 1 && t.getBoundingClientRect().right <= innerWidth)).toBe(true);
  });
});

test("Dashboard counts drafts and approved invoices separately, matching the Invoices filter", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.invoices.forEach((i) => { if (i.status === "Draft") i.status = "Approved"; }); } });
  const n = await page.evaluate(() => S.invoices.filter((i) => i.status === "Approved").length);
  expect(n).toBeGreaterThan(0);
  const tile = page.locator(".g.k > .c", { hasText: "Not yet sent" });
  await expect(tile.locator(".big")).toHaveText(String(n));
  await expect(tile).toContainText(`0 to approve · ${n} to send`);
  await nav(page, "Invoices");
  await page.locator("#fs").selectOption("Approved");
  await expect(page.locator("table.il tbody tr")).toHaveCount(n);
  await page.locator("#fs").selectOption("Draft");
  await expect(page.locator("table.il tbody tr")).toHaveCount(0);
});

test.describe("Dashboard figures open the matching invoices", () => {
  const tile = (page, name) => page.locator("button.tile", { hasText: name });
  const list = (page) => page.locator("table.il tbody tr td:first-child").allInnerTexts();
  const rem = (amount) => [{ date: "2026-12-10", amount, ref: "RA" }];
  const set = (s) => { // remittances on invoices whose status is not "Remitted"
    const by = (id) => s.invoices.find((i) => i.id === id);
    by("i-over").remittances = rem(600);                                              // Overdue
    by("i-part").remittances = rem(1000);                                             // Part-paid: 400 banked, 600 awaited
    by("i-disp").remittances = rem(250);                                              // Disputed
    by("i-paid").remittances = rem(1000);                                             // Paid: nothing awaited
    by("i-canc").remittances = rem(1000);                                             // Cancelled: not counted
  };

  test("Remitted, not in bank agrees with the Invoices tab, whatever the status", async ({ page }) => {
    await openApp(page, { mutate: set });
    await expect(tile(page, "Remitted, not in bank").locator(".big")).toHaveText("£2,450.00");
    await expect(tile(page, "Remitted, not in bank")).toContainText("4 invoices");
    await tile(page, "Remitted, not in bank").click();
    await expect(page.locator("#fs")).toHaveValue("rnb");
    expect((await list(page)).sort()).toEqual(["DI001", "OV001", "PP001", "RE001"]);
    await expect(page.locator("#main")).toContainText("4 invoices · £2,450.00 remitted, not in bank");
    await expect(page.locator('tr[data-i="i-over"]')).toContainText("£600.00 remitted");
  });

  test("every figure shows the same amount and invoices after clicking", async ({ page }) => {
    await openApp(page, { mutate: set });
    for (const [name, value, text] of [["Still to collect", "open", "balance "], ["Overdue", "Overdue", "balance "], ["Banked this month", "mon", ""], ["Not yet sent", "uns", ""]]) {
      await nav(page, "Dashboard");
      const big = await tile(page, name).locator(".big").innerText();
      await tile(page, name).click();
      await expect(page.locator("#fs")).toHaveValue(value);
      if (value === "uns") await expect(page.locator("table.il tbody tr")).toHaveCount(Number(big));
      else await expect(page.locator("#main")).toContainText(text + big);
    }
  });

  test("a figure clears old filters, and works from the keyboard", async ({ page }) => {
    await openApp(page, { mutate: set }); await nav(page, "Invoices");
    await page.locator("#q").fill("zzz"); await nav(page, "Dashboard");
    await tile(page, "Overdue").focus(); await page.keyboard.press("Enter");
    await expect(page.locator("#q")).toHaveValue("");
    expect((await list(page)).sort()).toEqual(["OV001", "PP002"]);
  });
});

test("Invoices: service month filter, and the buttons on their own row", async ({ page }) => {
  await openApp(page, { mutate: (s) => { s.invoices.forEach((i) => { i.period = "2026-11"; }); s.invoices[0].period = "2026-12"; s.invoices[1].period = "2025-12"; } });
  await nav(page, "Invoices");
  await expect(page.locator("#fp option")).toHaveText(["All", "All of 2026", "December 2026", "November 2026", "All of 2025", "December 2025"]);
  const n = page.locator("table.il tbody tr"), total = await n.count();
  await page.locator("#fp").selectOption("2026-12"); await expect(n).toHaveCount(1);
  await expect(page.locator("#fp")).toBeFocused();
  await page.locator("#fp").selectOption("2026-"); await expect(n).toHaveCount(total - 1);
  await page.locator("#fp").selectOption("2026-11"); await page.locator("#fs").selectOption("Paid"); await expect(n).toHaveCount(2);
  await page.locator("#fs").selectOption(""); await page.locator("#fp").selectOption(""); await expect(n).toHaveCount(total);
  const f = await page.locator("#fc").boundingBox(), b = await page.locator('[data-a="alopen"]').boundingBox(), c = await page.locator('[data-a="csv"]').boundingBox();
  expect(b.y).toBeGreaterThan(f.y + f.height); expect(Math.abs(b.y - c.y)).toBeLessThan(2);
  // A period chosen on the Dashboard carries over, including "December, all years"
  await nav(page, "Dashboard");
  await page.locator('[data-bp="m"]').selectOption("12");
  await page.locator('.bcr[data-c="c-afc"]').click();
  await expect(page.locator("#fp option:checked")).toHaveText("December (all years)");
  await expect(n).toHaveCount(2);
});
