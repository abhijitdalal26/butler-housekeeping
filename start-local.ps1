$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (Test-Path .pgdata/PG_VERSION) {
    $bin = Join-Path $env:ProgramFiles 'PostgreSQL/18/bin'
    & "$bin/pg_ctl.exe" -D .pgdata status
    if ($LASTEXITCODE -ne 0) {
        & "$bin/pg_ctl.exe" -D .pgdata -l .pgdata/server.log -o "-p 55481 -h 127.0.0.1" start
        if ($LASTEXITCODE -ne 0) { throw 'Could not start the demo database.' }
    }
}
if (!(Test-Path frontend/dist/index.html)) {
    npm.cmd --prefix frontend run build
    if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
}
.venv/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8011 --reload --reload-dir backend
