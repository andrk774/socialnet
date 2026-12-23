"""Install SocialNet's optional EN→RU pack without executing third-party code."""

import argparse
import base64
import hashlib
import shutil
import subprocess
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIB = "https://registry.npmjs.org/@xenova/transformers/-/transformers-2.17.2.tgz"
INTEGRITY = "lZmHqzrVIkSvZdKZEx7IYY51TK0WDrC8eR0c5IMnBsO8di8are1zzw8BlLhyO2TklZKLN5UffNGs1IJwT6oOqQ=="
MODEL = "https://huggingface.co/Xenova/opus-mt-en-ru/resolve/"
REV = "e050376e960175e8ddc5cff85025dc8436cddd68"
FILES = {}
for row in (ROOT / "internal/httpapi/translation.sha256").read_text().splitlines():
    digest, name = row.split("  ")
    if Path(name).is_absolute() or ".." in Path(name).parts or name in FILES:
        raise ValueError("Invalid manifest")
    FILES[name] = digest


def download(url, path):
    subprocess.run(["curl", "--proto", "=https", "--proto-redir", "=https",
                    "--fail", "--silent", "--show-error", "--location", "--retry", "2",
                    "--max-time", "180", "--max-filesize", "90000000",
                    "-o", str(path), url], check=True)


def verify(folder):
    if len(FILES) != 9:
        raise ValueError("Incomplete manifest")
    for name, digest in FILES.items():
        f = folder / name
        if not f.resolve().is_relative_to(folder.resolve()) or not f.is_file():
            raise ValueError("Missing file " + name)
        with f.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError("Unexpected SHA256 for " + name)


def install(target):
    if target.exists() or target.is_symlink() or target.resolve().is_relative_to(ROOT / "web"):
        raise ValueError("Use a new directory outside the web root")
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        folder = Path(tmp) / "pack"
        (folder / "opus/onnx").mkdir(parents=True)
        archive = Path(tmp) / "lib.tgz"
        download(LIB, archive)
        with archive.open("rb") as f:
            if hashlib.file_digest(f, "sha512").digest() != base64.b64decode(INTEGRITY):
                raise ValueError("Unexpected Transformers.js package")
        with tarfile.open(archive, "r:gz") as t:
            for name in ["LICENSE", *(n for n in FILES if "/" not in n)]:
                member = t.getmember(("package/" if name == "LICENSE" else "package/dist/") + name)
                if not member.isfile():
                    raise ValueError("Unexpected archive member")
                with t.extractfile(member) as src, (folder / name).open("xb") as dst:
                    shutil.copyfileobj(src, dst)
        for name in FILES:
            if name.startswith("opus/"):
                download(MODEL + REV + "/" + name[5:], folder / name)
        verify(folder)
        if target.exists() or target.is_symlink():
            raise FileExistsError(target)
        folder.rename(target)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("directory", type=Path)
    args.add_argument("--check", action="store_true", help="verify existing pack offline")
    opt = args.parse_args()
    if opt.check:
        verify(opt.directory)
    else:
        install(opt.directory.absolute())
    print("Validated 9 translation resources")
