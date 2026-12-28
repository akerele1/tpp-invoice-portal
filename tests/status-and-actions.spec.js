// Invoice statuses (unpaid / outstanding / overdue), the payment workflow,
// deleting drafts, cancelling, and what each role may do.
const { test, expect } = require("@playwright/test");
const { openApp, nav, openSingle, openBatch, expectToast, mockAll } = require("./helpers");

const tag = (page, id) => page.locator(`.row[data-i="${id}"] .tag`);
const dlgTag = (page) => page.locator("#dlg .dh .tag");
const act = (page, a) => page.locator(`#dlg [data-a="${a}"]`);
async function openInvoice(page, id) { await nav(page, "Invoices"); await page.locator(`.row[data-i="${id}"]`).click(); await expect(page.locator("#dlg")).toBeVisible(); }
async function money(page, a, amount) {
  await act(page, a).click();
  await page.locator("#fa").fill(String(amount));
  await page.locator('#dlg [data-a="go"]').click();
}

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

test.describe("Status rules (today = 21 Dec 2026)", () => {
  test.beforeEach(async ({ page }) => { await openApp(page); await nav(page, "Invoices"); });
  const expected = {
    "i-draft": "Draft", "i-appr": "Approved", "i-sent": "Sent", "i-duetoday": "Sent", "i-over": "Overdue",
    "i-rem": "Remitted", "i-part": "Part-paid", "i-partover": "Overdue", "i-paid": "Paid", "i-credit": "Paid",
    "i-disp": "Disputed", "i-canc": "Cancelled",
  };
  for (const [id, s] of Object.entries(expected)) {
    test(`${id} shows ${s}`, async ({ page }) => { await expect(tag(page, id)).toHaveText(s); });
  }
  test("Overdue invoices put a dot on the Invoices tab", async ({ page }) => {
    await expect(page.locator('#nav button[data-v="inv"]')).toContainText("2"); // how many are overdue;
  });
});

test("an invoice becomes Overdue the day after its due date", async ({ page }) => {
  await openApp(page, { today: "2026-12-22" });
  await nav(page, "Invoices");
  await expect(tag(page, "i-duetoday")).toHaveText("Overdue");
  await expect(tag(page, "i-sent")).toHaveText("Sent");
});

test.describe("Payment workflow", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page, { mutate: (s) => s.invoices.push({ ...s.invoices[1], id: "i-flow", number: "FL001", status: "Draft", dueDate: "2027-01-10", amount: 1000 }) });
  });
  test("Draft → Approved → Sent → Remitted → Part-paid → Paid", async ({ page }) => {
    await openInvoice(page, "i-flow");
    await expect(dlgTag(page)).toHaveText("Draft");
    await act(page, "appr").click(); await expect(dlgTag(page)).toHaveText("Approved");
    await act(page, "sent").click(); await expect(dlgTag(page)).toHaveText("Sent");
    await money(page, "remit", 1000); await expect(dlgTag(page)).toHaveText("Remitted");
    await expect(page.locator("#dlg")).toContainText("remitted but not yet in the bank");
    await money(page, "pay", 400); await expect(dlgTag(page)).toHaveText("Part-paid");
    await money(page, "pay", 600); await expect(dlgTag(page)).toHaveText("Paid");
    const f = (await mockAll(page, "invoices")).find((i) => i.id === "i-flow");
    expect(f.history.map((h) => h.t)).toEqual(expect.arrayContaining(["Approved", "Marked sent", "Remittance £1000", "Bank payment £400", "Bank payment £600"]));
  });
  test("a credit note reduces the balance", async ({ page }) => {
    await openInvoice(page, "i-flow");
    await act(page, "sent").click();
    await act(page, "cred").click();
    await page.locator("#fa").fill("250");
    await page.locator("#fn").fill("Agreed deduction");
    await page.locator('#dlg [data-a="go"]').click();
    await expect(page.locator("#dlg .g.k")).toContainText("£750.00");
  });
  test("paying more than the balance asks first", async ({ page }) => {
    await openInvoice(page, "i-flow");
    await act(page, "sent").click();
    await money(page, "pay", 2000);
    await expect(page.locator("#ask")).toContainText("more than the balance");
    await page.locator("#askN").click();
    expect((await mockAll(page, "invoices")).find((i) => i.id === "i-flow").payments).toEqual([]);
  });
  test("an amount of zero is refused", async ({ page }) => {
    await openInvoice(page, "i-flow");
    await act(page, "sent").click();
    await money(page, "pay", 0);
    await expectToast(page, "Enter an amount above zero.");
  });
  test("a dispute stops it counting as overdue; resolving brings Overdue back", async ({ page }) => {
    await openInvoice(page, "i-over");
    await act(page, "disp").click();
    await page.locator("#dp-n").fill("Council queries the dates");
    await page.locator('#dlg [data-a="dpsave"]').click(); await expect(dlgTag(page)).toHaveText("Disputed");
    await act(page, "undisp").click();
    await page.locator("#rs-n").fill("Dates confirmed with the council");
    await page.locator('#dlg [data-a="rssave"]').click(); await expect(dlgTag(page)).toHaveText("Overdue");
  });
});

