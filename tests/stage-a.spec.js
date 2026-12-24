// Stage A: rate changes, remittances/payments across invoices, credit notes, disputes,
// notes & follow-ups, activity log, council statements, company details & logo,
// backup & retention, and the Excel tracker import.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");
const ExcelJS = require("exceljs");
const { openApp, nav, openSingle, openBatch, setField, expectToast, mockAll } = require("./helpers");

const act = (page, a) => page.locator(`#dlg [data-a="${a}"]`);
const dlgTag = (page) => page.locator("#dlg .dh .tag");
async function openInvoice(page, id) { await nav(page, "Invoices"); await page.locator(`.row[data-i="${id}"]`).click(); await expect(page.locator("#dlg")).toBeVisible(); }
async function download(page, button) { const [dl] = await Promise.all([page.waitForEvent("download"), button.click()]); return { name: dl.suggestedFilename(), text: fs.readFileSync(await dl.path()).toString("latin1") }; }
const inv = async (page, id) => (await mockAll(page, "invoices")).find((i) => i.id === id);
const withRate = (s) => { s.placements.find((p) => p.id === "p-tc").rates = [{ from: "2026-12-25", weekly: 500 }]; };

test.afterEach(async ({ page }) => { expect(page.__errors, "no JavaScript errors on the page").toEqual([]); });

test.describe("Rate changes", () => {
  test("monthly batch splits a month at the rate change", async ({ page }) => {
    await openApp(page, { mutate: withRate });
    await openBatch(page);
    const row = page.locator("label.row", { has: page.locator('[data-p="p-tc"]') });
    await expect(row).toContainText("£470.00/wk × 4 days + £500.00/wk × 7 days");
    await expect(row).toContainText("£768.57");
    await page.locator('[data-a="mk"]').click();
    await expect(page.locator("#fs")).toHaveValue("Draft");
    const i = (await mockAll(page, "invoices")).find((x) => x.placementId === "p-tc");
    expect(i.amount).toBe(768.57);
    expect(i.lines.map((l) => [l.weekly, l.days, l.amount])).toEqual([[470, 4, 268.57], [500, 7, 500]]);
  });
  test("single invoice adds one line per rate", async ({ page }) => {
    await openApp(page, { mutate: withRate });
    await openSingle(page);
    await setField(page, "councilId", "c-afc"); await setField(page, "placementId", "p-tc");
    await expect(page.locator(".hint", { hasText: "The rate changes during this period" })).toBeVisible();
    await expect(page.locator("#rcalc")).toHaveText("£768.57");
    await page.locator('[data-a="rcalc"]').click();
    await expect(page.locator('textarea[data-k="d"]')).toHaveCount(2);
    await expect(page.locator("#rtot")).toHaveText("768.57");
  });
  test("a rate change can be added on the placement form, and bad dates are refused", async ({ page }) => {
    await openApp(page);
    await nav(page, "Placements");
    await page.locator('[data-a="pedit"][data-id="p-js"]').click();
    await page.locator('[data-a="rcadd"]').click();
    await page.locator('#rcs [data-rk="from"]').fill("2025-12-01");
    await page.locator('#rcs [data-rk="weekly"]').fill("750");
    await page.locator('[data-a="psave"]').click();
    await expectToast(page, "must be after the start date");
    await page.locator('#rcs [data-rk="from"]').fill("2027-04-01");
    await page.locator('[data-a="psave"]').click();
    await expectToast(page, "Placement saved.");
    expect((await mockAll(page, "placements")).find((p) => p.id === "p-js").rates).toEqual([{ from: "2027-04-01", weekly: 750 }]);
    await expect(page.locator('[data-a="pedit"][data-id="p-js"]')).toContainText("£700.00/wk (1 rate change)");
  });
});

