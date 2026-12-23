<p align="center">
  <img src="extension/ui-070/icon.png" width="106" alt="MimeDeck logo">
</p>
<h1 align="center">MimeDeck</h1>
<p align="center"><strong>S/MIME certificate management for Thunderbird</strong></p>
<p align="center">
  <a href="https://github.com/Lipskus/MimeDeck/actions/workflows/compatibility.yml"><img alt="Thunderbird tests" src="https://github.com/Lipskus/MimeDeck/actions/workflows/compatibility.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License MPL 2.0" src="https://img.shields.io/badge/license-MPL_2.0-173259"></a>
  <a href="https://github.com/Lipskus/MimeDeck/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Lipskus/MimeDeck"></a>
</p>
<p align="center"><a href="#try-mimedeck">Get started</a> · <a href="CHANGELOG.md">What’s new</a> · <a href="#certificate-sources">Sources</a> · <a href="#security-and-privacy">Security</a> · <a href="docs/guide-pl.md">Polski</a> · <a href="https://buycoffee.to/lipskus">☕ Buy me a coffee</a></p>

A colleague renews a certificate. The new file is on the team share, the old one is still in your profile, and both carry the same address. **Which one will Thunderbird use?**

MimeDeck compares public certificates by SHA-256 fingerprint, shows which entries are missing or approaching expiration, and checks Thunderbird’s selection for each recipient as you compose a message. It runs inside Thunderbird without a separate agent.

![English overview showing 21 certificates from three sources, 16 matches and one expired entry](docs/images/overview.png)

## Try MimeDeck

The manifest targets Thunderbird 140.0 through 162.*. Use a disposable profile first. The extension uses a privileged Thunderbird Experiment with full access.

