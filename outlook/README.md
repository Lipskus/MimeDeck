# MimeDeck for Outlook Classic

**0.1.0 development build · read-only**
A C# VSTO add-in for the Windows desktop version of classic Outlook. No background service, local HTTP server or external agent. The new Outlook is outside this project.

## What the audit tells you

Open **Mail → Home → MimeDeck → S/MIME** and choose a local folder or an accessible SMB share. The dialog runs the scan on demand. The UI follows the Windows UI culture for Polish and defaults to English.

- The scanner reads the selected directory only, up to 2,000 public certificate files of at most 1 MiB each. It accepts one DER or PEM certificate per .cer, .crt or .pem file.
- **Present** means the SHA-256 fingerprint occurs in the current user's Windows **Other People** store (CurrentUser/AddressBook). **Missing** means no exact match was found. An unavailable store produces **Unknown**.
- An asterisk marks a repeated fingerprint. The first email address, issuer, expiry date and SHA-256 fingerprint are shown. A 30-day window flags upcoming expirations.
- The date and usage checks do not validate the chain, revocation, Outlook contacts, GAL, encryption settings or the certificate Outlook selects. No certificate is imported, deleted or trusted. Opening an SMB path uses Windows network credentials. Only choose trusted locations.

## Development packages

[Windows CI](https://github.com/Lipskus/MimeDeck/actions/workflows/outlook.yml) builds both MSI packages. Download the **MimeDeck-Outlook-Classic-development** artifact from a passing run. Compare the output of `Get-FileHash .\*.msi` with SHA256SUMS. These installers are unsigned development artifacts. VSTO manifests have a short-lived test signature. Do not deploy them to production or disable Office security policies.

1. Use an isolated Windows VM with .NET Framework 4.8, the VSTO runtime and classic Outlook. Open **File → Office Account → About Outlook** to identify the **Office** bitness.
2. Close Outlook. Install the matching x86 or x64 MSI as administrator. This registers the add-in for all users in the corresponding registry view.
3. Start Outlook with a disposable profile. Check **File → Options → Add-ins** and the Home ribbon in Mail. If blocked, capture the loading error and stop.
4. Compare a folder with duplicate PEM and DER copies, a damaged file and an expired certificate. Confirm that no contact or certificate is changed. Repeat with an unavailable share.
5. Close Outlook, uninstall via Windows Installed Apps and check that the registration is gone.

## Build

Use a Visual Studio 2022 Developer PowerShell with the Office development workload, .NET Framework 4.8 targeting pack, .NET 8 SDK, Git Bash and OpenSSL. From the repository root run

```powershell
bash tests/fixtures/make.sh
dotnet run --project outlook/tests -- tests/fixtures
./outlook/build.ps1
./outlook/package.ps1
```

The fixture script regenerates disposable test keys in tests/fixtures. Run it in a clean checkout. Build with `-Thumbprint` and a development code-signing certificate in CurrentUser/My to reuse an identity. Otherwise the build creates an ephemeral signing certificate and removes it with its private key. The packaging script uses WiX 4.0.6. Its optional installation tests run only on disposable GitHub-hosted Windows runners.

## Remaining validation and delivery

- Verify the ribbon and audit in real Outlook sessions on both Office architectures. Record Windows, Office build and account type for each result. Windows CI alone does not establish Outlook compatibility.
- Compare the recipient certificate returned by Outlook with contacts, GAL and the Windows store across IMAP, POP and Exchange. Test renewals, conflicting aliases, expired and revoked certificates before enabling writes.
- Add reviewed imports, recipient checks, synchronization, more languages and policy support in separate changes.
- Production signing, deployment prerequisites and an independent Outlook release gate are pending. The Thunderbird release workflow remains separate.
