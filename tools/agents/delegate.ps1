<#
.SYNOPSIS
  Hands one task to a Cursor Agent worker (Grok by default) in its own git worktree.

.DESCRIPTION
  The supervisor (Claude Code) writes a brief, runs this, reviews what comes back, and
  owns the commit, the PR and the board. The worker never touches git - see
  .cursor/rules/delegated-worker.mdc and the deny-list in .cursor/cli.json.

  First run   : creates the worktree <WorktreeRoot>\<TaskId> on a new branch from -Base,
                installs dependencies, drops the brief in as .agent-brief.md, runs the worker.
  Feedback run: -Feedback <file> copies the review into .agent-feedback.md and RESUMES the
                worker's previous Cursor session, so it keeps its context.

  Every run's raw event stream is kept in .agents\runs\<TaskId>\ (gitignored); the last
  session id is in session.txt there.

.EXAMPLE
  powershell -File tools\agents\delegate.ps1 -TaskId T-021 -Branch feat/mobile-onboarding -Brief .agents\briefs\T-021.md
  powershell -File tools\agents\delegate.ps1 -TaskId T-021 -Feedback .agents\briefs\T-021.review-1.md
#>
param(
  [Parameter(Mandatory = $true)] [ValidatePattern('^[A-Za-z0-9._-]+$')] [string] $TaskId,
  [string] $Branch,
  [string] $Base = 'main',
  [string] $Brief,
  [string] $Feedback,
  [string] $Model = 'grok-4.7-high',
  [int] $TimeoutMinutes = 90,
  # Only re-check the worktree's protected paths; run no worker.
  [switch] $GuardOnly,
  [string] $WorktreeRoot = $(if ($env:BORO_WT_ROOT) { $env:BORO_WT_ROOT } else { 'D:\boro-wt' })
)

$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Wt = Join-Path $WorktreeRoot $TaskId
$Runs = Join-Path $Repo ".agents\runs\$TaskId"
New-Item -ItemType Directory -Force $Runs | Out-Null
$SessionFile = Join-Path $Runs 'session.txt'
$isFeedback = [bool] $Feedback

$GuardRails = @('.cursor\cli.json', '.cursor\rules\delegated-worker.mdc')

function Run-Git { git -C $Repo @args; if ($LASTEXITCODE -ne 0) { throw "git $args failed" } }

