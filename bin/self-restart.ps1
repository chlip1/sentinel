# A restart Sentinel asks for itself on Windows, 20 seconds from now; see docs/windows.md.
& node (Join-Path $PSScriptRoot '..\scripts\windows\self-restart.mjs') @args
exit $LASTEXITCODE
