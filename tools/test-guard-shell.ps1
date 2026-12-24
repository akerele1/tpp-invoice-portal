# Tests for tools/guard-shell.ps1 (the PreToolUse shell guard hook).
# Runs the guard as a child process, feeds it a tool event JSON on STDIN, and checks the exit code.
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File tools\test-guard-shell.ps1
# Exit codes: 0 = all tests passed, 1 = at least one failure.

$ErrorActionPreference = "Stop"
$guard = Join-Path $PSScriptRoot "guard-shell.ps1"
$psExe = (Get-Command powershell).Source

function Invoke-Guard([string]$stdin) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $psExe
    $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$guard`""
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $p = [System.Diagnostics.Process]::Start($psi)
    $p.StandardInput.Write($stdin)
    $p.StandardInput.Close()
    $out = $p.StandardOutput.ReadToEnd()
    $err = $p.StandardError.ReadToEnd()
    $p.WaitForExit()
    return @{ Code = $p.ExitCode; Out = $out; Err = $err }
}

function New-Event([string]$command, [string]$shape = "tool_input") {
    switch ($shape) {
        "tool_input" { $o = @{ tool_name = "execute_pwsh"; tool_input = @{ command = $command } } }
        "input"      { $o = @{ input = @{ command = $command } } }
        "flat"       { $o = @{ command = $command } }
    }
    return ($o | ConvertTo-Json -Compress -Depth 5)
}

$script:failed = 0
$script:passed = 0
function Assert-Guard([string]$name, [string]$stdin, [int]$expectCode, [string]$expectText = "") {
    $r = Invoke-Guard $stdin
    $ok = ($r.Code -eq $expectCode)
    if ($ok -and $expectText) { $ok = ($r.Out -match [regex]::Escape($expectText)) -and ($r.Err -match [regex]::Escape($expectText)) }
    if ($ok) { $script:passed++; Write-Output ("[PASS] " + $name) }
    else {
        $script:failed++
        Write-Output ("[FAIL] " + $name + " - expected exit " + $expectCode + $(if ($expectText) { " with '" + $expectText + "'" } else { "" }) + ", got exit " + $r.Code + " stdout='" + $r.Out.Trim() + "' stderr='" + $r.Err.Trim() + "'")
    }
}

# ---------- blocked: each rule ----------
$blocked = @(
    @{ n = "service_role key";            c = 'echo $env:SUPABASE_service_role';         t = "service_role" },
    @{ n = "service_role (upper case)";   c = 'echo SERVICE_ROLE';                       t = "service_role" },
    @{ n = "git reset --hard";            c = 'git reset --hard HEAD~1';                 t = "git reset --hard" },
    @{ n = "git reset --hard (caps)";     c = 'GIT RESET --HARD';                        t = "git reset --hard" },
    @{ n = "git push --force";            c = 'git push origin main --force';            t = "force push" },
    @{ n = "git push --force-with-lease"; c = 'git push --force-with-lease';             t = "force push" },
    @{ n = "git clean -fd";               c = 'git clean -fd';                           t = "git clean" },
    @{ n = "truncate public table";       c = 'psql -c "truncate table public.invoices"'; t = "TRUNCATE" },
    @{ n = "truncate public (no TABLE)";  c = 'psql -c "TRUNCATE public.locks"';         t = "TRUNCATE" },
    @{ n = "drop table public";           c = 'psql -c "DROP TABLE public.councils"';    t = "DROP" },
    @{ n = "drop schema public";          c = 'psql -c "drop schema public.x"';          t = "DROP" },
    @{ n = "Remove-Item -Recurse -Force"; c = 'Remove-Item .\site -Recurse -Force';      t = "recursive force delete" },
    @{ n = "rm -rf";                      c = 'rm -rf site';                             t = "rm -rf" },
    @{ n = "blocked inside a chain";      c = 'cd site; rm -rf vendor';                  t = "rm -rf" }
)
foreach ($b in $blocked) { Assert-Guard ("blocks: " + $b.n) (New-Event $b.c) 2 $b.t }

# ---------- allowed: ordinary commands ----------
$allowed = @(
    @{ n = "validation suite";          c = 'powershell -File tools\check.ps1' },
    @{ n = "git status";                c = 'git status' },
    @{ n = "git reset (soft)";          c = 'git reset --soft HEAD~1' },
    @{ n = "git push (no force)";       c = 'git push origin main' },
    @{ n = "Remove-Item single file";   c = 'Remove-Item .\tmp.txt' },
    @{ n = "Remove-Item -Recurse only"; c = 'Remove-Item .\tmpdir -Recurse' },
    @{ n = "rm single file";            c = 'rm notes.txt' },
    @{ n = "select from public table";  c = 'psql -c "select * from public.invoices"' },
    @{ n = "drop non-public table";     c = 'psql -c "drop table scratch.tmp"' },
    @{ n = "word containing 'rm -rf'";  c = 'echo confirm -rfx' }
)
foreach ($a in $allowed) { Assert-Guard ("allows: " + $a.n) (New-Event $a.c) 0 }

# ---------- event JSON shapes ----------
Assert-Guard "reads tool_input.command" (New-Event 'rm -rf x' "tool_input") 2 "rm -rf"
Assert-Guard "reads input.command"      (New-Event 'rm -rf x' "input")      2 "rm -rf"
Assert-Guard "reads top-level command"  (New-Event 'rm -rf x' "flat")       2 "rm -rf"

# ---------- fail-open on missing/garbled input (documents current behaviour) ----------
Assert-Guard "empty stdin -> allow"         ""                                       0
Assert-Guard "invalid JSON -> allow"        "this is not json"                       0
Assert-Guard "no command field -> allow"    '{"tool_input":{"path":"x"}}'            0
Assert-Guard "empty command -> allow"       (New-Event "")                           0

""
if ($script:failed -gt 0) { Write-Output ("RESULT: FAILED - " + $script:failed + " of " + ($script:passed + $script:failed) + " test(s) failed."); exit 1 }
Write-Output ("RESULT: PASSED - " + $script:passed + " test(s).")
exit 0
