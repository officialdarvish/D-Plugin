# Build D Plugin

- `extension/`: shared, unkeyed Manifest V3 extension.
- `bridge/`: Go native host. The released Portable package keeps the original extension ID and its existing native-host name.
- `packaging/portable/`: the Windows setup scripts and a small source patch for the Portable variant. The patch changes only variant-specific setup text, native host selection and the public Chrome key.
- `packaging/companion/`: standalone Windows installer source for the unkeyed/Chrome Web Store build.
- The official repository contains source, not generated ZIPs, executables or test reports. The binary packages are shipped separately.

## Chrome Web Store source archive

From the repository root, with Python 3:

```sh
python3 packaging/build.py store
```

The generated `dist/D-Plugin-1.2.0-Store.zip` contains `manifest.json` at its root. It has no Chrome key, executable or installer. A Chrome Web Store submission is separate from building this ZIP.

## Windows x64 Portable archive

Use Go 1.25.5 on Linux amd64. Create a clean engine directory outside the repository. Copy only `xray.exe` and the optional-for-rollback legacy `SelectRouteHost.exe` from the official v1.1.0 Portable archive into it. The stock package requires both. Build the new bridge and installer before running the packager.

```sh
export GOOS=windows GOARCH=amd64 CGO_ENABLED=0
go build -trimpath -buildvcs=false -ldflags '-s -w -X main.itemID=nfobdlmgipabklijkgafggfcjlkpaffg' -o "$ENGINE_DIR/SelectRouteHost18.exe" ./bridge
go build -trimpath -buildvcs=false -ldflags '-s -w' -o "$ENGINE_DIR/DPluginCores.exe" ./packaging/cores
python3 packaging/build.py portable --engine-dir "$ENGINE_DIR"
```

Set `ENGINE_DIR` to that directory. The packager verifies all four hashes in `packaging/portable/engine-sha256.json`, applies the Portable patch in a temporary directory, verifies the Chrome ID and writes the archive under `dist/`. The standalone installer DPluginCores.exe retrieves only the selected SHA-256-pinned upstream releases from GitHub.

## Optional clients, Android and tests

Use `python3 packaging/extras.py` from the repository root with Git and Go on PATH for the separate optional package. This requires network access to the pinned upstream repositories and Go modules. It includes the corresponding sources and vendored dependencies. See [the adapter notes](../adapters/README.md).

Build Android 11+ using `gradle -p android :ikev2:assembleRelease` with Gradle 8.9, JDK 17 and Android SDK 35. This validates an unsigned build. No signing material is stored here.

Run `go test ./...` at the root and in each adapter module, plus `node --test tests/*.test.cjs`. Set `DPLUGIN_TEST_ENGINE_DIR` to the absolute path of a directory containing sing-box for additional tests. For local Linux smoke checks build the host as `bridge` beside Xray and any optional test clients, then run `python3 tests/smoke.py /path/to/engine`. These checks use synthetic loopback endpoints.

## Standalone Windows companion

Create `packaging/companion/engine/` and put the verified Xray Windows x64 binary there. With Go on PATH, run `packaging\companion\build.cmd <STORE_ID>` on Windows. The script produces the standalone setup and removal files in `dist/companion/`. Without an ID argument, the executable requires a publisher-provided `store-id.txt` next to it. This installer does not install an extension.
