"""Trigger the Thunderbird timer callback in an isolated profile. Only install the old XPI."""
from pathlib import Path
import hashlib
import sys
import tempfile
import time
from profile_lab import Lab, client

binary, old, before, target, digest = sys.argv[1:]
addon = 'smime-certificate-sync@sailman.eu'
with tempfile.TemporaryDirectory() as temp:
    lab = Lab(temp)
    with client(binary, lab, "updater") as c:
        assert c.open(Path(old).resolve()) == before
        settings = c.settings(language="pl", theme="dark", scale=120, startup=False)["settings"]
        print("Installed", before, flush=True)
        assert c.run("""
          const a = await AddonManager.getAddonByID(appID);
          return AddonManager.shouldAutoUpdate(a) && !!(a.permissions & AddonManager.PERM_CAN_UPGRADE);
        """), "Automatic upgrades are not enabled"
        c.run("""
          // Marionette disables extension updates. Restore the normal Thunderbird setting in this profile only.
          Services.prefs.setBoolPref("extensions.update.enabled", true);
          Services.prefs.setBoolPref("extensions.getAddons.cache.enabled", false);
          const {AddonManagerPrivate} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
          AddonManagerPrivate.backgroundUpdateCheck();
        """)
        for _ in range(120):
            version = c.run("return (await AddonManager.getAddonByID(appID))?.version;")
            if version == target:
                break
            time.sleep(1)
        assert version == target, (version, target)
        print("Background update", before, "->", target, flush=True)
        c.stop()
        installed = c.profile / "extensions" / (addon + ".xpi")
        assert hashlib.sha256(installed.read_bytes()).hexdigest() == digest
        c.start()
        assert c.open(None) == target
        assert c.call("status")["settings"] == settings
        print("PASS installed SHA-256, restart and saved settings", flush=True)
