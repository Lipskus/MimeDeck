# Testing MimeDeck

Run all examples from the project root. The historical digits in test filenames identify the original regression suite. The current target is 0.9.8.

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
| matrix095.py | Aliases, duplicate import, validity windows, certificate purpose and independent identities |
| mail095.py | Signed, encrypted messages through a local SMTP sink, two profiles and reading mail after key rotation |
| perf095.py | Scans of 100 and 1,000 certificates and recipient rechecks. Timings are diagnostic. |
| upgrade095.py | Migration from an earlier XPI, saved settings, NSS, WebDAV and removal |
| ui071.py and ui090.py | Simulated extension API in Chromium, navigation, layouts, themes and export consent |

To run migration separately, place the original `SMIME-Certificate-Sync-0.9.6.xpi` in `dist/` and run `python3 tests/upgrade095.py "$TB"`. This historical binary is excluded from the public repository. For UI tests install Python Playwright and Chromium as shown in the workflow. Set CHROMIUM only to override the bundled browser.

## Compatibility checks

The daily schedule and code changes exercise the latest builds in four channels. Individual channels and the full archive are available by manual dispatch. The downloader checks SHA-512 against Mozilla's published checksums and validates the application version. Artifacts contain build metadata and test logs for 14 days. They exclude profiles, private keys and XPI files. The compatibility workflow does not publish releases.

## Windows and deployment testing

Manual testing is underway on Windows.

Verify Windows 11, a real SMB share and VPN reconnects, operating-system credential prompts, native file pickers, existing production policies and translated text with native speakers. Check the current channel results in Actions. A green Linux run alone does not cover those environments.