test.describe("One remittance or payment across several invoices", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await nav(page, "Invoices");
    await page.locator('[data-a="alopen"]').click();
    await page.locator("#al-c").selectOption("c-afc");
  });
  test("a remittance covering two invoices marks both Remitted, as one batch", async ({ page }) => {
    await page.locator("#al-t").fill("2000");
    await page.locator('[data-al="i-sent"]').check();
    await page.locator('[data-al="i-duetoday"]').check();
    await expect(page.locator("#al-sum")).toContainText("Matches the total");
    await page.locator("#al-r").fill("RA-778");
    await page.locator('[data-a="alsave"]').click();
    await expectToast(page, "Remittance recorded on 2 invoices.");
    const a = await inv(page, "i-sent"), b = await inv(page, "i-duetoday");
    expect(a.remittances[0]).toMatchObject({ amount: 1000, ref: "RA-778", batchTotal: 2000, batchCount: 2 });
    expect(a.remittances[0].batch).toBe(b.remittances[0].batch);
    await expect(page.locator('.row[data-i="i-sent"] .tag')).toHaveText("Remitted");
  });
  test("a short total is flagged before saving", async ({ page }) => {
    await page.locator("#al-t").fill("1800");
    await page.locator('[data-al="i-sent"]').check();
    await page.locator('[data-al="i-duetoday"]').check();
    await expect(page.locator("#al-sum")).toContainText("£200.00 short");
    await page.locator('[data-a="alsave"]').click();
    await expect(page.locator("#ask")).toContainText("£200.00 more than");
    await page.locator("#askN").click();
    expect((await inv(page, "i-sent")).remittances).toEqual([]);
  });
  test("a bank payment can clear one invoice and the balance of another", async ({ page }) => {
    await page.locator("#al-k").selectOption("pay");
    await page.locator("#al-t").fill("1600");
    await page.locator('[data-al="i-sent"]').check();
    await page.locator('[data-al="i-part"]').check();
    await expect(page.locator('[data-ala="i-part"]')).toHaveValue("600");
    await page.locator('[data-a="alsave"]').click();
    await expectToast(page, "Bank payment recorded on 2 invoices.");
    await expect(page.locator('.row[data-i="i-sent"] .tag')).toHaveText("Paid");
    await expect(page.locator('.row[data-i="i-part"] .tag')).toHaveText("Paid");
  });
  test("Fill oldest first shares the total across the oldest invoices", async ({ page }) => {
    await page.locator("#al-t").fill("1500");
    await page.locator('[data-a="alfill"]').click();
    const ticked = await page.locator("[data-al]:checked").count();
    expect(ticked).toBeGreaterThan(0);
    await expect(page.locator("#al-sum")).toContainText("Matches the total");
  });
});

test.describe("Credit notes", () => {
  test("numbered CN001, CN002 with a reason, and downloadable as a PDF", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-sent");
    await act(page, "cred").click();
    await page.locator("#fa").fill("250");
    await page.locator('#dlg [data-a="go"]').click();
    await expectToast(page, "Enter the reason");
    await page.locator("#fn").fill("3 days away, agreed");
    await page.locator('#dlg [data-a="go"]').click();
    await expect(page.locator("#dlg")).toContainText("CN001");
    await expect(page.locator("#dlg .g.k")).toContainText("£750.00");
    await act(page, "cred").click();
    await page.locator("#fa").fill("50");
    await page.locator("#fn").fill("Missed visit");
    await page.locator('#dlg [data-a="go"]').click();
    await expect(page.locator("#dlg")).toContainText("CN002");
    const { name, text } = await download(page, page.locator('#dlg [data-a="dlcn"][data-cn="CN001"]'));
    expect(name).toBe("Credit note CN001 - SE001.pdf");
    for (const s of ["CREDIT NOTE", "CN001", "SE001", "GBP 250.00", "3 days away, agreed"]) expect(text).toContain(s);
  });
});

test.describe("Disputes, notes and follow-ups", () => {
  test("a dispute records reason, note and follow-up, and resolving keeps a record", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-over");
    await act(page, "disp").click();
    await page.locator("#dp-r").selectOption("Days or dates queried");
    await page.locator("#dp-n").fill("Council says placement ended 20 Nov");
    await page.locator("#dp-f").fill("2026-12-28");
    await page.locator('#dlg [data-a="dpsave"]').click();
    await expect(dlgTag(page)).toHaveText("Disputed");
    await expect(page.locator("#dlg")).toContainText("Days or dates queried: Council says placement ended 20 Nov");
    await expect(page.locator("#dlg")).toContainText("Follow up on 28 Dec 2026");
    await act(page, "undisp").click();
    await page.locator('#dlg [data-a="rssave"]').click();
    await expectToast(page, "Say how the dispute was resolved.");
    await page.locator("#rs-n").fill("Dates confirmed");
    await page.locator('#dlg [data-a="rssave"]').click();
    await expect(dlgTag(page)).toHaveText("Overdue");
    const i = await inv(page, "i-over");
    expect(i.dispute).toBeUndefined();
    expect(i.followUp).toBeUndefined();
    expect(i.disputeLog[0]).toMatchObject({ reason: "Days or dates queried", resolution: "Dates confirmed" });
  });
  test("a note with a follow-up date shows on the dashboard until marked done", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-sent");
    await act(page, "fup").click();
    await page.locator("#nt-n").fill("Finance promised payment");
    await page.locator("#nt-f").fill("2026-12-21");
    await page.locator('#dlg [data-a="ntsave"]').click();
    await expect(page.locator("#dlg")).toContainText("Follow-up due 21 Dec 2026");
    await expect(page.locator("#dlg")).toContainText("Note (Test User): Finance promised payment");
    await page.locator('#dlg [data-a="x"]').click();
    await nav(page, "Dashboard");
    const card = page.locator(".c", { has: page.locator("h2", { hasText: "Follow-ups" }) });
    await expect(card).toContainText("1 due");
    await expect(card).toContainText("Finance promised payment");
    await card.locator('.row[data-i="i-sent"]').click();
    await act(page, "fupdone").click();
    await expect(page.locator("#dlg")).not.toContainText("Follow-up due");
    expect((await inv(page, "i-sent")).followUp).toBeUndefined();
  });
});

