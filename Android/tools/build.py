#!/usr/bin/env python3
"""Build the OpenShelf Android APK.

Replaces the hand-emitted DEX in tools/dex.py: the app is real Java source in
src/, compiled with javac, dexed with d8, packaged with aapt2 and signed with
apksigner.  Requires a JDK 17 and Android SDK build-tools + platform 34:

    ANDROID_SDK_ROOT=/path/to/sdk JAVA_HOME=/path/to/jdk17 python3 tools/build.py

The page in assets/index.html is shipped byte-for-byte; pass --regenerate-page
to rebuild it from shell.html + icons.js + theme.css + sound.js + updater.js + store.js +
../explore-index.json (the old behaviour).
"""
import base64
import hashlib
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]          # Android/
REPO = ROOT.parent                                  # repository root
BUILD = ROOT / "build"
OUT = REPO / "Packages"
VERSION = "1.1.4"

SDK = Path(os.environ.get("ANDROID_SDK_ROOT", "/workspace/sdk"))
JAVA_HOME = Path(os.environ.get("JAVA_HOME", "/workspace/jdk-17.0.2"))
BUILD_TOOLS = SDK / "build-tools" / "34.0.0"
ANDROID_JAR = SDK / "platforms" / "android-34" / "android.jar"


def run(*args, **kw):
    print("+", " ".join(str(a) for a in args))
    subprocess.run([str(a) for a in args], check=True, **kw)


def env():
    e = dict(os.environ)
    e["JAVA_HOME"] = str(JAVA_HOME)
    e["PATH"] = f"{JAVA_HOME / 'bin'}{os.pathsep}{e.get('PATH', '')}"
    return e


def regenerate_page():
    assets = ROOT / "assets"
    logo = (assets / "logo.png").read_bytes()
    html = (assets / "shell.html").read_text().replace(
        "LOGO_DATA", base64.b64encode(logo).decode()
    )
    for name in ["icons.js", "theme.css", "sound.js", "updater.js", "store.js"]:
        html = html.replace("/*" + name.split(".")[0].upper() + "*/", (assets / name).read_text())
    index = REPO / "explore-index.json"
    bundled = index.read_text().strip().replace("</", "<\\/") if index.exists() else "null"
    return html.replace("/*EXPLORE_INDEX*/null", bundled).encode()


def main():
    regen = "--regenerate-page" in sys.argv
    for path in (ANDROID_JAR, BUILD_TOOLS / "aapt2", BUILD_TOOLS / "d8", BUILD_TOOLS / "apksigner"):
        if not path.exists():
            sys.exit(f"missing {path}: set ANDROID_SDK_ROOT / JAVA_HOME")

    if BUILD.exists():
        shutil.rmtree(BUILD)
    (BUILD / "classes").mkdir(parents=True)
    (BUILD / "dex").mkdir(parents=True)
    (BUILD / "assets").mkdir(parents=True)

    page = regenerate_page() if regen else (ROOT / "assets" / "index.html").read_bytes()
    (BUILD / "assets" / "index.html").write_bytes(page)
    print("page bytes:", len(page), "sha256:", hashlib.sha256(page).hexdigest())

    e = env()
    aapt2 = BUILD_TOOLS / "aapt2"
    run(aapt2, "compile", "--dir", ROOT / "res", "-o", BUILD / "res.zip", env=e)
    run(
        aapt2, "link", "-o", BUILD / "base.apk",
        "-I", ANDROID_JAR,
        "--manifest", ROOT / "AndroidManifest.xml",
        "-A", BUILD / "assets",
        "--java", BUILD / "gen",
        BUILD / "res.zip", env=e,
    )

    sources = sorted(str(p) for p in (ROOT / "src").rglob("*.java"))
    run(
        JAVA_HOME / "bin" / "javac",
        "-source", "8", "-target", "8", "-nowarn",
        "-bootclasspath", ANDROID_JAR,
        "-encoding", "UTF-8",
        "-d", BUILD / "classes",
        *sources, env=e,
    )
    classes = sorted(str(p) for p in (BUILD / "classes").rglob("*.class"))
    run(
        BUILD_TOOLS / "d8", "--release", "--min-api", "30",
        "--lib", ANDROID_JAR,
        "--output", BUILD / "dex",
        *classes, env=e,
    )

    unsigned = BUILD / "unsigned.apk"
    shutil.copy(BUILD / "base.apk", unsigned)
    with zipfile.ZipFile(unsigned, "a") as z:
        z.write(BUILD / "dex" / "classes.dex", "classes.dex")

    aligned = BUILD / "aligned.apk"
    run(BUILD_TOOLS / "zipalign", "-f", "-p", "4", unsigned, aligned, env=e)

    keystore = Path(os.environ.get("OPENSHELF_KEYSTORE", Path.home() / "keys" / "openshelf.jks"))
    if not keystore.exists():
        keystore.parent.mkdir(parents=True, exist_ok=True)
        run(
            JAVA_HOME / "bin" / "keytool", "-genkeypair", "-v",
            "-keystore", keystore, "-storetype", "PKCS12",
            "-alias", "openshelf", "-keyalg", "RSA", "-keysize", "3072",
            "-validity", "10950",
            "-storepass", os.environ.get("OPENSHELF_STOREPASS", "openshelf-build"),
            "-keypass", os.environ.get("OPENSHELF_STOREPASS", "openshelf-build"),
            "-dname", "CN=OpenShelf, O=OpenShelf, C=EG",
            env=e,
        )

    OUT.mkdir(parents=True, exist_ok=True)
    apk = OUT / f"OpenShelf-Android-{VERSION}.apk"
    run(
        BUILD_TOOLS / "apksigner", "sign",
        "--ks", keystore,
        "--ks-pass", "pass:" + os.environ.get("OPENSHELF_STOREPASS", "openshelf-build"),
        "--key-pass", "pass:" + os.environ.get("OPENSHELF_STOREPASS", "openshelf-build"),
        "--v1-signing-enabled", "false",
        "--v2-signing-enabled", "true",
        "--v3-signing-enabled", "true",
        "--v4-signing-enabled", "false",
        "--out", apk, aligned, env=e,
    )
    run(BUILD_TOOLS / "apksigner", "verify", "--verbose", "--print-certs", apk, env=e)
    print("built", apk, apk.stat().st_size, "bytes")
    print("sha256", hashlib.sha256(apk.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
