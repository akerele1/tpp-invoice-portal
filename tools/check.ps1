# TPP Invoice Portal - validation suite (no Node required; PowerShell 5.1+)
# Exit codes: 0 = no FAILs (WARNs allowed), 1 = at least one FAIL.
param([switch]$Quick)

$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
$site = Join-Path $root "site"
$sqlDir = Join-Path $root "supabase"

$fails  = New-Object System.Collections.Generic.List[string]
$warns  = New-Object System.Collections.Generic.List[string]
$passes = New-Object System.Collections.Generic.List[string]
function Pass($m) { $script:passes.Add($m) }
function Warn($m) { $script:warns.Add($m) }
function Fail($m) { $script:fails.Add($m) }

function Read-Text($path) {
    if (Test-Path -LiteralPath $path) {
        $t = Get-Content -LiteralPath $path -Raw
        if ($null -ne $t) { return [string]$t }
    }
    return ""
}

# ---------- 1. secrets + config ----------
$scanTargets = @()
$scanTargets += (Get-ChildItem -LiteralPath $site -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne "_headers" })
$scanTargets += (Get-ChildItem -LiteralPath $sqlDir -File -ErrorAction SilentlyContinue)
$setupItem = Get-Item (Join-Path $root "SETUP.md") -ErrorAction SilentlyContinue
if ($setupItem) { $scanTargets += $setupItem }
$foundJwt = $false
foreach ($f in ($scanTargets | Where-Object { $_ })) {
    $t = Read-Text $f.FullName
    if ($t -match 'service_role') { Warn ("secrets: 'service_role' mentioned in " + $f.Name + " - allowed only as documentation, never a value") }
    if ($t -match 'eyJ[A-Za-z0-9_-]{20,}') { $foundJwt = $true; Fail ("secrets: JWT-shaped string in " + $f.Name + " - keys must not be committed") }
}
if (-not $foundJwt) { Pass "secrets: no JWT-shaped strings in site/, supabase/, SETUP.md" }

$cfgPath = Join-Path $site "config.js"
$cfg = Read-Text $cfgPath
if ([string]::IsNullOrWhiteSpace($cfg)) { Fail "config: could not read site/config.js" }
else {
    if ($cfg -match 'ALLOWED_DOMAIN\s*:\s*"([^"]+)"') { Pass ("config: ALLOWED_DOMAIN is set (" + $Matches[1] + ")") }
    else { Fail "config: ALLOWED_DOMAIN missing/empty in site/config.js" }
    if ($cfg -match 'IDLE_MINUTES\s*:\s*(\d+)') {
        $idle = [int]$Matches[1]
        if ($idle -ge 1 -and $idle -le 240) { Pass ("config: IDLE_MINUTES sane (" + $idle + ")") } else { Fail "config: IDLE_MINUTES out of range 1-240 in site/config.js" }
    } else { Fail "config: IDLE_MINUTES missing in site/config.js" }
    if ($cfg -match 'SUPABASE_URL\s*:\s*"https?://[^"]+"') { Warn "config: SUPABASE_URL holds a real value - fine for the deployed copy; the repo copy should keep PASTE_ placeholders" }
    if ($cfg -match 'PASTE_') { Pass "config: repo copy still uses PASTE_ placeholders (expected before deploy)" }
}