test.describe("Activity log", () => {
  test("Editors see changes with who and what", async ({ page }) => {
    await openApp(page);
    await openInvoice(page, "i-draft");
    await act(page, "appr").click();
    await expect(dlgTag(page)).toHaveText("Approved");
    await page.locator('#dlg [data-a="x"]').click();
    await nav(page, "Activity log");
    const t = page.locator("table.ht");
    await expect(t).toContainText("test@example.test");
    await expect(t).toContainText("Changed");
    await expect(t).toContainText("Invoice DR001");
  });
  test("Contributors don't get the tab", async ({ page }) => {
    await openApp(page, { role: "contributor" });
    await expect(page.locator('#nav [data-v="activity"]')).toHaveCount(0);
  });
});

test.describe("Council statements", () => {
  test("lists what the council owes, with ageing, and downloads as a PDF", async ({ page }) => {
    await openApp(page);
    await nav(page, "Councils");
    await page.locator('[data-a="stmt"][data-id="c-afc"]').click();
    const sh = page.locator("#sheet");
    await expect(sh).toContainText("STATEMENT");
    for (const n of ["SE001", "OV001", "PP001", "RE001", "DI001"]) await expect(sh).toContainText(n);
    for (const n of ["PD001", "CA001", "DR001", "AP001", "CR001"]) await expect(sh).not.toContainText(n);
    // open balances: SE001 1000, SE002 1000, OV001 1000, RE001 1000, PP001 600, PP002 600, DI001 1000
    await expect(sh.locator(".xt.due")).toContainText("£6,200.00");
    const { name, text } = await download(page, sh.locator('[data-a="dlstmt"]'));
    expect(name).toBe("Statement - Achieving for Children - 2026-12-21.pdf");
    expect(text).toContain("Total owed");
    expect(text).toContain("GBP 6,200.00");
  });
  test("available from the Invoices tab when filtered to a council", async ({ page }) => {
    await openApp(page);
    await nav(page, "Invoices");
    await page.locator("#fc").selectOption("c-afc");
    await expect(page.locator('[data-a="stmt"][data-id="c-afc"]')).toBeVisible();
  });
});

test.describe("Company details and logo", () => {
  test("company number shows in the data check until saved, then on the invoice and PDF", async ({ page }) => {
    await openApp(page);
    await expect(page.locator("#main")).toContainText("Company number not saved");
    await nav(page, "Settings");
    await page.locator("#s-rn").fill("12345678");
    await page.locator("#s-ro").fill("2 Office Road, London");
    await page.locator('[data-a="sets"]').click();
    await expectToast(page, "Saved.");
    const st = await page.evaluate(() => window.__mock.get("settings/main"));
    expect(st).toMatchObject({ regNo: "12345678", regOffice: "2 Office Road, London", acct: "12345678", company: "Test Co" });
    await openInvoice(page, "i-sent");
    await act(page, "prt").click();
    await expect(page.locator("#sheet")).toContainText("company number 12345678");
    const { text } = await download(page, page.locator('#sheet [data-a="dlpdf"]'));
    expect(text).toContain("company number 12345678");
  });
  test("a logo can be uploaded, appears on invoices, and survives saving other details", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    await page.locator("#s-logo").setInputFiles(path.join(__dirname, "fixtures", "logo.png"));
    await expectToast(page, "Logo saved.");
    await page.locator("#s-ph").fill("020 0000 0000");
    await page.locator('[data-a="sets"]').click();
    const st = await page.evaluate(() => window.__mock.get("settings/main"));
    expect(st.logo).toMatch(/^data:image\/png;base64,/);
    expect(st.logoW).toBeGreaterThan(0);
    expect(st.phone).toBe("020 0000 0000");
    await openInvoice(page, "i-sent");
    await act(page, "prt").click();
    await expect(page.locator('#sheet img[alt=""]')).toBeVisible();
    const { text } = await download(page, page.locator('#sheet [data-a="dlpdf"]'));
    expect(text).toContain("/Subtype /Image");
  });
});

