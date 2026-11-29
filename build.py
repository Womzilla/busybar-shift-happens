"""Builds dist/<id>.tgz, ready to upload on the BUSY Bar web UI (Apps tab).

Usage:  python build.py              runs the tests, then builds with busy-cli
        python build.py --skip-tests  builds without running them

The package is built by busy-cli (the official tool, the same the Apps Catalog
uses): `npm install` once. busy-cli leaves the app folder in dist/<id>/ and
this script packs it (its own tar step fails on Windows with Git's tar).
Needs Node 20+.
"""
import glob
import json
import os
import shutil
import subprocess
import sys
import tarfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
APPMETA = os.path.join(HERE, "src", "appmeta")


def node_tool(name):
    """A Node command, also on Windows (npm, npx are .cmd files there)."""
    return shutil.which(name + ".cmd") or shutil.which(name)


def run_tests():
    """The package is only built if the tests pass (tests/*.test.js)."""
    node = shutil.which("node")
    if not node:
        sys.exit("Node not found: install Node 20+ (or python build.py --skip-tests)")
    files = sorted(glob.glob(os.path.join(HERE, "tests", "*.test.js")))
    result = subprocess.run([node, "--test"] + files, cwd=HERE, capture_output=True, text=True,
                            encoding="utf-8", errors="replace")
    summary = [l for l in result.stdout.splitlines() if l.startswith(("# tests", "# pass", "# fail"))]
    if result.returncode != 0:
        print(result.stdout[-4000:])
        print(result.stderr[-2000:])
        sys.exit("Tests failed: package NOT built (python build.py --skip-tests to force it)")
    print("Tests OK (" + ", ".join(l[2:] for l in summary) + ")")


def main():
    if "--skip-tests" not in sys.argv:
        run_tests()
    npx = node_tool("npx")
    if not npx or not os.path.isdir(os.path.join(HERE, "node_modules", "@busy-app", "cli")):
        sys.exit("busy-cli is not installed: run `npm install` once")
    with open(os.path.join(APPMETA, "manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)
    app_id = manifest["id"]

    built = subprocess.run([npx, "busy-cli", "build", "--emit", "dir"], cwd=HERE,
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
    app_dir = os.path.join(HERE, "dist", app_id)
    if built.returncode != 0 or not os.path.isfile(os.path.join(app_dir, "scripts", "main.js")):
        print(built.stdout[-3000:])
        print(built.stderr[-2000:])
        sys.exit("busy-cli build failed")

    out = os.path.join(HERE, "dist", app_id + ".tgz")
    with tarfile.open(out, "w:gz", format=tarfile.USTAR_FORMAT) as tar:
        for root, _, names in os.walk(app_dir):
            for name in sorted(names):
                full = os.path.join(root, name)
                info = tar.gettarinfo(full, arcname=os.path.relpath(full, os.path.join(HERE, "dist")).replace(os.sep, "/"))
                info.mtime = int(time.time())
                info.mode = 0o644
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                with open(full, "rb") as fh:
                    tar.addfile(info, fh)
    print(f"OK -> {out}  (v{manifest['version']}, built with busy-cli)")


if __name__ == "__main__":
    main()
