// Raise invoices → Single invoice
const { test, expect } = require("@playwright/test");
const { openApp, openSingle, field, setField, toastOpen, expectToast, mockAll } = require("./helpers");

async function pick(page, council, placement) {
  await setField(page, "councilId", council);
  if (placement) await setField(page, "placementId", placement);
}
const calcWeekly = (p) => p.locator('[data-w="weekly"]');
const calcDays = (p) => p.locator('[data-w="days"]');
const desc0 = (p) => p.locator('textarea[data-l="0"][data-k="d"]');

test.beforeEach(async ({ page }) => { await openApp(page); await openSingle(page); });
test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

test.describe("Council and contact", () => {
  test("council starts blank and the contact panel asks you to choose", async ({ page }) => {
    await expect(field(page, "councilId")).toHaveValue("");
    await expect(page.locator("#rf")).toContainText("Choose a council above");
    await expect(page.locator("#rf")).not.toContainText("Achieving for Children");
  });
  test("creating without a council is refused", async ({ page }) => {
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "Choose a council.");
  });
  test("choosing a council shows its contact details", async ({ page }) => {
    await pick(page, "c-afc");
    await expect(page.locator("#rf")).toContainText("Achieving for Children");
    await expect(page.locator("#rf")).toContainText("TW1 3BZ");
  });
});

test.describe("Placement, calculator and description", () => {
  test("picking a placement prefills the calculator but not the description", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await expect(calcWeekly(page)).toHaveValue("700");
    await expect(calcDays(page)).toHaveValue("31");
    await expect(page.locator("#rcalc")).toHaveText("£3,100.00");
    await expect(desc0(page)).toHaveValue("");
    await expect(field(page, "customer")).toHaveValue("Jane Smith");
    await expect(field(page, "number")).toHaveValue("JS002");
    await expect(field(page, "po")).toHaveValue("PO-JS");
  });
  test("one-off invoice (no placement): calculator days = whole month, rate empty", async ({ page }) => {
    await pick(page, "c-afc");
    await expect(calcWeekly(page)).toHaveValue("");
    await expect(calcDays(page)).toHaveValue("31");
  });
  test("Add as line writes the line with the service period and totals update", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await page.locator('[data-a="rcalc"]').click();
    await expect(desc0(page)).toHaveValue("Jane Smith — Accommodation and Support, 1 Dec 2026 to 31 Dec 2026 (£700.00/wk × 31 days ÷ 7)");
    await expect(page.locator("#la-0")).toHaveText("3,100.00");
    await expect(page.locator("#rtot")).toHaveText("3,100.00");
    await expect(page.locator('textarea[data-k="d"]')).toHaveCount(1); // replaced the empty first line
  });
  test("typing over the calculator is kept when other fields change", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await calcWeekly(page).fill("500");
    await field(page, "ref").fill("REF-1");
    await expect(calcWeekly(page)).toHaveValue("500");
    await expect(page.locator("#rcalc")).toHaveText("£2,214.29");
  });
  test("changing the service month refills the calculator", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await calcWeekly(page).fill("500");
    await setField(page, "period", "2026-11");
    await expect(calcWeekly(page)).toHaveValue("700");
    await expect(calcDays(page)).toHaveValue("30");
  });
  test("Add as line with no rate is refused", async ({ page }) => {
    await pick(page, "c-afc");
    await page.locator('[data-a="rcalc"]').click();
    await expectToast(page, "Enter a weekly rate and days above zero.");
  });
});