# Protected paths. Cursor's `Write(...)` deny rules are NOT enforced on its edit tool
# under --force (verified 2026-11-17: CLAUDE.md, PLAN.md and README.md were all writable
# whatever the pattern); its Shell(...) denies do hold. So file protection is enforced
# here, after every run: anything a worker may not touch is restored and reported, so
# it can never reach a commit. Also runnable alone with -GuardOnly.
function Invoke-Guard {
  $protected = '^(CLAUDE\.md|PLAN\.md|\.cursor/|\.claude/|\.github/|(.*/)?\.env(\..*)?$)'
  # Any MODIFIED tracked migration is an applied one; new migration files are fine.
  $appliedMigration = '^packages/db/migrations/[^/]+\.sql$'
  $tracked = @(git -C $Wt diff --name-only HEAD)
  $untracked = @(git -C $Wt ls-files --others --exclude-standard)
  foreach ($f in $tracked) {
    if ($f -match $protected -or $f -match $appliedMigration) {
      git -C $Wt checkout HEAD -- $f
      Write-Output "PROTECTED: worker modified $f - restored from HEAD. Raise it in review."
    }
  }
  foreach ($f in $untracked) {
    # An unmodified copy of a guard-rail file is ours, not the worker's.
    $mine = Join-Path $Repo $f
    if ($GuardRails -contains ($f -replace '/', '\') -and (Test-Path $mine) -and
        (Get-FileHash $mine).Hash -eq (Get-FileHash (Join-Path $Wt $f)).Hash) { continue }
    if ($f -match $protected) {
      Remove-Item -Force (Join-Path $Wt $f)
      Write-Output "PROTECTED: worker created $f - deleted. Raise it in review."
    }
  }
  if ($tracked -contains 'pnpm-lock.yaml') {
    Write-Output 'WARNING: pnpm-lock.yaml changed - dependencies were added or removed (R3). Check the brief allowed it.'
  }
  Write-Output 'changes:'
  git -C $Wt status --short
}

if ($GuardOnly) {
  if (-not (Test-Path $Wt)) { throw "No worktree at $Wt" }
  Invoke-Guard
  exit 0
}

# -- 1. worktree --------------------------------------------------------------
if ($isFeedback) {
  if (-not (Test-Path $Wt)) { throw "No worktree at $Wt - run without -Feedback first." }
  if (-not (Test-Path $SessionFile)) { throw "No session.txt in $Runs; cannot resume." }
  Copy-Item (Resolve-Path $Feedback) (Join-Path $Wt '.agent-feedback.md') -Force
} else {
  if (-not $Branch -or -not $Brief) { throw '-Branch and -Brief are required for a first run.' }
  # CLAUDE.md section 11: <type>/<kebab-summary>, never an AI tool's name.
  node (Join-Path $Repo 'tools\git\check-branch-name.mjs') $Branch
  if ($LASTEXITCODE -ne 0) { throw "Branch name '$Branch' breaks CLAUDE.md section 11." }
  if (Test-Path $Wt) { throw "$Wt already exists. Use -Feedback to continue it, or remove it first." }
  New-Item -ItemType Directory -Force $WorktreeRoot | Out-Null
  git -C $Repo show-ref --verify --quiet "refs/heads/$Branch"
  if ($LASTEXITCODE -eq 0) { Run-Git worktree add $Wt $Branch }
  else { Run-Git worktree add -b $Branch $Wt $Base }

  # The branch may predate the .gitignore rules; exclude the scratch files for every
  # worktree via the shared info/exclude so they can never be committed.
  $exclude = Join-Path (git -C $Repo rev-parse --git-common-dir) 'info\exclude'
  if (-not [IO.Path]::IsPathRooted($exclude)) { $exclude = Join-Path $Repo $exclude }
  $have = if (Test-Path $exclude) { Get-Content $exclude } else { @() }
  foreach ($p in '.agent-brief.md', '.agent-report.md', '.agent-feedback.md', '.agents/') {
    if ($have -notcontains $p) { Add-Content -Path $exclude -Value $p }
  }

  Copy-Item (Resolve-Path $Brief) (Join-Path $Wt '.agent-brief.md') -Force
  Write-Output "installing dependencies in $Wt ..."
  Push-Location $Wt
  try { pnpm install --frozen-lockfile --prefer-offline --reporter=silent; if ($LASTEXITCODE -ne 0) { throw 'pnpm install failed' } }
  finally { Pop-Location }
}

# The guard rails must be present even on a branch cut before they were committed:
# without .cursor/cli.json the worker runs with NO shell deny-list. Copied in when
# missing, on every run. NOT added to info/exclude — that file is shared by every
# worktree, so excluding them there hides them from the main checkout too. They stay
# visible as untracked; the guard skips them while they match the supervisor's copy.
foreach ($f in $GuardRails) {
  $dst = Join-Path $Wt $f
  if (-not (Test-Path $dst)) {
    New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null
    Copy-Item (Join-Path $Repo $f) $dst
  }
}

# -- 2. the worker ------------------------------------------------------------
# Prompts are fixed sentences with no quotes, so Windows argument quoting cannot mangle
# them; everything task-specific travels in the brief/feedback FILES.
$prompt = if ($isFeedback) {
  'You are resuming a delegated task. Read .agent-feedback.md in the workspace root: it is the supervisor review of your previous attempt. Address every point, re-run the checks, and rewrite .agent-report.md. Follow .cursor/rules/delegated-worker.mdc. Do not commit.'
} else {
  'You are a delegated implementation worker. Read .agent-brief.md in the workspace root and carry it out exactly, following CLAUDE.md and .cursor/rules/delegated-worker.mdc. Leave changes uncommitted and finish by writing .agent-report.md.'
}

$cliArgs = @('-p', '--output-format', 'stream-json', '--model', $Model, '--force', '--trust',
             '--workspace', $Wt)
if ($isFeedback) { $cliArgs += @('--resume', (Get-Content $SessionFile -Raw).Trim()) }
$cliArgs += $prompt

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$log = Join-Path $Runs "$stamp.jsonl"
Write-Output "worker: $Model  worktree: $Wt  log: $log"

# A background JOB rather than Start-Process: `cursor-agent` is a .ps1 shim that
# Start-Process cannot launch, and launching it through a nested powershell.exe with
# redirected handles produced an empty log and swallowed this script's own output.
# Called normally (`&`) inside a job, arguments pass through intact and the event
# stream is written to the log line by line, so it can be tailed while it runs.
$job = Start-Job -ArgumentList $Wt, $log, $cliArgs -ScriptBlock {
  param($wt, $log, $cliArgs)
  Set-Location $wt
  & cursor-agent @cliArgs 2>&1 | ForEach-Object { "$_" } | Out-File -FilePath $log -Encoding utf8
}
if (-not (Wait-Job $job -Timeout ($TimeoutMinutes * 60))) {
  Stop-Job $job
  Write-Output "TIMED OUT after $TimeoutMinutes min - worker stopped. Partial log: $log"
}
Receive-Job $job -ErrorAction SilentlyContinue | Out-Null
Remove-Job $job -Force

# -- 3. what came back --------------------------------------------------------
$result = $null
foreach ($line in Get-Content $log -ErrorAction SilentlyContinue) {
  try { $evt = $line | ConvertFrom-Json } catch { continue }
  if ($evt.session_id) { Set-Content -Path $SessionFile -Value $evt.session_id }
  if ($evt.type -eq 'result') { $result = $evt }
}

Write-Output '----------------------------------------'
if ($result) {
  Write-Output ("result: {0}  ({1} s)" -f $(if ($result.is_error) { 'ERROR' } else { 'ok' }), [math]::Round($result.duration_ms / 1000))
} else {
  Write-Output 'result: no result event - the last lines of the log:'
  Get-Content $log -Tail 20 -ErrorAction SilentlyContinue
}
$report = Join-Path $Wt '.agent-report.md'
Write-Output ("report: " + $(if (Test-Path $report) { $report } else { 'MISSING - the worker did not write one' }))

Invoke-Guard
