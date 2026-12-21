"""Export an already checked iPhone archive on a fresh hosted signing runner."""

import base64
import datetime
import hashlib
import os
import plistlib
import re
import secrets
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path

APP = "com.rqms40.recall"


def run(step, *args):
    # Commands can include temporary passwords and Apple identity information.
    # Never print argv, a command exception, or raw Xcode and Keychain logs.
    result = subprocess.run(args, capture_output=True, check=False)
    if result.returncode:
        diagnostic = (result.stdout + result.stderr).lower()
        for issue in (
            "no team found",
            "requires a provisioning profile",
            "no profiles for",
            "requires a signing certificate",
            "no signing certificate",
            "no applicable devices",
            "not a valid archive",
            "doesn't support",
            "missing entitlement",
            "doesn't include",
            "no accounts",
            "keychain cannot be found",
            "user interaction is not allowed",
            "mac verification failed",
            "errsecinternalcomponent",
            "not signed",
        ):
            if issue.encode() in diagnostic:
                raise SystemExit(step + " failed (" + issue + ")")
        raise SystemExit(step + " failed (status " + str(result.returncode) + ")")
    return result.stdout


def validate_profile(profile):
    identifier = profile["UUID"]
    (team,) = profile["TeamIdentifier"]
    (cert,) = profile["DeveloperCertificates"]
    rights = profile["Entitlements"]
    if not (
        re.fullmatch(r"[0-9a-fA-F-]{36}", identifier)
        and re.fullmatch(r"[A-Z0-9]{10}", team)
        and profile["ExpirationDate"]
        > datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
        and "ProvisionedDevices" not in profile
        and not profile.get("ProvisionsAllDevices")
        and not rights.get("get-task-allow")
        and rights["application-identifier"] == team + "." + APP
    ):
        raise SystemExit("Not a valid Recall App Store profile")
    # security find-identity and Xcode identify a signing certificate by SHA-1.
    return identifier, team, hashlib.sha1(cert).hexdigest().upper()


def options(profile_id, team, identity, distribution="internal"):
    if distribution not in ("internal", "app-store"):
        raise SystemExit("Unknown distribution scope")
    return {
        "method": "app-store-connect",
        "destination": "export",
        "testFlightInternalTestingOnly": distribution == "internal",
        "manageAppVersionAndBuildNumber": False,
        "signingStyle": "manual",
        "teamID": team,
        "signingCertificate": identity,
        "provisioningProfiles": {APP: profile_id},
        "uploadSymbols": False,
    }


def export(temp):
    p12 = temp / "distribution.p12"
    p12.write_bytes(
        base64.b64decode(os.environ.pop("IOS_CERTIFICATE_P12"), validate=True)
    )
    password = os.environ.pop("IOS_CERTIFICATE_PASSWORD")
    source = temp / "distribution.mobileprovision"
    source.write_bytes(base64.b64decode(os.environ.pop("IOS_PROFILE"), validate=True))
    profile = plistlib.loads(
        run("Decode profile", "security", "cms", "-D", "-i", source)
    )
    profile_id, team, identity = validate_profile(profile)
    root = Path(os.environ["RUNNER_TEMP"])
    archive = root / "Recall.xcarchive"
    destination = root / "distribution"
    if destination.exists():
        raise SystemExit("Refusing to overwrite an export")
    settings = temp / "ExportOptions.plist"
    scope = os.environ.get("DISTRIBUTION", "internal")
    settings.write_bytes(plistlib.dumps(options(profile_id, team, identity, scope)))
    installed = (
        Path.home()
        / "Library/Developer/Xcode/UserData/Provisioning Profiles"
        / (profile_id + ".mobileprovision")
    )
    installed.parent.mkdir(parents=True, exist_ok=True)
    if installed.exists() or installed.is_symlink():
        raise SystemExit("Refusing to replace an installed profile")
    previous = shlex.split(
        run("Read keychain list", "security", "list-keychains", "-d", "user").decode()
    )
    keychain = temp / "release.keychain-db"
    key = secrets.token_urlsafe(30)
    run("Create keychain", "security", "create-keychain", "-p", key, keychain)
    try:
        run("Unlock keychain", "security", "unlock-keychain", "-p", key, keychain)
        run(
            "Configure keychain",
            "security",
            "set-keychain-settings",
            "-lut",
            "1200",
            keychain,
        )
        run(
            "Import identity",
            "security",
            "import",
            p12,
            "-P",
            password,
            "-k",
            keychain,
            "-t",
            "cert",
            "-f",
            "pkcs12",
            "-T",
            "/usr/bin/codesign",
        )
        p12.unlink()
        run(
            "Authorize codesign",
            "security",
            "set-key-partition-list",
            "-S",
            "apple-tool:,apple:,codesign:",
            "-s",
            "-k",
            key,
            keychain,
        )
        run(
            "Activate keychain",
            "security",
            "list-keychains",
            "-d",
            "user",
            "-s",
            keychain,
            *previous,
        )
        identities = run(
            "Check identity",
            "security",
            "find-identity",
            "-v",
            "-p",
            "codesigning",
            keychain,
        )
        if identity.encode() not in identities:
            raise SystemExit("Distribution identity does not match the profile")
        with installed.open("xb") as output:
            output.write(source.read_bytes())
        run(
            "Xcode export",
            "xcodebuild",
            "-exportArchive",
            "-archivePath",
            archive,
            "-exportPath",
            destination,
            "-exportOptionsPlist",
            settings,
        )
        if len(list(destination.glob("*.ipa"))) != 1:
            raise SystemExit("Expected a single IPA")
        print(f"Exported one {scope} IPA locally")
    finally:
        installed.unlink(missing_ok=True)
        try:
            run(
                "Restore keychains",
                "security",
                "list-keychains",
                "-d",
                "user",
                "-s",
                *previous,
            )
        finally:
            run("Remove temporary keychain", "security", "delete-keychain", keychain)


if __name__ == "__main__":
    if sys.platform != "darwin" or os.environ.get("GITHUB_REF") != "refs/heads/main":
        raise SystemExit("Use the protected main branch signing job")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as directory:
        export(Path(directory))