# ---------- 2. HTML / CSP hygiene ----------
$html = Read-Text (Join-Path $site "index.html")
if ([string]::IsNullOrWhiteSpace($html)) { Fail "html: could not read site/index.html" }
else {
    if ($html -match '(?s)<script(?![^>]*\bsrc=)') { Fail "html: inline <script> block present - CSP script-src 'self' will block it" } else { Pass "html: no inline scripts" }
    if ($html -match '\son[a-z]+\s*=\s*["'']') { Fail "html: inline on* event handler attribute present - CSP blocks it; bind in JS instead" } else { Pass "html: no inline on* handlers" }
    $refs = @()
    foreach ($m in [regex]::Matches($html, '(?:src|href)\s*=\s*"([^"]+)"')) { $refs += $m.Groups[1].Value }
    $missing = @()
    foreach ($r in $refs) {
        if ($r -match '^(data:|https?:|#|mailto:)') { continue }
        if (-not (Test-Path -LiteralPath (Join-Path $site ($r -replace '/','\')))) { $missing += $r }
    }
    if ($missing.Count) { Fail ("html: referenced asset(s) missing on disk: " + ($missing -join ", ")) } else { Pass ("html: all " + $refs.Count + " referenced local assets exist") }
    $allScripts = $true
    foreach ($s in @("config.js", "vendor/supabase.js", "backend.js", "app.js")) {
        if ($html -match [regex]::Escape($s)) { } else { Fail ("html: expected script '" + $s + "' is not loaded in index.html"); $allScripts = $false }
    }
    if ($allScripts) { Pass "html: all four expected scripts referenced" }
}

$headers = Read-Text (Join-Path $site "_headers")
if ([string]::IsNullOrWhiteSpace($headers)) { Fail "headers: could not read site/_headers" }
else {
    $hOk = $true
    foreach ($needle in @("Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy")) {
        if ($headers -match [regex]::Escape($needle)) { } else { Fail ("headers: '" + $needle + "' missing from site/_headers"); $hOk = $false }
    }
    if ($hOk) { Pass "headers: all required security headers present" }
    if ($headers -match "script-src[^;]*'self'" -and $headers -notmatch 'script-src[^;]*unsafe-inline') { Pass "headers: CSP script-src 'self' without unsafe-inline" }
    else { Fail "headers: CSP script-src must stay 'self' without unsafe-inline for scripts" }
    if ($headers -match 'connect-src[^;]*supabase\.co') { Pass "headers: connect-src still scoped to the Supabase origin" } else { Fail "headers: CSP connect-src no longer allows the Supabase origin" }
}

# ---------- 3. JS hazard scan (app.js, backend.js only; vendor excluded) ----------
foreach ($name in @("app.js", "backend.js")) {
    $p = Join-Path $site $name
    $lines = @(Get-Content -LiteralPath $p -ErrorAction SilentlyContinue)
    if ($lines.Count -eq 0) { Fail ("js: could not read site/" + $name); continue }
    $i = 0; $haz = 0; $unesc = 0
    foreach ($ln in $lines) {
        $i++
        foreach ($pat in @('eval\(', 'new Function\(', 'document\.write')) {
            if ($ln -match $pat) { Fail ($name + ":" + $i + " forbidden pattern '" + $pat + "'"); $haz++ }
        }
        if (-not $Quick) {
            if ($ln -match 'innerHTML' -and $ln -match '\$\{' -and $ln -notmatch '\besc\(') {
                $unesc++
                if ($unesc -le 10) { Warn ($name + ":" + $i + " innerHTML template interpolation without esc() - verify all values are trusted/escaped") }
            }
        }
    }
    if ($haz -eq 0) { Pass ($name + ": no eval/new Function/document.write") }
}

# ---------- 4. SQL checks ----------
$sqlFiles = @(Get-ChildItem -LiteralPath $sqlDir -Filter "*.sql" -ErrorAction SilentlyContinue | Sort-Object Name)
if ($sqlFiles.Count -eq 0) { Fail "sql: no SQL files found under supabase/" }
$allSql = ""
foreach ($f in $sqlFiles) {
    if ($f.Name -notmatch '^\d{2}_[a-z0-9_]+\.sql$') { Fail ("sql: migration filename '" + $f.Name + "' must match NN_name.sql") }
    $t = Read-Text $f.FullName
    if ([string]::IsNullOrWhiteSpace($t)) { Fail ("sql: could not read supabase/" + $f.Name); continue }
    $allSql += "`n" + $t
    if ($t -match '(?i)\b(drop\s+table|drop\s+schema|truncate\s+table)\b') { Warn ("sql: " + $f.Name + " contains drop/truncate - confirm it is intentional and user-approved") }
}
if ($sqlFiles.Count -gt 0) { Pass ("sql: migration files present: " + ((($sqlFiles | ForEach-Object { $_.Name })) -join ", ")) }

if (-not $Quick -and -not [string]::IsNullOrWhiteSpace($allSql)) {
    $tables = @{}
    foreach ($m in [regex]::Matches($allSql, '(?i)create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)')) { $tables[$m.Groups[1].Value.ToLower()] = $true }
    $polsByTable = @{}
    foreach ($m in [regex]::Matches($allSql, '(?i)create\s+policy\s+\w+\s+on\s+public\.(\w+)')) {
        $k = $m.Groups[1].Value.ToLower()
        if (-not $polsByTable.ContainsKey($k)) { $polsByTable[$k] = 0 }
        $polsByTable[$k]++
    }
    foreach ($t in $tables.Keys) {
        if ($allSql -match ('(?i)alter\s+table\s+public\.' + $t + '\s+enable\s+row\s+level\s+security')) { }
        else { Fail ("sql: table '" + $t + "' has no 'enable row level security' statement") }
        if ($polsByTable.ContainsKey($t) -and $polsByTable[$t] -gt 0) { }
        else { Fail ("sql: table '" + $t + "' has RLS but no policies") }
    }
    if ($tables.Count -gt 0) { Pass ("sql: RLS + >=1 policy present for all " + $tables.Count + " table(s)") }
    if ($allSql -match '(?i)using\s*\(\s*true\s*\)') { Fail "sql: a policy uses 'using (true)' - grant-all policy; tighten it to role_rank tiers" }
    else { Pass "sql: no 'using (true)' grant-all policies" }

    $fnNames = @{}
    $definerIssues = 0
    foreach ($b in [regex]::Split($allSql, '(?i)(?=create\s+or\s+replace\s+function)')) {
        if ($b -match '(?i)create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(') {
            $fn = $Matches[1].ToLower()
            $fnNames[$fn] = $true
            if ($b -match '(?i)security\s+definer' -and $b -notmatch '(?i)set\s+search_path') {
                Fail ("sql: security-definer function '" + $fn + "' does not declare set search_path")
                $definerIssues++
            }
        }
    }
    if ($definerIssues -eq 0) { Pass "sql: definer functions declare set search_path" }

    $be = Read-Text (Join-Path $site "backend.js")
    if ([string]::IsNullOrWhiteSpace($be)) { Fail "contract: could not read site/backend.js" }
    else {
        $rpcNames = @()
        foreach ($m in [regex]::Matches($be, '\brpc\(\s*"(\w+)"')) { $rpcNames += $m.Groups[1].Value.ToLower() }
        $rpcMissing = @()
        foreach ($n in ($rpcNames | Select-Object -Unique)) {
            if (-not $fnNames.ContainsKey($n)) { $rpcMissing += $n }
        }
        if ($rpcMissing.Count) { Fail ("contract: backend.js calls rpc " + ($rpcMissing -join ", ") + " which no supabase/*.sql defines") }
        elseif ($rpcNames.Count -gt 0) { Pass ("contract: all " + (($rpcNames | Select-Object -Unique).Count) + " sb.rpc() names used by backend.js exist in schema SQL") }
    }

    $cols = @{}
    $be2 = Read-Text (Join-Path $site "backend.js")
    $ap2 = Read-Text (Join-Path $site "app.js")
    foreach ($src in @($be2, $ap2)) {
        foreach ($m in [regex]::Matches($src, '\b(?:collection|doc)\(\s*"(invoices|councils|placements|settings|locks)"')) { $cols[$m.Groups[1].Value] = $true }
    }
    $colMissing = @()
    foreach ($c in $cols.Keys) { if ($allSql -notmatch [regex]::Escape($c)) { $colMissing += $c } }
    if ($colMissing.Count) { Fail ("contract: collection(s) " + ($colMissing -join ", ") + " referenced in JS but never mentioned in SQL") }
    elseif ($cols.Count -gt 0) { Pass "contract: JS-referenced collections are covered in SQL policies/triggers" }
}

# ---------- report ----------
""
foreach ($p in $passes) { Write-Output ("[PASS] " + $p) }
foreach ($w in $warns)  { Write-Output ("[WARN] " + $w) }
foreach ($f in $fails) { Write-Output ("[FAIL] " + $f) }
""
if ($fails.Count -gt 0) {
    Write-Output ("RESULT: FAILED - " + $fails.Count + " failing check(s).")
    exit 1
}
Write-Output ("RESULT: PASSED - " + $passes.Count + " checks passed, " + $warns.Count + " warning(s)." + $(if ($Quick) { " (quick mode)" } else { "" }))
exit 0
