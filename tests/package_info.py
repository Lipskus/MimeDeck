"""Resolve the exact package under test from the checked-out manifest."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "extension/manifest.json").read_text(encoding="utf-8"))
VERSION = MANIFEST["version"]
XPI = ROOT / "dist" / f"MimeDeck-{VERSION}.xpi"
