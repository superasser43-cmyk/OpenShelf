#!/usr/bin/env python3
"""Checks for the built APK: signature, manifest, dex, page.

    ANDROID_SDK_ROOT=/path/to/sdk python3 tests/check.py
"""
import hashlib
import os
import subprocess
import sys
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
APK = REPO / "Packages" / "OpenShelf-Android-1.1.4.apk"
SDK = Path(os.environ.get("ANDROID_SDK_ROOT", "/workspace/sdk"))
BT = SDK / "build-tools" / "34.0.0"
PAGE_SHA256 = "71f6716a644be6cbfb75f32c4c30068c05883af882507d1a470233c55b526c2d"


def run(*args):
    return subprocess.run([str(a) for a in args], capture_output=True, text=True)


def main():
    assert APK.exists(), f"missing {APK}"
    raw = APK.read_bytes()

    verify = run(BT / "apksigner", "verify", "--verbose", APK)
    assert verify.returncode == 0, verify.stderr
    assert "Verifies" in verify.stdout, verify.stdout
    print("signature: verifies")
    print(" ", [l.strip() for l in verify.stdout.splitlines() if "scheme" in l and "true" in l])

    badging = run(BT / "aapt2", "dump", "badging", APK)
    assert badging.returncode == 0, badging.stderr
    badging = badging.stdout
    for expected in [
        "package: name='app.openshelf' versionCode='6' versionName='1.1.4'",
        "sdkVersion:'30'",
        "targetSdkVersion:'34'",
        "uses-permission: name='android.permission.INTERNET'",
        "launchable-activity: name='app.openshelf.MainActivity'",
        "application-icon-160:'res/drawable/logo.png'",
    ]:
        assert expected in badging, expected
    print("manifest: package, sdk, permission, launcher and icon OK")

    with zipfile.ZipFile(APK) as z:
        assert z.testzip() is None
        page = z.read("assets/index.html")
        dex = z.read("classes.dex")
    assert hashlib.sha256(page).hexdigest() == PAGE_SHA256, "page changed"
    print("page: matches the built asset", len(page), "bytes")

    tmp = Path(__file__).resolve().parents[1] / "build" / "check.dex"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    tmp.write_bytes(dex)
    dump = run(BT / "dexdump", tmp)
    assert dump.returncode == 0, dump.stderr
    assert "Failure to verify" not in dump.stderr, dump.stderr
    assert "Failure to verify" not in dump.stdout, dump.stdout
    print("dex: accepted by ART's dex verifier")

    print("APK OK", APK.stat().st_size, "bytes", hashlib.sha256(raw).hexdigest())


if __name__ == "__main__":
    main()