test.describe("Backup and data retention", () => {
  test("full backup downloads everything and is recorded", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    await page.locator('[data-a="backup"]').click();
    await expectToast(page, "Backup downloaded");
    const dl = await page.evaluate(() => window.__lastDownload);
    expect(dl.filename).toBe("tpp-invoice-portal-backup-2026-12-21.json");
    const data = JSON.parse(dl.data);
    expect(data.invoices.length).toBe(13);
    expect(data.councils.length).toBe(2);
    expect((await page.evaluate(() => window.__mock.get("settings/main"))).lastBackup).toBe("2026-12-21");
    await expect(page.locator("#main")).toContainText("Last backup: 21 Dec 2026");
  });
  test("placements past the retention period with nothing owed can be anonymised", async ({ page }) => {
    await openApp(page, { mutate: (s) => {
      s.placements.push({ id: "p-old", ref: "Old Person", initials: "OP", councilId: "c-afc", weekly: 300, start: "2017-01-01", end: "2018-01-31", active: false });
      s.placements.push({ id: "p-owes", ref: "Still Owes", initials: "SO", councilId: "c-afc", weekly: 300, start: "2017-01-01", end: "2018-01-31", active: false });
      s.invoices.push({ ...s.invoices[1], id: "i-old", number: "OP001", placementId: "p-old", customer: "Old Person", invoiceDate: "2018-01-01", dueDate: "2018-01-16", lines: [{ d: "Old Person — January 2018", amount: 1000, mode: "fixed" }], payments: [{ date: "2018-01-20", amount: 1000 }] });
      s.invoices.push({ ...s.invoices[1], id: "i-owes", number: "SO001", placementId: "p-owes", customer: "Still Owes", invoiceDate: "2018-01-01", dueDate: "2018-01-16" });
    } });
    await nav(page, "Settings");
    const card = page.locator(".c", { has: page.locator("h2", { hasText: "Data retention" }) });
    await expect(card).toContainText("Old Person");
    await expect(card).not.toContainText("Still Owes");
    await card.locator('[data-a="anon"][data-id="p-old"]').click();
    await page.locator("#askY").click();
    await expectToast(page, "Old Person anonymised.");
    const i = await inv(page, "i-old");
    expect(i.customer).toBe("Former customer P-OLD");
    expect(i.lines[0].d).toBe("Former customer P-OLD — January 2018");
    expect(i.amount).toBe(1000);
    expect((await mockAll(page, "placements")).find((p) => p.id === "p-old").ref).toBe("Former customer P-OLD");
  });
});

