"""Build the XPI using only the Python standard library."""

import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
EXTENSION = ROOT / "extension"
VERSION = json.loads((EXTENSION / "manifest.json").read_text(encoding="utf-8"))["version"]


def build_xpi(output):
    output.parent.mkdir(exist_ok=True, parents=True)
    with ZipFile(output, "w", compression=ZIP_DEFLATED, compresslevel=9) as package:
        for path in sorted(EXTENSION.rglob("*")):
            if path.is_file():
                entry = ZipInfo(path.relative_to(EXTENSION).as_posix(), (2026, 12, 14, 0, 0, 0))
                entry.external_attr = 0o644 << 16
                package.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as package:
        if package.testzip() is not None or "manifest.json" not in package.namelist():
            raise ValueError("Invalid XPI archive")
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist" / f"MimeDeck-{VERSION}.xpi")
    args = parser.parse_args()
    print(build_xpi(args.output.resolve()))
