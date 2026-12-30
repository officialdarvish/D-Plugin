"""Package the D Plugin Chrome extension without executing or fetching binaries."""

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
PORTABLE = ROOT / "packaging" / "portable"
EXTENSION_ID = "nfobdlmgipabklijkgafggfcjlkpaffg"
TAG_ROOT = "https://github.com/officialdarvish/D-Plugin"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def regular_files(root):
    return sorted(path for path in root.rglob("*") if path.is_file())


def zip_folder(directory, destination, prefix=""):
    with ZipFile(destination, "w", compression=ZIP_DEFLATED) as archive:
        for path in regular_files(directory):
            entry = ZipInfo(prefix + path.relative_to(directory).as_posix(), (2026, 12, 21, 0, 0, 0))
            entry.compress_type = ZIP_DEFLATED
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, path.read_bytes(), compresslevel=6)
    with ZipFile(destination) as archive:
        bad_file = archive.testzip()
        if bad_file:
            raise ValueError(f"ZIP validation failed for {bad_file}")


def copy_docs(target, version):
    ref = f"v{version}"
    source_links = {
        "(docs/install/portable-fa.txt)": "(README-FA.txt)",
        "(LICENSE)": "(docs/LICENSE)",
        "(LICENSE.fa.md)": "(docs/LICENSE.fa.md)",
        "(licenses/THIRD-PARTY.txt)": "(THIRD-PARTY.txt)",
        "(docs/BUILD.md)": f"({TAG_ROOT}/blob/{ref}/docs/BUILD.md)",
        "(extension/)": f"({TAG_ROOT}/tree/{ref}/extension)",
        "(bridge/)": f"({TAG_ROOT}/tree/{ref}/bridge)",
        "(packaging/)": f"({TAG_ROOT}/tree/{ref}/packaging)",
        "(docs/)": f"({TAG_ROOT}/tree/{ref}/docs)",
        "(licenses/)": f"({TAG_ROOT}/tree/{ref}/licenses)",
    }
    for name in ("README.md", "README_FA.md", "NOTICE.md"):
        contents = (ROOT / name).read_text(encoding="utf-8")
        for old, new in source_links.items():
            contents = contents.replace(old, new)
        (target / name).write_text(contents, encoding="utf-8")
    (target / "docs" / "images").mkdir(parents=True)
    for name in ("LICENSE", "LICENSE.fa.md"):
        shutil.copyfile(ROOT / name, target / "docs" / name)
    shutil.copyfile(ROOT / "docs/CORES.md", target / "docs/CORES.md")
    shutil.copyfile(ROOT / "docs/images/d-plugin-onyx.webp", target / "docs/images/d-plugin-onyx.webp")
    shutil.copyfile(ROOT / "docs/install/portable-fa.txt", target / "README-FA.txt")
    shutil.copyfile(ROOT / "licenses/THIRD-PARTY.txt", target / "THIRD-PARTY.txt")
    shutil.copyfile(ROOT / "licenses/Go-BSD-3-Clause.txt", target / "GO-LICENSE.txt")


