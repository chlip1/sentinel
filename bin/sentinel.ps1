# sentinel [start | stop | restart | logs | <private command>] on Windows; see docs/windows.md.
# Where the computer does not allow scripts, use bin\sentinel.cmd: it does the same without PowerShell.
& node (Join-Path $PSScriptRoot '..\scripts\windows\sentinel.mjs') @args
exit $LASTEXITCODE
