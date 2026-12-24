// Playwright settings for the TPP Invoice Portal end-to-end tests.
// Installed packages and results live outside Google Drive (C:\Users\HP\tpp-test-tools).
const path = require("path");
const OUT = process.env.TPP_TEST_OUT || path.join(process.env.USERPROFILE || ".", "tpp-test-tools", "results");
module.exports = {
  testDir: __dirname,
  testMatch: /.*\.spec\.js$/,
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  workers: 4,
  outputDir: path.join(OUT, "artifacts"),
  reporter: [["list"], ["html", { outputFolder: path.join(OUT, "report"), open: "never" }]],
  use: {
    browserName: "chromium",
    locale: "en-GB",
    timezoneId: "Europe/London",
    viewport: { width: 1280, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
};
