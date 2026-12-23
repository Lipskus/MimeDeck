param([string]$Thumbprint)
$ErrorActionPreference = 'Stop'
$cert = $null
try {
    if (!$Thumbprint) {
        $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=MimeDeck development only' -CertStoreLocation Cert:\CurrentUser\My -Provider 'Microsoft Enhanced RSA and AES Cryptographic Provider' -KeySpec Signature -NotAfter (Get-Date).AddDays(7)
        $Thumbprint = $cert.Thumbprint
    }
    msbuild "$PSScriptRoot/MimeDeck.csproj" /t:Rebuild /p:Configuration=Release "/p:ManifestCertificateThumbprint=$Thumbprint" /v:minimal
    if ($LASTEXITCODE) { throw 'VSTO build failed' }
    foreach ($name in 'MimeDeck.Outlook.dll','MimeDeck.Outlook.vsto','MimeDeck.Outlook.dll.manifest') {
        Get-Item "$PSScriptRoot/bin/Release/$name"
    }
} finally {
    if ($cert) { Remove-Item -Path "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey }
}
