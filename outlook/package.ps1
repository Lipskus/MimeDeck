param([switch]$TestInstall)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $env:DOTNET_ROLL_FORWARD = 'Major'
    dotnet tool install wix --version 4.0.6 --tool-path obj/tools
    if ($LASTEXITCODE) { throw 'Cannot install WiX' }
    New-Item -Type Directory -Force bin/packages | Out-Null
    foreach ($arch in 'x86','x64') {
        $msi = "$PSScriptRoot\bin\packages\MimeDeck-Outlook-0.2.0-$arch.msi"
        ./obj/tools/wix.exe build Installer.wxs -arch $arch -o $msi
        if ($LASTEXITCODE) { throw "Packaging failed for $arch" }
        if ($TestInstall) {
            if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Use disposable GitHub-hosted runners for install tests' }
            $key = 'HKLM:\Software\Microsoft\Office\Outlook\Addins\MimeDeck.Outlook'
            if ($arch -eq 'x86') { $key = $key.Replace('Software\','Software\WOW6432Node\') }
            if (Test-Path $key) { throw 'Existing registration' }
            $install = Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /qn /norestart" -Wait -PassThru
            if ($install.ExitCode) { throw "Install failed $($install.ExitCode)" }
            try {
                $values = Get-ItemProperty $key
                $manifest = $values.Manifest -replace '^file:///','' -replace '\|vstolocal$',''
                if ($values.LoadBehavior -ne 3 -or !(Test-Path $manifest)) { throw 'Invalid registration' }
                if (!(Select-String -Quiet -Path $manifest -Pattern 'MimeDeck.Outlook.dll.manifest')) { throw 'Invalid deployment manifest' }
                if (!(Select-String -Quiet -Path (Join-Path (Split-Path $manifest) 'MimeDeck.Outlook.dll.manifest') -Pattern 'MimeDeck.ThisAddIn')) { throw 'Missing VSTO entry point' }
            } finally {
                $remove = Start-Process msiexec.exe -ArgumentList "/x `"$msi`" /qn /norestart" -Wait -PassThru
                if ($remove.ExitCode -or (Test-Path $key) -or (Test-Path $manifest)) { throw 'Incomplete uninstall' }
            }
        }
    }
    Get-ChildItem bin/packages/*.msi | ForEach-Object {
        (Get-FileHash $_.FullName).Hash.ToLowerInvariant() + '  ' + $_.Name
    } | Set-Content bin/packages/SHA256SUMS -Encoding ascii
} finally { Pop-Location }