test.describe("Service period", () => {
  test("defaults to the whole month", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await expect(field(page, "from")).toHaveValue("2026-12-01");
    await expect(field(page, "to")).toHaveValue("2026-12-31");
    await expect(page.locator("#rdays")).toHaveText("31");
  });
  test("narrowing the dates changes the days and the line", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await setField(page, "from", "2026-12-21");
    await expect(page.locator("#rdays")).toHaveText("11");
    await expect(calcDays(page)).toHaveValue("11");
    await page.locator('[data-a="rcalc"]').click();
    await expect(desc0(page)).toHaveValue(/21 Dec 2026 to 31 Dec 2026 \(£700\.00\/wk × 11 days ÷ 7\)/);
    await expect(page.locator("#la-0")).toHaveText("1,100.00");
  });
  test("placement starting mid-month starts the period on its start date", async ({ page }) => {
    await pick(page, "c-afc", "p-tc");
    await expect(field(page, "from")).toHaveValue("2026-12-21");
    await expect(page.locator("#rdays")).toHaveText("11");
    await page.locator('[data-a="rcalc"]').click();
    await expect(page.locator("#la-0")).toHaveText("738.57");
  });
  test("placement ending mid-month ends the period on its end date", async ({ page }) => {
    await pick(page, "c-rw", "p-mb");
    await expect(field(page, "to")).toHaveValue("2026-12-10");
    await expect(page.locator("#rdays")).toHaveText("10");
  });
  test("month the placement isn't active in: warning shown, then cleared on a valid month", async ({ page }) => {
    await pick(page, "c-afc", "p-tc");
    await setField(page, "period", "2026-11");
    const warn = page.locator(".warn", { hasText: "isn't active in" });
    await expect(warn).toContainText("starts on 21 Dec 2026");
    await expect(warn).toContainText("November 2026");
    await expect(field(page, "from")).toHaveValue("");
    await expect(page.locator("#rdays")).toHaveText("0");
    await setField(page, "period", "2026-12");
    await expect(warn).toHaveCount(0);
    await expect(field(page, "from")).toHaveValue("2026-12-21");
  });
  test("'to' before 'from' is refused", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await setField(page, "from", "2026-12-20");
    await setField(page, "to", "2026-12-10");
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "before the 'from' date");
  });
  test("dates outside the service month are refused", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await setField(page, "from", "2026-11-30");
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "must be inside the service month");
  });
});

test.describe("Issue date and due date", () => {
  test("issue date defaults to today, even for a past month", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await expect(field(page, "invoiceDate")).toHaveValue("2026-12-21");
    await setField(page, "period", "2026-10");
    await expect(field(page, "invoiceDate")).toHaveValue("2026-12-21");
    await expect(field(page, "dueDate")).toHaveValue("2027-01-05");
  });
  test("days rule: due = issue date + council days", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await expect(field(page, "dueDate")).toHaveValue("2027-01-05");
  });
  test("month-end rule: due at end of the current service month", async ({ page }) => {
    await pick(page, "c-rw", "p-mb");
    await expect(field(page, "dueDate")).toHaveValue("2026-12-31");
  });
  test("month-end rule for a past month falls back to council days", async ({ page }) => {
    await pick(page, "c-rw", "p-mb");
    await setField(page, "period", "2026-11");
    await expect(field(page, "dueDate")).toHaveValue("2027-01-05");
  });
  test("due date before issue date is refused", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await field(page, "dueDate").fill("2026-12-01");
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "due date is before the invoice date");
  });
});

test.describe("Future months (bill in advance)", () => {
  test("future month is blocked until 'bill in advance' is ticked, and is recorded", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await setField(page, "period", "2027-01");
    await expect(page.locator("#radv")).toBeVisible();
    await page.locator('[data-a="rcalc"]').click();
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "is in the future");
    expect((await mockAll(page, "invoices")).length).toBe(13);
    await page.locator("#radv").check();
    await page.locator('[data-a="rcreate"]').click();
    await expect(page.locator("#dlg")).toBeVisible();
    const made = (await mockAll(page, "invoices")).find((i) => i.period === "2027-01");
    expect(made).toBeTruthy();
    expect(made.history.map((h) => h.t)).toContain("Billed in advance for January 2027");
  });
  test("current and past months show no tick box", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await expect(page.locator("#radv")).toHaveCount(0);
    await setField(page, "period", "2026-11");
    await expect(page.locator("#radv")).toHaveCount(0);
  });
});