1. Download the **MimeDeck XPI** and **SHA256SUMS** from the [latest release](https://github.com/Lipskus/MimeDeck/releases/latest).
2. In the download directory, run `sha256sum -c SHA256SUMS` or compare the result of `Get-FileHash .\MimeDeck-*.xpi` on Windows with the published SHA-256.
3. In Thunderbird, open **Add-ons and Themes → Extensions → ⚙ → Install Add-on From File** and select the downloaded XPI.
4. Open MimeDeck from the toolbar. Choose **Source folders → Add source** and start in **Audit**. Select a folder containing public recipient certificates and run **Sync now**.
5. Open **Comparison**. Review the addresses, issuer, validity and fingerprint before enabling imports.

Upgrading from **S/MIME Certificate Sync**? Install over the existing extension. The add-on ID, saved settings, WebDAV references and policy preference are unchanged.

From 0.9.9 Thunderbird checks the [GitHub update feed](https://github.com/Lipskus/MimeDeck/releases/latest/download/updates.json) according to your add-on preferences. Install once over 0.9.8 or earlier. The feed links to the tested stable XPI with SHA-256 and version bounds. GitHub receives normal download requests. The digest checks integrity and does not protect against compromise of the publishing account.

## Decide what gets imported

| Mode | What happens during a scan |
| --- | --- |
| **Audit** · default | Compare the source with the current profile. Recipient imports are disabled. |
| **Manual** | Review the proposed changes and choose which eligible certificates to import. |
| **Automatic** | Import eligible public certificates from enabled sources. Existing entries remain in the profile. |

A source can impose a stricter mode than the global setting. Domain filters apply to **every** email address on a certificate, including aliases. A match in the store does not by itself establish trust.

![Dark comparison view showing new, expired and matching certificates](docs/images/comparison.png)

## Certificate sources

| Source | Setup |
| --- | --- |
| Local folder | Choose folders, subfolders and exclusions. |
| SMB | Use a share accessible through the operating system. Windows UNC paths and mounted directories use the current user's access. |
| HTTPS | Point to a public `.cer` file or an `index.json` file listing up to 100 adjacent certificates. |
| WebDAV | Use an HTTPS directory with read access. Credentials are stored in Thunderbird’s login manager. |

For an HTTPS directory, save this file as `index.json` next to the two certificates.

```json
{"files":["alex.cer","riley.cer"]}
```

Recipient files must contain a single public DER or PEM certificate with a `.cer` extension. Keep private keys and PKCS#12 backups out of shared folders. Each file is limited to 256 KiB. A failed read can leave stale results visible. Check the source status before relying on a previous scan.

## Follow a certificate through renewal

- **My certificates** and **Mail accounts** show signing and encryption assignments by identity. Personal key import and backup use Thunderbird’s certificate manager.
- **Expiration** groups personal and recipient certificates. Enable reminders separately and review replacements before muting older entries.
- **Compose** checks To, Cc and Bcc entries for up to 50 unique recipients. Check the message’s encryption setting separately. The indicator describes certificate selection.
- **Certificate authorities** provides a separate workflow for CA certificates and email trust. Verify root fingerprints independently before changing trust.

![Expiration view with renewal dates for synthetic recipients](docs/images/expiry.png)

## Security and privacy

MimeDeck uses Mozilla NSS in the active profile. Before import it checks the file fingerprint again and requires local verification for email encryption. A local check cannot guarantee current online revocation status.

| Area | What to know |
| --- | --- |
| Privileged code | [Experiment implementation](extension/experiments/native.js) and [background bridge](extension/bridge.js). The bridge keeps calls together but does not sandbox the Experiment. |
| Network | Remote sources require optional HTTPS host access. Permission covers the host, including other ports. Disconnecting a source and revoking host access are separate actions. |
| Reports | No extension telemetry. Prefer the summary support report. Full reports and configuration exports can contain addresses, fingerprints, names and paths. |
| Removal | Disconnect WebDAV sources before uninstalling to remove stored credentials. Previously imported certificates and trust changes persist in Thunderbird. |

**Administrator deployment.** Lock the string preference `extensions.smimecertsync.policy` to enforce settings. For example, this Thunderbird policy keeps recipient imports manual and sets the global interval to 30 minutes.

```json
{
  "policies": {
    "Preferences": {
      "extensions.smimecertsync.policy": {
        "Value": "{\"mode\":\"manual\",\"interval\":30,\"scheduled\":true}",
        "Status": "locked"
      }
    }
  }
}
```

## Languages

Choose **Settings → Appearance and language**. English and Polish are joined by German, French, Spanish and Italian. The four new translations are machine-assisted drafts. Corrections are welcome. No translation service is contacted at runtime.

## Development and testing

```sh
python3 build.py
python3 tests/package_checks.py
for suite in tests/*.cjs; do node "$suite"; done
```

The [compatibility workflow](.github/workflows/compatibility.yml) checks ESR, stable, Beta and Daily on Linux x86-64. Select **Run workflow → archive** for all stable and ESR point releases in the declared range. Above the manifest ceiling, a separate CI build raises only the upper version limit. A successful probe does not extend official compatibility.

A version increase on `main` with a matching [changelog entry](CHANGELOG.md) triggers [automatic publication](docs/testing.md#automatic-releases) once the package, UI and all four Thunderbird channels pass.

See the [test guide](docs/testing.md) for native scenarios, dependencies and remaining manual checks. Screenshots come from Thunderbird 162.0 using synthetic data.

## Support

[Report a problem](https://github.com/Lipskus/MimeDeck/issues) with your operating system, Thunderbird version, MimeDeck version and reproduction steps. Never attach private keys, passwords, a real profile or unredacted diagnostics.

If MimeDeck made your work easier, you can [**buy me a coffee**](https://buycoffee.to/lipskus). In Thunderbird, look below **Settings** in the sidebar or open **About → About the author**. Support is optional and unlocks no features.

<details>
<summary>Where to find the support link in Thunderbird</summary>

![About MimeDeck and its optional coffee link](docs/images/support.png)

</details>

Licensed under the [Mozilla Public License 2.0](LICENSE). The corresponding source is available in this repository.
