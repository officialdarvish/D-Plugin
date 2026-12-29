"""Build optional independent Windows clients with corresponding source."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "extension/manifest.json").read_text(encoding="utf-8"))["version"]
PINS = {
    "dnstt": "fcb87c37a1b36ef7cde08918deafd13fd5ebe6ff",
    "noizdns": "f76c585093c7c31e9be6c10a1b425be033eb4938",
}
ENV = dict(os.environ, GOOS="windows", GOARCH="amd64", CGO_ENABLED="0", GOWORK="off")


def run(directory, *args):
    subprocess.run(args, cwd=directory, env=ENV, check=True)


def checkout(src, name, rev):
    project = src / name
    project.mkdir()
    run(project, "git", "init", "-q")
    run(project, "git", "fetch", "-q", "--depth=1", f"https://github.com/anonvector/{name}.git", rev)
    run(project, "git", "checkout", "-q", "--detach", "FETCH_HEAD")
    if subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=project).decode().strip() != rev:
        raise ValueError(f"{name} source did not match the pinned commit")
    shutil.rmtree(project / ".git")


def build(src, name, output, main):
    folder = src / name
    run(folder, "go", "mod", "vendor")
    run(folder, "go", "build", "-mod=vendor", "-trimpath", "-buildvcs=false", "-ldflags=-s -w",
        "-o", str(src.parent / "engine" / output), main)


def main():
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        src = root / "sources"
        src.mkdir()
        (root / "engine").mkdir()
        for name in ("brook", "minivpn"):
            folder = src / name
            folder.mkdir()
            for filename in ("go.mod", "go.sum", "main.go"):
                shutil.copyfile(ROOT / "adapters" / name / filename, folder / filename)
            build(src, name, f"dplugin-{name}.exe", ".")
        shutil.copyfile(src / "brook/vendor/github.com/txthinking/brook/LICENSE", src / "brook/COPYING")
        shutil.copyfile(src / "minivpn/vendor/github.com/ooni/minivpn/LICENSE", src / "minivpn/COPYING")
        for name, rev in PINS.items():
            checkout(src, name, rev)
        build(src, "noizdns", "noizdns-client.exe", "./cmd/noizdns-client")
        # Use the standalone upstream client for DNSTT, not the mobile dependency.
        module = "www.bamsoftware.com/git/dnstt.git"
        pin = ROOT / "packaging/dnstt"
        info = json.loads(subprocess.check_output(["go", "mod", "download", "-json", module], cwd=pin))
        shutil.copytree(info["Dir"], src / "dnstt-client")
        (src / "dnstt-client").chmod(0o755)
        build(src, "dnstt-client", "dnstt-client.exe", "./dnstt-client")
        shutil.copyfile(ROOT / "licenses/Go-BSD-3-Clause.txt", root / "GO-LICENSE.txt")
        shutil.copyfile(ROOT / "adapters/README.md", root / "README.md")
        shutil.copyfile(ROOT / "docs/CORES.md", root / "CORES.md")
        with ZipFile(dist / f"D-Plugin-{VERSION}-Optional-Clients-Windows-x64.zip", "w", ZIP_DEFLATED) as z:
            for path in sorted(root.rglob("*")):
                if path.is_symlink():
                    raise ValueError("Unexpected symlink in source tree")
                if path.is_file():
                    z.write(path, path.relative_to(root))


if __name__ == "__main__":
    main()