test.describe("Import from Excel tracker", () => {
  let file;
  test.beforeAll(async () => {
    // A small workbook in the same layout as the real tracker (one sheet per council + cus_list).
    const wb = new ExcelJS.Workbook();
    const sheet = (name, rows) => {
      const ws = wb.addWorksheet(name);
      ws.getCell("A1").value = "The Prospering Place";
      ws.getCell("A2").value = "Invoice & Payment Tracking";
      ws.getRow(4).values = ["Inv. Num", "Inv. Date", "Customer Name", "Invoice Amount", "Due Date", "Remittance Date", "Remittance Advice Amount", "Diff. Amount", "Adjustment", "Date of Payment", "Amount Paid", "Status of Invoice", "Month"];
      rows.forEach((r, k) => { ws.getRow(5 + k).values = r; });
    };
    const D = (s) => new Date(s + "T00:00:00Z");
    sheet("SURREY", [
      ["RC002", D("2025-07-04"), "Rita Cole", 517, D("2025-07-19"), null, null, { formula: "D5-G5+I5", result: 517 }, null, null, null, { formula: "X()", result: { error: "#NAME?" } }, "MAY"],
      ["GC001", D("2025-05-01"), "Gina Cox", 1400, D("2025-05-16"), D("2025-05-10"), 1400, 0, null, D("2025-05-20"), 1400, "Clear", "APRIL"],
      ["GC002", D("2025-06-01"), "Gina Cox", 1500, null, D("2025-06-10"), 1500, 0, null, null, null, "", "May/June"],
    ]);
    sheet("ACHIEVING", [["SE001", D("2025-05-01"), "Dup Person", 100, null, null, null, null, null, null, null, null, "APRIL"], ["BAD01", D("2025-05-01"), "No Amount", null, null, null, null, null, null, null, null, null, "APRIL"], ["AB010", D("2025-05-01"), "Amy Bell", 900, null, null, null, null, -100, null, null, null, "APRIL"]]);
    const cl = wb.addWorksheet("cus_list");
    cl.getRow(3).values = [null, "SN", "Customer Name", "Address", "Credit Side"];
    cl.getRow(4).values = [null, 1, "Rita Cole", "Surrey", 30];
    cl.getRow(5).values = [null, 2, "Amy Bell", "Achieving for children", 15];
    file = path.join(os.tmpdir(), "tpp-tracker-test-" + process.pid + ".xlsx");
    await wb.xlsx.writeFile(file);
  });
  test.afterAll(() => { try { fs.unlinkSync(file); } catch (e) {} });

  test("previews sheets, maps councils, then imports invoices, payments and placements", async ({ page }) => {
    await openApp(page);
    await nav(page, "Settings");
    await page.locator("#imp-f").setInputFiles(file);
    const card = page.locator(".c", { has: page.locator("h2", { hasText: "Import from Excel tracker — preview" }) });
    await expect(card).toBeVisible();
    await expect(card.locator('[data-impc="0"]')).toHaveValue("new");
    await expect(card.locator('[data-impc="1"]')).toHaveValue("c-afc");
    await expect(card).toContainText("1 row(s) can't be imported");
    await expect(card).toContainText("1 row(s) skipped");
    await expect(card).toContainText("May/June");
    await card.locator('[data-a="impgo"]').click();
    await page.locator("#askY").click();
    await expect(page.locator("#ask")).toContainText("Import finished: 4 invoices imported, 3 placements created");
    await page.locator("#askY").click();
    const all = await mockAll(page, "invoices");
    const get = (n) => all.find((i) => i.number === n);
    const surrey = (await mockAll(page, "councils")).find((c) => c.name === "Surrey");
    expect(surrey).toBeTruthy();
    expect(get("RC002")).toMatchObject({ councilId: surrey.id, period: "2025-05", invoiceDate: "2025-07-04", dueDate: "2025-07-19", amount: 517, status: "Sent" });
    expect(get("GC001")).toMatchObject({ period: "2025-04", payments: [{ amount: 1400, date: "2025-05-20" }] });
    expect(get("GC002")).toMatchObject({ period: "2025-05", dueDate: "2025-06-16", remittances: [{ amount: 1500 }] });
    expect(get("AB010")).toMatchObject({ councilId: "c-afc", amount: 900, adjustments: [{ amount: 100 }] });
    expect(get("BAD01")).toBeUndefined();
    expect(all.filter((i) => i.number === "SE001").length).toBe(1);
    const pl = await mockAll(page, "placements");
    expect(pl.find((p) => p.ref === "Rita Cole")).toMatchObject({ councilId: surrey.id, initials: "RC", weekly: 0, terms: 30, start: "2025-05-01" });
    await nav(page, "Invoices");
    await expect(page.locator(`.row[data-i="${get("GC001").id}"] .tag`)).toHaveText("Paid");
    await expect(page.locator(`.row[data-i="${get("GC002").id}"] .tag`)).toHaveText("Overdue");
  });
  test("running it again skips everything already imported", async ({ page }) => {
    await openApp(page, { mutate: (s) => { s.invoices.push({ ...s.invoices[1], id: "x1", number: "RC002" }, { ...s.invoices[1], id: "x2", number: "GC001" }, { ...s.invoices[1], id: "x3", number: "GC002" }, { ...s.invoices[1], id: "x4", number: "AB010" }); } });
    await nav(page, "Settings");
    await page.locator("#imp-f").setInputFiles(file);
    await expect(page.locator('[data-a="impgo"]')).toBeDisabled();
    await expect(page.locator('[data-a="impgo"]')).toContainText("Import 0 invoices");
  });
});
