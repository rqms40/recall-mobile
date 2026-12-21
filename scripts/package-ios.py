"""Transfer only encrypted files between runners and to the offline recipient."""

import base64
import hashlib
import os
import stat
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

OPENSSL = (
    "/opt/homebrew/opt/openssl@3/bin/openssl" if sys.platform == "darwin" else "openssl"
)


def cms(temp, operation, source, output, variable):
    key = temp / "recipient"
    key.write_bytes(base64.b64decode(os.environ.pop(variable), validate=True))
    options = (
        [
            "-encrypt",
            "-outform",
            "DER",
            "-aes-256-gcm",
            "-recip",
            str(key),
            "-keyopt",
            "rsa_padding_mode:oaep",
            "-keyopt",
            "rsa_oaep_md:sha256",
        ]
        if operation == "encrypt"
        else ["-decrypt", "-inform", "DER", "-inkey", str(key)]
    )
    intermediate = temp / "result"
    subprocess.run(
        [OPENSSL, "cms", "-binary", "-in", source, "-out", intermediate, *options],
        capture_output=True,
        check=True,
    )
    if output.exists():
        raise SystemExit("Refusing to overwrite an existing package")
    intermediate.rename(output)


def pack(archive, dest):
    # No build directory, user settings, logs or signing material in the handoff.
    with zipfile.ZipFile(dest, "x", zipfile.ZIP_DEFLATED, compresslevel=3) as out:
        for file in sorted(archive.rglob("*")):
            relative = file.relative_to(archive)
            if relative.parts[0] not in {
                "Products",
                "Info.plist",
                "SwiftSupport",
                "dSYMs",
            }:
                continue
            if file.is_symlink():
                raise SystemExit("Unexpected link in Xcode archive")
            if file.is_file():
                out.write(file, relative)


def unpack(source, archive):
    archive.mkdir()
    with zipfile.ZipFile(source) as contents:
        if sum(item.file_size for item in contents.infolist()) > 4 * 1024**3:
            raise SystemExit("Archive exceeds the expected size")
        for item in contents.infolist():
            path = Path(item.filename)
            mode = item.external_attr >> 16
            if (
                path.is_absolute()
                or ".." in path.parts
                or not stat.S_ISREG(mode)
                or path.parts[0]
                not in {"Products", "Info.plist", "SwiftSupport", "dSYMs"}
            ):
                raise SystemExit("Unexpected archive entry")
            file = archive / path
            if file.exists():
                raise SystemExit("Ambiguous archive entry")
            contents.extract(item, archive)
            file.chmod(0o755 if mode & 0o111 else 0o644)


def package(mode):
    os.umask(0o077)
    root = Path(os.environ["RUNNER_TEMP"])
    archive = root / "Recall.xcarchive"
    with tempfile.TemporaryDirectory(dir=root) as directory:
        temp = Path(directory)
        if mode == "pack":
            pack(archive, temp / "archive.zip")
            cms(
                temp,
                "encrypt",
                temp / "archive.zip",
                root / "archive.cms",
                "ARCHIVE_CERT",
            )
        elif mode == "unpack":
            cms(
                temp,
                "decrypt",
                root / "handoff/archive.cms",
                temp / "archive.zip",
                "ARCHIVE_KEY",
            )
            unpack(temp / "archive.zip", archive)
        elif mode == "seal":
            (ipa,) = (root / "distribution").glob("*.ipa")
            cms(temp, "encrypt", ipa, root / "Recall.ipa.cms", "IPA_CERT")
            print("Signed IPA SHA-256", hashlib.sha256(ipa.read_bytes()).hexdigest())
        else:
            raise SystemExit("Expected pack, unpack or seal")


if __name__ == "__main__":
    package(sys.argv[1])