def build_portable(stage, engine_dir, version):
    import base64

    shutil.copytree(EXTENSION, stage / "SelectRoute")
    patch = PORTABLE / "extension.patch"
    for options in (["--check"], []):
        subprocess.run(["git", "apply", "--no-index", *options, str(patch)], cwd=stage, check=True)
    manifest = json.loads((stage / "SelectRoute/manifest.json").read_text(encoding="utf-8"))
    digest = hashlib.sha256(base64.b64decode(manifest["key"], validate=True)).hexdigest()[:32]
    actual_id = digest.translate(str.maketrans("0123456789abcdef", "abcdefghijklmnop"))
    if actual_id != EXTENSION_ID or manifest["version"] != version:
        raise ValueError("Portable extension ID or version changed")
    # Updater code and permissions are only packaged for the unpacked edition.
    extension = stage / "SelectRoute"
    manifest["permissions"].append("storage")
    manifest["optional_permissions"] = ["notifications"]
    (extension / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for name in ("update-panel.js", "updates.css", "updates.js"):
        shutil.copyfile(PORTABLE / "ui" / name, extension / name)
    with (extension / "subscriptions.js").open("a", encoding="utf-8") as script:
        script.write("\nimportScripts('updates.js')\n")
    index = extension / "index.html"
    html = index.read_text(encoding="utf-8")
    html = html.replace("</head>", '<link rel="stylesheet" href="updates.css"></head>')
    html = html.replace("</body>", '<script src="update-panel.js"></script></body>')
    index.write_text(html, encoding="utf-8")
    privacy = extension / "privacy.html"
    html = privacy.read_text(encoding="utf-8")
    for lang in ("fa", "en"):
        start = html.index(f'<article lang="{lang}">')
        pos = html.index("</h1>", start) + len("</h1>")
        text = (PORTABLE / f"privacy-{lang}.txt").read_text(encoding="utf-8").strip()
        html = html[:pos] + "<p>" + text + "</p>" + html[pos:]
    privacy.write_text(html, encoding="utf-8")
    for name in ("Setup-Portable.cmd", "Remove-Portable.cmd", "Restore-Bridge-1.6.cmd"):
        shutil.copyfile(PORTABLE / name, stage / name)
    copy_docs(stage, version)
    from notices import collect
    collect(stage / "docs" / "UPDATER-LICENSES.txt")
    (stage / "engine").mkdir()
    shutil.copyfile(ROOT / "licenses/Xray-MPL-2.0.txt", stage / "engine/LICENSE")
    binary_hashes = json.loads((PORTABLE / "engine-sha256.json").read_text(encoding="utf-8"))
    if set(binary_hashes) != {"xray.exe", "SelectRouteHost.exe", "SelectRouteHost18.exe", "DPluginCores.exe", "DPluginUpdater.exe", "DPluginUpdateWorker.exe"}:
        raise ValueError("Portable binary inventory is incomplete")
    for name, expected in binary_hashes.items():
        src = engine_dir / name
        if not src.is_file() or sha256(src) != expected:
            raise ValueError(f"Missing file or checksum mismatch: {name}")
        target = stage / name if name in ("DPluginCores.exe", "DPluginUpdater.exe") else stage / "engine" / name
        shutil.copyfile(src, target)
        if sha256(target) != expected:
            raise ValueError(f"Checksum changed during packaging: {name}")
    checksums = [f"{sha256(path)}  {path.relative_to(stage).as_posix()}\n" for path in regular_files(stage)]
    (stage / "SHA256SUMS.txt").write_text("".join(checksums), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("variant", choices=("store", "portable"))
    parser.add_argument("--engine-dir", type=Path, help="directory with the six verified Portable executables")
    parser.add_argument("--output", type=Path, default=ROOT / "dist", help="destination directory for the ZIP")
    args = parser.parse_args()
    if args.variant == "portable" and args.engine_dir is None:
        parser.error("--engine-dir is required for portable")
    manifest = json.loads((EXTENSION / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    if "key" in manifest:
        raise ValueError("The shared extension source must not contain a Chrome key")
    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        stage = Path(work)
        if args.variant == "store":
            if any(path.suffix.lower() in {".exe", ".cmd", ".zip", ".pem"} for path in regular_files(EXTENSION)):
                raise ValueError("Unexpected binary, key or installer in the extension source")
            name = f"D-Plugin-{version}-Store.zip"
            zip_folder(EXTENSION, stage / name)
        else:
            portable = stage / "SelectRoute-Portable"
            portable.mkdir()
            build_portable(portable, args.engine_dir.resolve(), version)
            name = f"D-Plugin-{version}-Portable-Windows-x64.zip"
            zip_folder(portable, stage / name, "SelectRoute-Portable/")
        output = args.output / name
        shutil.move(stage / name, output)
    print(f"{sha256(output)}  {output.name}")


if __name__ == "__main__":
    main()