test.describe("Creating the draft", () => {
  test("saves a correct Draft with service dates, today's issue date and due date", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await setField(page, "period", "2026-11");
    await page.locator('[data-a="rcalc"]').click();
    await page.locator('[data-a="rcreate"]').click();
    await expect(page.locator("#dlg")).toBeVisible();
    await expect(page.locator("#dlg")).toContainText("JS002");
    const made = (await mockAll(page, "invoices")).find((i) => i.number === "JS002");
    expect(made).toMatchObject({ status: "Draft", period: "2026-11", from: "2026-11-01", to: "2026-11-30", invoiceDate: "2026-12-21", dueDate: "2027-01-05", amount: 3000, councilId: "c-afc", placementId: "p-js" });
  });
  test("double billing: warns when the placement already has an invoice for the month", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await page.locator('[data-a="rcalc"]').click();
    await page.locator('[data-a="rcreate"]').click();
    await expect(page.locator("#ask")).toContainText("already exists (JS001)");
    await page.locator("#askN").click();
    expect((await mockAll(page, "invoices")).filter((i) => i.placementId === "p-js" && i.period === "2026-12").length).toBe(1);
  });
  test("duplicate invoice number is refused", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await field(page, "number").fill("SE001");
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "SE001 is already used");
  });
  test("line without a description is refused", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await page.locator('input[data-l="0"][data-k="unit"]').fill("100");
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "Every line needs a description.");
  });
  test("zero total is refused", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await desc0(page).fill("Something");
    await page.locator('input[data-l="0"][data-k="unit"]').fill("0");
    await page.locator('[data-a="rcreate"]').click();
    await expectToast(page, "Total must be above £0");
  });
  test("Clear form resets everything back to blank", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await page.locator('[data-a="rclear"]').click();
    await expect(field(page, "councilId")).toHaveValue("");
    await expect(field(page, "customer")).toHaveValue("");
  });
});

test.describe("Messages", () => {
  test("an error pop-up closes as soon as the service month changes", async ({ page }) => {
    await page.locator('[data-a="rcreate"]').click();
    expect(await toastOpen(page)).toBe(true);
    await setField(page, "period", "2026-11");
    expect(await toastOpen(page)).toBe(false);
  });
  test("an error pop-up closes when the service dates change", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await setField(page, "from", "2026-11-30");
    await page.locator('[data-a="rcreate"]').click();
    expect(await toastOpen(page)).toBe(true);
    await setField(page, "from", "2026-12-01");
    expect(await toastOpen(page)).toBe(false);
  });
});

test.describe("Layout", () => {
  test("calculator sits above the description table", async ({ page }) => {
    const calc = await page.locator('[data-a="rcalc"]').boundingBox();
    const table = await page.locator("table.xi").boundingBox();
    expect(calc.y).toBeLessThan(table.y);
  });
  test("description table: header and cells line up and rows are vertically centred", async ({ page }) => {
    await pick(page, "c-afc", "p-js");
    await page.locator('[data-a="rcalc"]').click();
    const m = await page.evaluate(() => {
      const t = document.querySelector("table.xi");
      const ths = [...t.querySelectorAll("thead th")].map((e) => e.getBoundingClientRect());
      const tds = [...t.querySelectorAll("tbody tr:first-child td")];
      const boxes = tds.map((e) => e.getBoundingClientRect());
      const centre = (r) => r.top + r.height / 2;
      const content = tds.map((td) => { const c = td.querySelector("textarea,input,.xamt") || td; return centre(c.getBoundingClientRect()); });
      const textCentres = tds.map((td) => { const r = document.createRange(); r.selectNodeContents(td); const b = r.getBoundingClientRect(); return centre(b); });
      const amt = document.querySelector(".xamt"); const b = amt.querySelector("b").getBoundingClientRect(), btn = amt.querySelector("button").getBoundingClientRect();
      return {
        cols: ths.map((h, i) => [Math.round(h.left), Math.round(boxes[i].left), Math.round(h.right), Math.round(boxes[i].right)]),
        rowCentre: centre(boxes[0]), content, textCentres,
        amtGap: Math.abs(centre(b) - centre(btn)),
        rightAligned: ["qty", "unit"].map((k) => getComputedStyle(t.querySelector(`input[data-k="${k}"]`)).textAlign),
        overflow: t.getBoundingClientRect().right - t.parentElement.getBoundingClientRect().right,
      };
    });
    for (const [hl, dl, hr, dr] of m.cols) { expect(Math.abs(hl - dl)).toBeLessThanOrEqual(1); expect(Math.abs(hr - dr)).toBeLessThanOrEqual(1); }
    for (const c of m.content) expect(Math.abs(c - m.rowCentre)).toBeLessThanOrEqual(3);
    for (const c of m.textCentres) expect(Math.abs(c - m.rowCentre)).toBeLessThanOrEqual(3);
    expect(m.amtGap).toBeLessThanOrEqual(3);
    expect(m.rightAligned).toEqual(["right", "right"]);
    expect(m.overflow).toBeLessThanOrEqual(1);
  });
});
