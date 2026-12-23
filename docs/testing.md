# Testing MimeDeck

Run all examples from the project root. The current target comes from `extension/manifest.json`.

## Local verification

Build with Python 3, then run the package and Node checks in the README. For Linux integration tests, use a disposable machine with Thunderbird, Python 3.12, cryptography, OpenSSL, Bash, and Node.js 22 or newer. Never give the tests the path to your regular profile. Marionette is started with privileged access for the duration of the tests.

```sh
export TB=/absolute/path/to/thunderbird
mkdir -p report
bash ci/native.sh "$TB"
```

The suite uses generated keys and temporary profiles. The TLS, WebDAV and SMTP fixtures listen on loopback. CI isolates tests in a network namespace. Use a disposable checkout locally because fixture keys remain under the ignored test directories.

| Suite | Checks |
| --- | --- |
| test-ca.sh | CA chain and trust, policy, sources, TLS, WebDAV, credentials, compose windows, renewal and alerts |
| languages.py | All six locales, dashboard, icon, settings, About links, diagnostic counts and restart |
| certificate_matrix.py | Aliases, duplicate import, validity windows, certificate purpose and independent identities |
| secure_mail.py | Signed, encrypted messages through a local SMTP sink, two profiles and reading mail after key rotation |
| performance.py | Scans of 100 and 1,000 certificates and recipient rechecks. Timings are diagnostic. |
| profile_upgrade.py | Migration from an earlier XPI, saved settings, NSS, WebDAV and removal |
| dashboard.py and ui_layout.py | Simulated extension API in Chromium, navigation, layouts, themes and export consent |

To run migration separately, place the original `SMIME-Certificate-Sync-0.9.6.xpi` in `dist/` and run `python3 tests/profile_upgrade.py "$TB"`. This historical binary is excluded from the public repository. For UI tests install Python Playwright and Chromium as shown in the workflow. Set CHROMIUM only to override the bundled browser.

## Compatibility checks

The daily schedule and code changes exercise the latest builds in four channels. Individual channels and the full archive are available by manual dispatch. The downloader checks SHA-512 against Mozilla's published checksums and validates the application version. The original XPI and its SHA256SUMS file are retained together for 14 days. Separate channel reports contain build metadata and test logs. Profiles and private keys are excluded.

## Automatic releases

1. Add a `## X.Y.Z` section to [CHANGELOG.md](../CHANGELOG.md) with the changes users will notice. Increase `version` in `extension/manifest.json` using three numeric components. Merge the change into `main`.
2. The package job builds the XPI, checks reproducibility, runs unit and UI tests and records the SHA-256. The ESR, stable, Beta and Daily jobs each verify that artifact before testing. Only a disposable copy can have its compatibility ceiling raised.
3. After all checks pass, [auto-release.yml](../.github/workflows/auto-release.yml) downloads the original artifact without rebuilding, verifies its digest and manifest, and creates a stable Latest release tagged `vX.Y.Z` at the tested commit. The release notes use the matching changelog section and compatibility range from the manifest. The job verifies the published notes, XPI, checksum file and update feed. A separate test installs the previous release and checks the public update channel in a disposable profile.

Existing tags and older versions are skipped. Scheduled runs, pull requests and partial test matrices cannot publish. The release job checks that the tested commit is still at the tip of main.

If tests fail, fix the problem and use **Actions → Thunderbird compatibility → Run workflow** on **main** with **channels** and **Publish** selected to retry the same unreleased version. Manual runs default to testing only. If the release already exists, inspect its assets and bump the version for any correction.

## Windows and deployment testing

Manual testing is underway on Windows.

Verify Windows 11, a real SMB share and VPN reconnects, operating-system credential prompts, native file pickers, existing production policies and translated text with native speakers. Check the current channel results in Actions. A green Linux run alone does not cover those environments.
