# Exercise the exact Audit implementation compiled into the .NET Framework add-in.
$ErrorActionPreference = 'Stop'
$compiler = Join-Path (Split-Path (Get-Command msbuild.exe).Source) 'Roslyn\csc.exe'
if (!(Test-Path $compiler)) {
    $compiler = Join-Path (Split-Path (Get-Command msbuild.exe).Source) '..\Roslyn\csc.exe'
}
$dll = Resolve-Path "$PSScriptRoot/../bin/Release/MimeDeck.Outlook.dll"
foreach ($arch in 'x86','x64') {
    $exe = Join-Path (Split-Path $dll) "AuditTests-$arch.exe"
    & $compiler /nologo "/platform:$arch" "/out:$exe" "/reference:$dll" "$PSScriptRoot/Program.cs"
    if ($LASTEXITCODE) { throw "Compilation failed on $arch" }
    & $exe "$PSScriptRoot/../../tests/fixtures"
    if ($LASTEXITCODE) { throw "Audit tests failed on $arch" }
}
