"""Check Portable registration and the actual Windows Native Messaging chain on CI."""
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import winreg
import zipfile


def script(folder, name):
    subprocess.run(["cmd.exe", "/d", "/c", name], cwd=folder, input=b"\r\n", timeout=45, check=True)


def exchange(exe, origin, request):
    data = json.dumps(request).encode()
    return subprocess.run([exe, origin], input=struct.pack("<I", len(data)) + data,
                          capture_output=True, timeout=30)


with tempfile.TemporaryDirectory() as work:
    folder = Path(work) / "Portable test" / "SelectRoute-Portable"
    with zipfile.ZipFile(sys.argv[1]) as archive:
        archive.extractall(folder.parent)
    manifest = json.loads((folder / "SelectRoute/manifest.json").read_text(encoding="utf-8"))
    script(folder, "Setup-Portable.cmd")
    try:
        for host in ("engine", "updater"):
            key = "Software\\Google\\Chrome\\NativeMessagingHosts\\com.selectroute." + host + ".portable"
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as handle:
                path = Path(winreg.QueryValue(handle, ""))
                config = json.loads(path.read_text(encoding="utf-8-sig"))
            # TEMP may use an 8.3 alias while PowerShell records the long path.
            expected = folder / f"com.selectroute.{host}.json"
            target = folder / ("engine/SelectRouteHost18.exe" if host == "engine" else "DPluginUpdater.exe")
            assert path.samefile(expected), (path, expected)
            assert Path(config["path"]).samefile(target), (config["path"], target)
            assert config["name"] == f"com.selectroute.{host}.portable"
            print(f"{host} registry and executable match {target.resolve()}")
            assert config["allowed_origins"] == ["chrome-extension://nfobdlmgipabklijkgafggfcjlkpaffg/"]
        exe = folder / "DPluginUpdater.exe"
        packet = dict(action="status", version=manifest["version"])
        assert exchange(exe, "chrome-extension://foreign/", packet).returncode != 0
        result = exchange(exe, config["allowed_origins"][0], packet)
        assert not result.returncode, result.stderr
        assert struct.unpack("<I", result.stdout[:4])[0] == len(result.stdout) - 4
        assert json.loads(result.stdout[4:])["ok"]
    finally:
        script(folder, "Remove-Portable.cmd")
    assert not (folder / "com.selectroute.updater.json").exists()
    assert not (folder / "com.selectroute.engine.json").exists()
