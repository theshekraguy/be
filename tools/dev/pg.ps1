<#
.SYNOPSIS
  A local PostgreSQL 18 for the integration suites, on a Windows box with no Docker.

.DESCRIPTION
  Wraps the `embedded-postgres` binaries installed at $env:BORO_PG_HOME
  (default D:\boro-dev\pg) - see docs/24 s.3. It listens on 5433 so it never collides
  with a system Postgres on 5432.

  Start it only while you verify, and stop it afterwards: on an 8 GB laptop running
  Cursor, Claude Code and a Metro bundler, an idle Postgres is memory you will miss.

.EXAMPLE
  powershell -File tools/dev/pg.ps1 start
  powershell -File tools/dev/pg.ps1 newdb boro_t020     # fresh DB + extensions + every migration
  powershell -File tools/dev/pg.ps1 url boro_t020       # prints the DATABASE_URL
  powershell -File tools/dev/pg.ps1 stop
#>
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('start', 'stop', 'status', 'newdb', 'url')]
  [string] $Command,
  [Parameter(Position = 1)]
  [string] $Database = 'boro_dev'
)

$ErrorActionPreference = 'Stop'
$PgHome = if ($env:BORO_PG_HOME) { $env:BORO_PG_HOME } else { 'D:\boro-dev\pg' }
$Bin = Join-Path $PgHome 'node_modules\@embedded-postgres\windows-x64\native\bin'
$Data = Join-Path $PgHome 'data'
$Port = 5433
$Repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')

if (-not (Test-Path (Join-Path $Bin 'pg_ctl.exe'))) {
  throw "No embedded Postgres at $PgHome. See docs/24 s.3 for how to install one."
}
if ($Database -notmatch '^[a-z][a-z0-9_]{0,62}$') {
  throw "Database name must be lowercase letters, digits and underscores: '$Database'"
}

function Get-Url([string] $db) { "postgres://postgres:postgres@localhost:$Port/$db" }

switch ($Command) {
  'start' {
    & "$Bin\pg_ctl.exe" -D $Data status *> $null
    if ($LASTEXITCODE -eq 0) { Write-Output "already running on $Port"; break }
    # Not `& pg_ctl -w start`: the server inherits pg_ctl's stdout, so a caller that
    # captures output (an agent's shell tool) waits on it forever. And not
    # `Start-Process -Wait` either - that waits for the whole tree, server included.
    # Wait on pg_ctl alone; with `-w` it exits once the server accepts connections.
    $p = Start-Process -FilePath "$Bin\pg_ctl.exe" -NoNewWindow -PassThru `
      -ArgumentList @('-D', "`"$Data`"", '-o', "`"-p $Port`"", '-l', "`"$PgHome\pg.log`"", '-w', 'start') `
      -RedirectStandardOutput "$PgHome\pg_ctl.out" -RedirectStandardError "$PgHome\pg_ctl.err"
    if (-not $p.WaitForExit(60000)) { throw "pg_ctl did not return in 60 s; see $PgHome\pg.log" }
    & "$Bin\pg_ctl.exe" -D $Data status *> $null
    if ($LASTEXITCODE -ne 0) { throw "Postgres did not come up; see $PgHome\pg.log" }
    Write-Output "running on $Port"
  }
  'stop'   { & "$Bin\pg_ctl.exe" -D $Data -m fast -w stop }
  'status' { & "$Bin\pg_ctl.exe" -D $Data status }
  'url'    { Write-Output (Get-Url $Database) }
  'newdb'  {
    # Drop, create, add the extensions `infra/postgres-extensions.sql` asks for minus
    # `vector` (shimmed by migrate:shimmed), then apply every migration.
    $js = @"
import postgres from 'postgres';
const admin = postgres('$(Get-Url 'postgres')', { onnotice: () => {} });
await admin.unsafe('DROP DATABASE IF EXISTS $Database WITH (FORCE)');
await admin.unsafe('CREATE DATABASE $Database');
await admin.end();
const db = postgres('$(Get-Url $Database)', { onnotice: () => {} });
for (const e of ['pgcrypto', 'citext', 'pg_trgm', 'btree_gin', 'unaccent'])
  await db.unsafe('CREATE EXTENSION IF NOT EXISTS ' + e);
await db.end();
"@
    Push-Location (Join-Path $Repo 'packages\db')
    try {
      # `postgres` resolves from packages/db's own node_modules.
      $js | node --input-type=module -
      if ($LASTEXITCODE -ne 0) { throw 'creating the database failed' }
      $env:DATABASE_URL = Get-Url $Database
      pnpm -s migrate:shimmed
      if ($LASTEXITCODE -ne 0) { throw 'migrations failed' }
    } finally { Pop-Location }
    Write-Output "DATABASE_URL=$(Get-Url $Database)"
  }
}
