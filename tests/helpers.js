// Shared setup: serves site/ from disk, swaps backend.js for the in-memory mock,
// fixes "today" to 21 Dec 2026, and seeds known test data.
const path = require("path");
const fs = require("fs");
const { expect } = require("@playwright/test");

const SITE = process.env.TPP_SITE || path.join(__dirname, "..", "site");
const MOCK = path.join(__dirname, "mock-backend.js");
const BASE = "http://tpp.test/";
const TODAY = "2026-12-21";

const inv = (o) => ({
  councilId: "c-afc", placementId: "", customer: "Seed Customer", po: "", ref: "", notes: "",
  period: "2026-11", amount: 1000, invoiceDate: "2026-11-01", dueDate: "2026-12-30", status: "Sent",
  lines: [{ d: "Seed line", amount: o.amount ?? 1000, mode: "fixed" }],
  remittances: [], payments: [], adjustments: [], chases: [], history: [{ d: "2026-11-01", t: "Seeded" }], rev: 0, ...o,
});

function seedData() {
  return {
    councils: [
      { id: "c-afc", name: "Achieving for Children", address: "1st Floor Civic Centre, 44 York Street, Twickenham, TW1 3BZ", dueRule: "days", terms: 15, email: "afc@example.test", submit: "Email" },
      { id: "c-rw", name: "Richmond & Wandsworth", address: "", dueRule: "month-end", terms: 15, email: "rw@example.test", submit: "Email" },
    ],
    placements: [
      { id: "p-tc", ref: "Testing Customer", initials: "TC", councilId: "c-afc", service: "Accommodation and Support", weekly: 470, start: "2026-12-21", end: "", active: true, terms: null, po: "" },
      { id: "p-js", ref: "Jane Smith", initials: "JS", councilId: "c-afc", service: "Accommodation and Support", weekly: 700, start: "2026-01-01", end: "", active: true, terms: null, po: "PO-JS" },
      { id: "p-mb", ref: "Mark Brown", initials: "MB", councilId: "c-rw", service: "Supported Living", weekly: 350, start: "2026-06-01", end: "2026-12-10", active: true, terms: null, po: "" },
    ],
    invoices: [
      inv({ id: "i-jsdec", number: "JS001", placementId: "p-js", customer: "Jane Smith", period: "2026-12", invoiceDate: "2026-12-01", dueDate: "2026-12-16", amount: 3100, status: "Draft" }),
      inv({ id: "i-sent", number: "SE001", dueDate: "2026-12-30" }),
      inv({ id: "i-duetoday", number: "SE002", dueDate: "2026-12-21" }),
      inv({ id: "i-over", number: "OV001", dueDate: "2026-12-20" }),
      inv({ id: "i-rem", number: "RE001", dueDate: "2026-12-30", remittances: [{ date: "2026-12-15", amount: 1000, ref: "RA" }] }),
      inv({ id: "i-part", number: "PP001", dueDate: "2026-12-30", payments: [{ date: "2026-12-15", amount: 400, ref: "BACS" }] }),
      inv({ id: "i-partover", number: "PP002", dueDate: "2026-12-01", payments: [{ date: "2026-12-15", amount: 400, ref: "BACS" }] }),
      inv({ id: "i-paid", number: "PD001", dueDate: "2026-12-01", payments: [{ date: "2026-11-20", amount: 1000, ref: "BACS" }] }),
      inv({ id: "i-credit", number: "CR001", dueDate: "2026-12-01", payments: [{ date: "2026-11-20", amount: 900, ref: "BACS" }], adjustments: [{ date: "2026-11-20", amount: 100, note: "Deduction" }] }),
      inv({ id: "i-disp", number: "DI001", dueDate: "2026-12-01", status: "Disputed" }),
      inv({ id: "i-appr", number: "AP001", dueDate: "2026-12-01", status: "Approved" }),
      inv({ id: "i-draft", number: "DR001", dueDate: "2026-12-01", status: "Draft" }),
      inv({ id: "i-canc", number: "CA001", dueDate: "2026-12-01", status: "Cancelled" }),
    ],
    settings: [{ id: "main", company: "Test Co", address: "1 Test St", bank: "Bank", accName: "Test Co", sort: "00-00-00", acct: "12345678" }],
  };
}

async function openApp(page, { role = "editor", today = TODAY, mutate } = {}) {
  const seed = seedData();
  if (mutate) mutate(seed);
  await page.clock.setFixedTime(new Date(today + "T10:00:00"));
  await page.addInitScript(([s, r]) => { window.__SEED = s; window.__ROLE = r; }, [seed, role]);
  await page.route(BASE + "**", async (route) => {
    let rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\//, "") || "index.html";
    if (rel === "backend.js") return route.fulfill({ path: MOCK, contentType: "application/javascript" });
    if (rel === "vendor/supabase.js") return route.fulfill({ body: "", contentType: "application/javascript" });
    const file = path.join(SITE, rel);
    if (!file.startsWith(SITE) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
    const type = rel.endsWith(".js") ? "application/javascript" : rel.endsWith(".css") ? "text/css" : "text/html";
    return route.fulfill({ path: file, contentType: type });
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.__errors = errors;
  await page.goto(BASE);
  await expect(page.locator("#nav button").first()).toBeAttached(); // on a phone the menu is closed until its button is pressed
  return page;
}

const NAV = { "Dashboard": "dash", "Invoices": "inv", "Raise invoices": "batch", "Councils": "councils", "Placements": "placements", "Settings": "settings", "Automation": "auto", "Activity log": "activity", "How to use": "help", "Reports": "reports" };
const nav = async (page, label) => {
  const menu = page.locator("#menu");
  if (await menu.isVisible() && await menu.getAttribute("aria-expanded") === "false") await menu.click();
  await page.locator(`#nav button[data-v="${NAV[label]}"]`).click();
};

async function openSingle(page) {
  await nav(page, "Raise invoices");
  await page.locator('[data-a="rm"][data-m="single"]').click();
  await expect(page.locator("h2", { hasText: "Raise a single invoice" })).toBeVisible();
}
async function openBatch(page) {
  await nav(page, "Raise invoices");
  await page.locator('[data-a="rm"][data-m="batch"]').click();
  await expect(page.locator("h2", { hasText: "Raise a month" })).toBeVisible();
}

const field = (page, k) => page.locator(`[data-f="${k}"]`).first();
async function setField(page, k, v) {
  const el = field(page, k);
  const tag = await el.evaluate((e) => e.tagName);
  if (tag === "SELECT") await el.selectOption(v);
  else await el.fill(v);
  await el.dispatchEvent("change");
}

const toast = (page) => page.locator("#toast");
async function toastOpen(page) { return page.locator("#toast").evaluate((t) => t.matches(":popover-open")); }
async function expectToast(page, text) {
  await expect(toast(page)).toContainText(text);
  expect(await toastOpen(page)).toBe(true);
}
const mockAll = (page, col) => page.evaluate((c) => window.__mock.all(c), col);

module.exports = { openApp, nav, openSingle, openBatch, field, setField, toast, toastOpen, expectToast, mockAll, TODAY };
