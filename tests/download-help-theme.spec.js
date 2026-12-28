// Download PDF, the "How to use" tab, and the colour theme.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const { openApp, nav, expectToast } = require("./helpers");

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

async function openInvoice(page, id) { await nav(page, "Invoices"); await page.locator(`.row[data-i="${id}"]`).click(); await expect(page.locator("#dlg")).toBeVisible(); }
async function download(page, button) {
  const [dl] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const file = await dl.path();
  return { name: dl.suggestedFilename(), bytes: fs.readFileSync(file) };
}

test.describe("Download PDF", () => {
  test("downloads a real PDF named after the invoice, from the invoice window", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-part");
    const { name, bytes } = await download(page, page.locator('#dlg [data-a="dlpdf"]'));
    expect(name).toBe("Invoice PP001 - Seed Customer.pdf");
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const txt = bytes.toString("latin1");
    for (const s of ["INVOICE", "PP001", "Achieving for Children", "Amount due", "GBP 600.00", "Sort code: 00-00-00", "Reference: PP001"]) expect(txt).toContain(s);
    await expectToast(page, "Downloaded Invoice PP001");
  });
  test("downloads from the printable invoice page too", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-sent");
    await page.locator('#dlg [data-a="prt"]').click();
    const { name } = await download(page, page.locator('#sheet [data-a="dlpdf"]'));
    expect(name).toBe("Invoice SE001 - Seed Customer.pdf");
  });
  test("a paid invoice is marked PAID and shows no bank box", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-paid");
    const txt = (await download(page, page.locator('#dlg [data-a="dlpdf"]'))).bytes.toString("latin1");
    expect(txt).toContain("PAID");
    expect(txt).toContain("paid in full");
    expect(txt).not.toContain("Pay by BACS to");
  });
  test("the service period is printed when the invoice has one", async ({ page }) => {
    await openApp(page, { mutate: (s) => Object.assign(s.invoices.find((i) => i.id === "i-sent"), { from: "2026-11-21", to: "2026-11-30" }) });
    await openInvoice(page, "i-sent");
    const txt = (await download(page, page.locator('#dlg [data-a="dlpdf"]'))).bytes.toString("latin1");
    expect(txt).toContain("Service period");
    expect(txt).toContain("21 Nov 2026");
  });
  test("Viewers can download too", async ({ page }) => {
    await openApp(page, { role: "viewer" });
    await openInvoice(page, "i-sent");
    await expect(page.locator('#dlg [data-a="dlpdf"]')).toBeEnabled();
    const { name } = await download(page, page.locator('#dlg [data-a="dlpdf"]'));
    expect(name).toContain("SE001");
  });
});

test.describe("How to use tab", () => {
  test.beforeEach(async ({ page }) => { await openApp(page); await nav(page, "How to use"); });
  test("lists every guide section", async ({ page }) => {
    await expect(page.locator("details.hlp")).toHaveCount(16);
    for (const t of ["Your monthly routine", "Raising a single invoice", "Service month and part-months", "What the statuses mean", "Fixing mistakes"]) {
      await expect(page.locator(".htoc")).toContainText(t);
    }
  });
  test("clicking a contents link opens that section", async ({ page }) => {
    await expect(page.locator("#h-status")).not.toHaveAttribute("open", "");
    await page.locator('[data-h="status"]').click();
    await expect(page.locator("#h-status")).toHaveAttribute("open", "");
    await expect(page.locator("#h-status")).toContainText("today is after the due date");
  });
});
test("How to use is available to Viewers", async ({ page }) => {
  await openApp(page, { role: "viewer" });
  await nav(page, "How to use");
  await expect(page.locator("details.hlp").first()).toBeVisible();
});

test.describe("Theme", () => {
  test("plain light background, white cards and menu, blue main buttons", async ({ page }) => {
    await openApp(page);
    const st = await page.evaluate(() => ({
      body: getComputedStyle(document.body).backgroundColor,
      header: getComputedStyle(document.querySelector("header")).backgroundColor,
      card: getComputedStyle(document.querySelector("#main .prog")).backgroundColor,
    }));
    expect(st.body).toBe("rgb(241, 242, 245)");
    expect(st.header).toBe("rgb(255, 255, 255)");
    expect(st.card).toBe("rgb(255, 255, 255)");
    await nav(page, "Raise invoices");
    expect(await page.locator('[data-a="rcreate"]').evaluate((b) => getComputedStyle(b).backgroundColor)).toBe("rgb(10, 98, 208)");
  });
  test("the five Dashboard boxes are each filled with their own colour, and stay easy to read", async ({ page }) => {
    await openApp(page);
    const boxes = await page.locator(".tile.fill").evaluateAll((L) => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return L.map((t) => {
        const bg = getComputedStyle(t).backgroundColor;
        return { go: t.dataset.go, bg, low: Math.min(...[".tl", ".big", "small"].map((q) => { const x = lum(getComputedStyle(t.querySelector(q)).color), y = lum(bg); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); })) };
      });
    });
    expect(boxes.map((b) => [b.go, b.bg])).toEqual([["open", "rgb(207, 226, 249)"], ["Overdue", "rgb(248, 208, 212)"], ["rnb", "rgb(251, 223, 180)"], ["mon", "rgb(200, 235, 210)"], ["uns", "rgb(226, 210, 245)"]]);
    for (const b of boxes) expect(b.low).toBeGreaterThan(4.5);
    const od = page.locator('.tile[data-go="Overdue"]');
    await od.hover();
    await expect(od).toHaveCSS("background-color", "rgb(248, 208, 212)"); // pointing at a box keeps its colour
  });
  test("the printable invoice stays plain white", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-sent");
    await page.locator('#dlg [data-a="prt"]').click();
    expect(await page.locator("#sheet").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(255, 255, 255)");
  });
});
