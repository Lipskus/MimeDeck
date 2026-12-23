# Adapted from Lipskus/ShiftBird ci/thunderbird.py under MPL-2.0.
"""Resolve a Mozilla build, verify the Linux archive and prepare a disposable test XPI."""
import configparser
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import zipfile

CHANNELS = dict(esr="ESR", stable="VERSION", beta="DEVEL_VERSION", daily="NIGHTLY_VERSION")
ROOT = "https://archive.mozilla.org/pub/thunderbird"
REPORT = Path("report")
META = REPORT / "build.json"


def fetch(url, dest=None):
    cmd = ["curl", "--proto", "=https", "--proto-redir", "=https", "-fsSL",
           "--retry", "3", "--connect-timeout", "20", "--max-time", "180", url]
    if dest:
        subprocess.run(cmd + ["-o", str(dest)], check=True)
    else:
        return subprocess.check_output(cmd, text=True)


def resolve(channel):
    versions = json.loads(fetch("https://product-details.mozilla.org/1.0/thunderbird_versions.json"))
    key = "THUNDERBIRD_ESR" if channel == "esr" else "LATEST_THUNDERBIRD_" + CHANNELS.get(channel,"")
    v = versions[key] if channel in CHANNELS else channel
    if not re.fullmatch(r"[1-9]\d*(?:\.\d+){1,3}(?:esr|[ab]\d+)?", v):
        raise ValueError("Unexpected Mozilla version")
    if channel == "daily":
        root = ROOT + "/nightly/latest-comm-central-l10n"
        prefix = f"thunderbird-{v}.pl.linux-x86_64"
        name = prefix + ".tar.xz"
        checks = fetch(f"{root}/{prefix}.checksums")
        sums = [x[0] for x in map(str.split, checks.splitlines())
                if len(x) == 4 and x[1] == "sha512" and x[3] == name]
    else:
        root = ROOT + "/releases/" + v
        name = f"linux-x86_64/en-US/thunderbird-{v}.tar.xz"
        checks = fetch(root + "/SHA512SUMS")
        sums = [x[0] for x in map(str.split, checks.splitlines()) if len(x) == 2 and x[1] == name]
    if len(sums) != 1 or not re.fullmatch("[0-9a-f]{128}", sums[0]):
        raise ValueError("Missing or ambiguous Mozilla checksum")
    REPORT.mkdir(exist_ok=True)
    meta = dict(channel=channel, version=v, url=root+"/"+name, sha512=sums[0])
    META.write_text(json.dumps(meta, indent=2))
    print(channel, v, sums[0][:16])
    if os.getenv("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print(f"build={v}-{sums[0][:32]}", file=out)
            print(f"version={v}", file=out)


def install():
    meta = json.loads(META.read_text())
    v = meta["version"]
    archive = Path(v + ".tar.xz")
    if not archive.exists():
        fetch(meta["url"], archive)
    with archive.open("rb") as f:
        if hashlib.file_digest(f, "sha512").hexdigest() != meta["sha512"]:
            raise ValueError("Archive differs from Mozilla checksum. Retry after mirror sync.")
    with tarfile.open(archive, "r:xz") as tar:
        tar.extractall(v, filter="data")
    app = Path(v, "thunderbird")
    config = configparser.ConfigParser(interpolation=None)
    config.read(app/"application.ini")
    actual = config["App"]["Version"]
    if actual != re.sub(r"(b\d+|esr)$", "", v) and actual != v:
        raise ValueError(f"Expected {v}, found {actual}")
    meta.update(buildID=config["App"]["BuildID"])
    META.write_text(json.dumps(meta, indent=2))


def prepare():
    meta = json.loads(META.read_text())
    manifest = json.loads(Path("extension/manifest.json").read_text())
    xpi = Path("dist", f"MimeDeck-{manifest['version']}.xpi")
    meta["original_sha256"] = hashlib.sha256(xpi.read_bytes()).hexdigest()
    gecko = manifest["browser_specific_settings"]["gecko"]
    major = int(meta["version"].split(".")[0])
    maximum = int(gecko["strict_max_version"].split(".")[0])
    meta["compatibility_probe"] = major > maximum
    if major > maximum:
        # Keep the original unchanged. Only the local test resolver uses this copy.
        target = Path("probe.xpi")
        gecko["strict_max_version"] = f"{major}.*"
        with zipfile.ZipFile(xpi) as src, zipfile.ZipFile(target, "w") as dst:
            for f in src.infolist():
                data = src.read(f)
                if f.filename == "manifest.json":
                    data = json.dumps(manifest).encode()
                dst.writestr(f, data)
        print("TEST ONLY: upper bound raised in disposable CI build")
        target.replace(xpi)
    META.write_text(json.dumps(meta, indent=2))


if __name__ == "__main__":
    if sys.argv[1] == "resolve":
        resolve(sys.argv[2])
    else:
        {"install": install, "prepare": prepare}[sys.argv[1]]()
