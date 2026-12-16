#!/usr/bin/env python3
"""Fork-owned. Builds TripleSub-Chrome-extension.zip from browser-extension/ and checks it.

The zip holds one folder, TripleSub-Chrome-extension/, with manifest.json directly inside: the folder people pick in Chrome's
"Load unpacked". Tests, browser tests and the READMEs are left out; LICENSE and THIRD_PARTY_NOTICES.md are added (the project is MIT
and the bundled learner data has credits). Entries are sorted with fixed times, so the same files give the same zip.

    python3 tools/build_chrome_extension_zip.py OUT.zip      build, then check, then print the size and SHA-256
    python3 tools/build_chrome_extension_zip.py --check ZIP  check a zip only

The check fails when a file the manifest, a page, the service worker or the code names is missing, so a zip never ships broken.
"""
import argparse
import hashlib
import json
import posixpath
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDER = "TripleSub-Chrome-extension"
SKIP_DIRS = {"test", "browser-tests"}
SKIP_FILES = {"README.md", "fonts/README.md"}
NOTICES = ("LICENSE", "THIRD_PARTY_NOTICES.md")
FIXED_TIME = (2000, 1, 1, 0, 0, 0)
FORBIDDEN_SUFFIXES = (".pem", ".crx", ".key", ".p12", ".pfx")
LEARNER_FILE = re.compile(r"'([a-z]{2}-[\w-]+\.(?:txt|model))'")


def source_files(source):
    for path in sorted(p for p in source.rglob("*") if p.is_file()):
        rel = path.relative_to(source).as_posix()
        parts = rel.split("/")
        if any(part.startswith(".") for part in parts) or (len(parts) > 1 and parts[0] in SKIP_DIRS) or rel in SKIP_FILES:
            continue
        yield rel, path


def build(out, source=ROOT / "browser-extension", repo_root=ROOT):
    entries = [(rel, path.read_bytes()) for rel, path in source_files(source)]
    entries += [(name, (repo_root / name).read_bytes()) for name in NOTICES]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in sorted(entries):
            info = zipfile.ZipInfo(f"{FOLDER}/{name}", FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, data)


def _manifest_paths(manifest):
    paths = list(manifest.get("icons", {}).values())
    action = manifest.get("action", {})
    icon = action.get("default_icon", {})
    paths += list(icon.values()) if isinstance(icon, dict) else [icon]
    paths += [manifest.get("background", {}).get("service_worker"), manifest.get("options_ui", {}).get("page"), action.get("default_popup")]
    for script in manifest.get("content_scripts", []):
        paths += script.get("js", []) + script.get("css", [])
    for group in manifest.get("web_accessible_resources", []):
        paths += [r for r in group.get("resources", []) if "*" not in r]
    return [p for p in paths if p]


def _page_refs(name, text):
    """Relative files a page or stylesheet names, as paths inside the extension folder."""
    base = posixpath.dirname(name)
    refs = []
    if name.endswith(".html"):
        refs += re.findall(r'(?:src|href)="([^"#?]+)"', text)
    refs += re.findall(r"url\(['\"]?([^'\")]+)['\"]?\)", text)
    return [posixpath.normpath(posixpath.join(base, r)) for r in refs if not re.match(r"^(https?:|data:|chrome-extension:|/)", r)]


def problems(zip_path):
    """Everything wrong with [zip_path]; an empty list means it is complete and clean."""
    found = []
    with zipfile.ZipFile(zip_path) as archive:
        names = archive.namelist()
        prefix = FOLDER + "/"
        stray = [n for n in names if not n.startswith(prefix) or ".." in n.split("/")]
        if stray:
            return [f"outside {FOLDER}/: {stray[:3]}"]
        inside = {n[len(prefix):] for n in names if not n.endswith("/")}
        found += [f"not for users: {n}" for n in sorted(inside) if n.split("/")[0] in SKIP_DIRS or n in SKIP_FILES or n.lower().endswith(FORBIDDEN_SUFFIXES)]
        found += [f"missing notice: {n}" for n in NOTICES if n not in inside]
        if "manifest.json" not in inside:
            return found + ["manifest.json is not directly inside the folder"]
        manifest = json.loads(archive.read(prefix + "manifest.json"))
        if not manifest.get("key"):
            found.append("manifest.json has no public key, so the extension ID would follow the folder")
        if "fonts/Vazirmatn-wght.woff2" in inside and "fonts/OFL.txt" not in inside:
            found.append("the bundled font has no licence file")

        needed = {p: "manifest.json" for p in _manifest_paths(manifest)}
        for name in sorted(inside):
            if name.endswith((".html", ".css")):
                for ref in _page_refs(name, archive.read(prefix + name).decode("utf-8")):
                    needed.setdefault(ref, name)
            if name.endswith(".js"):
                text = archive.read(prefix + name).decode("utf-8")
                for call in re.findall(r"importScripts\(([^)]*)\)", text):
                    for ref in re.findall(r"'([^']+)'", call):
                        needed.setdefault(ref, name)
                for ref in re.findall(r"getURL\('([^']+)'\)", text):
                    needed.setdefault(ref, name)
                if name == "background.js":
                    for ref in LEARNER_FILE.findall(text):
                        needed.setdefault(f"data/learner-data/{ref}", name)
        found += [f"{who} needs {path}, which is not in the zip" for path, who in sorted(needed.items()) if path not in inside]
    return found


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("zip", help="the zip to build, or to check with --check")
    parser.add_argument("--check", action="store_true", help="only check an existing zip")
    args = parser.parse_args(argv)
    if not args.check:
        build(args.zip)
    issues = problems(args.zip)
    for issue in issues:
        print(f"PROBLEM: {issue}", file=sys.stderr)
    if issues:
        return 1
    data = Path(args.zip).read_bytes()
    print(f"{args.zip}: {len(data):,} bytes, sha256 {hashlib.sha256(data).hexdigest()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
