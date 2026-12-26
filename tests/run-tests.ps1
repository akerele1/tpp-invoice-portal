# Runs the end-to-end tests. Usage (from anywhere):
#   powershell -ExecutionPolicy Bypass -File "G:\My Drive\TPP Invoice Portal\tests\run-tests.ps1"
# Optional: add a file name or test title filter, e.g.  run-tests.ps1 single
param([string]$Filter = "")
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
  $nodeDir = Join-Path $env:ProgramFiles "nodejs"
  if (Test-Path (Join-Path $nodeDir "npx.cmd")) { $env:Path = "$nodeDir;$env:Path" }
  else { Write-Host "Node.js is not installed. Install it from https://nodejs.org then run this again."; exit 1 }
}
$tools = Join-Path $env:USERPROFILE "tpp-test-tools"
if (-not (Test-Path (Join-Path $tools "node_modules\@playwright\test"))) {
  Write-Host "First run: installing Playwright into $tools (outside Google Drive)..."
  New-Item -ItemType Directory -Force $tools | Out-Null
  Push-Location $tools; npm init -y | Out-Null; npm i -D @playwright/test; npx playwright install chromium; Pop-Location
}
foreach ($pkg in "pdfjs-dist","exceljs","nodemailer","mailparser","@electric-sql/pglite") {
  if (-not (Test-Path (Join-Path $tools "node_modules\$pkg"))) { Push-Location $tools; npm i -D $pkg | Out-Null; Pop-Location }
}
$env:NODE_PATH = Join-Path $tools "node_modules"
$config = Join-Path $PSScriptRoot "playwright.config.js"
Push-Location $tools
try { if ($Filter) { npx playwright test --config "$config" $Filter } else { npx playwright test --config "$config" } }
finally { Pop-Location }
Write-Host "Full report: npx playwright show-report `"$tools\results\report`" (run inside $tools)"
exit $LASTEXITCODE
