"""Prepare the original XPI in the read-only package job, before any probes."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

VERSION = re.compile(r"(?:0|[1-9][0-9]*)(?:[.](?:0|[1-9][0-9]*)){2}")


def parts(value):
    if not VERSION.fullmatch(value):
        raise ValueError(f"Expected a numeric major.minor.patch version, got {value!r}")
    return tuple(map(int, value.split(".")))


def decision(version, tags, previous=None):
    number = parts(version)
    if "v" + version in tags:
        return False, "tag already exists"
    if any(parts(t[1:]) >= number for t in tags if t.startswith("v") and VERSION.fullmatch(t[1:])):
        return False, "newer stable tag exists"
    if previous is not None and number <= parts(previous):
        return False, "manifest version did not increase"
    return True, "new release"


def plan():
    version = json.loads(Path("extension/manifest.json").read_text())["version"]
    parts(version)
    package = Path("dist", f"MimeDeck-{version}.xpi")
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    (package.parent / "SHA256SUMS").write_text(f"{digest}  {package.name}\n")
    publish, reason = False, "test-only run"
    if os.environ["GITHUB_REF"] == "refs/heads/main":
        event = os.environ["GITHUB_EVENT_NAME"]
        manual = event == "workflow_dispatch" and os.getenv("PUBLISH") == "true" and os.getenv("SCOPE") == "channels"
        if event == "push" or manual:
            previous = None
            if event == "push":
                before = os.environ["BEFORE"]
                if not re.fullmatch("[0-9a-f]{40}", before) or before == "0" * 40:
                    raise ValueError("Cannot verify previous manifest")
                previous = json.loads(subprocess.check_output(
                    ["git", "show", before + ":extension/manifest.json"]))["version"]
                parts(previous)
            tags = subprocess.check_output(["git", "tag", "-l", "v*"], text=True).splitlines()
            publish, reason = decision(version, tags, previous)
    summary = f"MimeDeck {version} — {reason}. SHA-256 `{digest}`."
    print(summary)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
        print(summary, file=f)
    with open(os.environ["GITHUB_OUTPUT"], "a") as f:
        print(f"version={version}\nsha256={digest}\npublish={str(publish).lower()}", file=f)
        print(f"artifact=mimedeck-{os.environ['GITHUB_RUN_ATTEMPT']}", file=f)


if __name__ == "__main__":
    plan()