test.describe("Delete drafts / cancel sent invoices (Editor)", () => {
  test.beforeEach(async ({ page }) => { await openApp(page); });
  test("a Draft can be deleted after confirming", async ({ page }) => {
    await openInvoice(page, "i-draft");
    await act(page, "deldraft").click();
    await expect(page.locator("#ask")).toContainText("Are you sure you want to delete draft DR001?");
    await page.locator("#askY").click();
    await expectToast(page, "Draft DR001 deleted.");
    expect((await mockAll(page, "invoices")).some((i) => i.id === "i-draft")).toBe(false);
    await expect(page.locator('.row[data-i="i-draft"]')).toHaveCount(0);
  });
  test("saying No keeps the Draft", async ({ page }) => {
    await openInvoice(page, "i-draft");
    await act(page, "deldraft").click();
    await page.locator("#askN").click();
    expect((await mockAll(page, "invoices")).some((i) => i.id === "i-draft")).toBe(true);
  });
  for (const id of ["i-appr", "i-sent", "i-over", "i-paid"]) {
    test(`${id}: no Delete button`, async ({ page }) => {
      await openInvoice(page, id);
      await expect(act(page, "deldraft")).toHaveCount(0);
    });
  }
  test("a Sent invoice can be cancelled and keeps its number", async ({ page }) => {
    await openInvoice(page, "i-sent");
    await act(page, "canc").click();
    await page.locator("#askY").click();
    await expect(dlgTag(page)).toHaveText("Cancelled");
    const c = (await mockAll(page, "invoices")).find((i) => i.id === "i-sent");
    expect(c).toMatchObject({ status: "Cancelled", number: "SE001" });
  });
  test("an invoice with money received cannot be cancelled", async ({ page }) => {
    await openInvoice(page, "i-paid");
    await expect(act(page, "canc")).toHaveCount(0);
  });
});

test.describe("Roles", () => {
  test("Contributor: cannot delete drafts or change councils", async ({ page }) => {
    await openApp(page, { role: "contributor" });
    await openInvoice(page, "i-draft");
    await expect(act(page, "deldraft")).toHaveCount(0);
    await expect(act(page, "appr")).toBeEnabled();
    await page.locator('#dlg [data-a="x"]').click();
    await nav(page, "Councils");
    await expect(page.locator("#main")).toContainText("Only editors can change this page");
  });
  test("Viewer: read-only everywhere", async ({ page }) => {
    await openApp(page, { role: "viewer" });
    await expect(page.locator("#main")).toContainText("You have read-only access.");
    await openSingle(page);
    await expect(page.locator('[data-a="rcreate"]')).toBeDisabled();
    await openBatch(page);
    await expect(page.locator('[data-a="mk"]')).toBeDisabled();
    await openInvoice(page, "i-draft");
    await expect(act(page, "appr")).toBeDisabled();
    await expect(act(page, "deldraft")).toHaveCount(0);
  });
  test("Editor: no restriction banners", async ({ page }) => {
    await openApp(page);
    await nav(page, "Councils");
    await expect(page.locator("#main")).not.toContainText("Only editors");
    await expect(page.locator("#main")).not.toContainText("read-only");
  });
});

test("the clicked invoice button stays dark while its form is open", async ({ page }) => {
  await openApp(page); await openInvoice(page, "i-sent");
  const bg = (a) => act(page, a).evaluate((b) => { b.getAnimations().forEach((x) => x.finish()); return getComputedStyle(b).backgroundColor; });
  const DARK = "rgb(22, 24, 29)", LIGHT = "rgb(223, 236, 251)";
  expect(await bg("fup")).toBe(LIGHT);
  await act(page, "fup").click(); await page.mouse.move(0, 0);
  await expect.poll(() => bg("fup")).toBe(DARK);
  await act(page, "disp").click(); await page.mouse.move(0, 0);
  await expect.poll(() => bg("disp")).toBe(DARK);
  await expect.poll(() => bg("fup")).toBe(LIGHT);
  await act(page, "fclose").click(); await page.mouse.move(0, 0);
  await expect.poll(() => bg("disp")).toBe(LIGHT);
});

test.describe("Editing straight after approving (changes come back slowly, as on the live site)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { window.__LAG = 1500; });
    await openApp(page, { role: "admin" }); await openInvoice(page, "i-draft");
    await act(page, "appr").click();
    await expect(dlgTag(page)).toHaveText("Approved");
    await act(page, "edit").click();
    await expect(act(page, "esave")).toBeVisible();
  });
  const saved = async (page) => (await mockAll(page, "invoices")).find((i) => i.id === "i-draft");

  test("Save changes saves", async ({ page }) => {
    await page.locator('#dlg [data-f="po"]').fill("PO9");
    await act(page, "esave").click();
    await expectToast(page, "Invoice updated.");
    expect(await saved(page)).toMatchObject({ po: "PO9", status: "Approved" });
    await expect(act(page, "esave")).toHaveCount(0);
  });
  test("Cancel closes the form, changes nothing, and it can be edited again", async ({ page }) => {
    await page.locator('#dlg [data-f="po"]').fill("PO9");
    await act(page, "ecancel").click();
    await expect(act(page, "esave")).toHaveCount(0);
    expect((await saved(page)).po).toBe("");
    await act(page, "edit").click();
    await expect(page.locator('#dlg [data-f="po"]')).toHaveValue("");
    await page.locator('#dlg [data-f="po"]').fill("PO10");
    await act(page, "esave").click();
    await expectToast(page, "Invoice updated.");
    expect((await saved(page)).po).toBe("PO10");
  });
  test("Cancel invoice works while the edit form is open", async ({ page }) => {
    await act(page, "canc").click();
    await page.locator("#askY").click();
    await expect(dlgTag(page)).toHaveText("Cancelled");
    await expect(act(page, "esave")).toHaveCount(0);
    expect((await saved(page)).status).toBe("Cancelled");
  });
});
