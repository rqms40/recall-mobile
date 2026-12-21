"""Verify the native output before signing. The inputs are the local app bundle and build number."""

import hashlib
import json
import plistlib
import sys
from pathlib import Path


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def check(app, number):
    config = json.loads(Path("app.json").read_text())["expo"]
    ios = config["ios"]
    info = plistlib.loads((app / "Info.plist").read_bytes())
    require(info["CFBundleIdentifier"] == ios["bundleIdentifier"], "Unexpected app ID")
    require(info["CFBundleShortVersionString"] == config["version"], "Unexpected version")
    require(info["CFBundleVersion"] == number, "Unexpected build number")
    require("ITSAppUsesNonExemptEncryption" not in info, "Review export compliance")
    require("NSFaceIDUsageDescription" in info, "Missing Face ID purpose")
    require(not any("PhotoLibrary" in key for key in info), "Unexpected photo usage")
    for key, expected in ios["infoPlist"].items():
        require(info.get(key) == expected, "Usage description mismatch")
    manifest = plistlib.loads((app / "PrivacyInfo.xcprivacy").read_bytes())
    for key, expected in ios["privacyManifests"].items():
        require(manifest.get(key) == expected, "Inconsistent privacy manifest")
    native = []
    for file in app.rglob("*"):
        if not file.is_file():
            continue
        require(file.suffix not in {".gguf", ".db", ".sqlite", ".key", ".p12", ".p8", ".pem"}, "Unexpected file")
        with file.open("rb") as stream:
            if stream.read(4).hex() not in {
                "cffaedfe", "feedfacf", "cefaedfe", "feedface",
                "cafebabe", "bebafeca", "cafebabf", "bfbafeca",
            }:
                continue
            binary = stream.read()
        for indicator in (
            b"/Photos.framework/Photos", b"/AssetsLibrary.framework/AssetsLibrary",
            b"_OBJC_CLASS_$_PHAsset", b"_OBJC_CLASS_$_PHPhotoLibrary",
            b"_OBJC_CLASS_$_ALAssetsLibrary", b"EXFileSystemAssetLibraryHandler",
        ):
            require(indicator not in binary, "Unexpected Photos reference in " + file.name)
        native.append(file.name)
    main = (app / info["CFBundleExecutable"]).read_bytes()
    require(info["CFBundleExecutable"] in native, "Missing native application executable")
    for name in (
        b"RecallNative", b"RecallVoice", b"FoundationModels", b"AVSpeechSynthesizer",
        b"SFSpeechRecognizer", b"CCCryptorCreate", b"cipher_version", b"llama_",
        b"FileSystemLegacyModule", b"FileSystemModule", b"FileSystemBackgroundSessionHandler",
    ):
        require(name in main, "Missing component " + name.decode())
    js = (app / "main.jsbundle").read_bytes()
    require(b"com.rqms40.recall.qa" not in js and b"/api/report" in js, "Unexpected app bundle")
    print("Checked", len(native), "native binaries and app privacy settings")
    print("Hermes SHA-256", hashlib.sha256(js).hexdigest())


if __name__ == "__main__":
    check(Path(sys.argv[1]), sys.argv[2])
