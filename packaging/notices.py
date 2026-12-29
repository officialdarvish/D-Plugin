"""Collect notices for verified Windows updater dependencies from the Go module cache."""
import os
from pathlib import Path
import subprocess


def collect(destination):
    directory = Path(__file__).resolve().parent / "updater"
    listing = subprocess.check_output(
        ["go", "list", "-mod=readonly", "-deps", "-f",
         "{{with .Module}}{{.Path}} {{.Version}} {{.Dir}}{{end}}", "."],
        env=dict(os.environ, GOOS="windows", GOARCH="amd64", CGO_ENABLED="0"),
        cwd=directory, text=True,
    )
    blocks = []
    for line in sorted(set(listing.splitlines())):
        if not line or line.startswith(("selectroute", "github.com/officialdarvish/D-Plugin ")):
            continue
        name, version, path = line.split(" ", 2)
        licenses = sorted(p for p in Path(path).iterdir()
                          if p.is_file() and p.name.upper().startswith(("LICENSE", "NOTICE", "COPYING")))
        if not licenses:
            raise ValueError(f"No license found for {name}")
        for license_file in licenses:
            blocks.append(f"{name} {version} · {license_file.name}\n" +
                          license_file.read_text(encoding="utf-8"))
    destination.write_text("\n\n".join(blocks), encoding="utf-8")
