# PreToolUse guard for shell commands (reads the tool event JSON on STDIN).
# Exit 2 = block the tool call; the reason text is surfaced to the agent.
$ErrorActionPreference = "SilentlyContinue"
$raw = ""
try { $raw = [Console]::In.ReadToEnd() } catch { }
$cmd = ""
if ($raw) {
    try {
        $j = $raw | ConvertFrom-Json
        foreach ($path in @(@("tool_input","command"), @("input","command"), @("command"))) {
            $v = $j
            $ok = $true
            foreach ($seg in $path) {
                if ($null -eq $v -or -not ($v.PSObject.Properties.Name -contains $seg)) { $ok = $false; break }
                $v = $v.$seg
            }
            if ($ok -and $v) { $cmd = [string]$v; break }
        }
    } catch { }
}
if (-not $cmd) { exit 0 }

$rules = @(
    @{ p = 'service_role';  r = "Blocked: command references the Supabase service_role key. It must never be used or stored in this repo." },
    @{ p = '(?i)git\s+reset\s+--hard';  r = "Blocked: destructive git reset --hard. Ask the user before discarding working-tree changes." },
    @{ p = '(?i)git\s+push\s+.*--force'; r = "Blocked: force push. Requires explicit user approval." },
    @{ p = '(?i)git\s+clean\s+-';       r = "Blocked: git clean discards untracked files. Requires explicit user approval." },
    @{ p = '(?i)\btruncate\s+(table\s+)?public\.'; r = "Blocked: TRUNCATE on public schema. Use an additive, user-confirmed migration instead." },
    @{ p = '(?i)\bdrop\s+(table|schema)\s+public\.'; r = "Blocked: DROP on public schema. Use an additive, user-confirmed migration instead." },
    @{ p = '(?i)remove-item\b.*-recurse.*-force';  r = "Blocked: recursive force delete. Requires explicit user approval." },
    @{ p = '(?i)\brm\s+-rf\b';          r = "Blocked: rm -rf. Requires explicit user approval." }
)
foreach ($rule in $rules) {
    if ($cmd -match $rule.p) {
        [Console]::Error.WriteLine($rule.r)
        Write-Output $rule.r
        exit 2
    }
}
exit 0
