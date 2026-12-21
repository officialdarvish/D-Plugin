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

The generated `dist/D-Plugin-1.0.0-Store.zip` contains `manifest.json` at its root. It has no Chrome key, executable or installer. A Chrome Web Store submission is separate from building this ZIP.

## Windows x64 Portable archive

For `v1.0.0`, use the existing, verified Xray and two bridge binaries. Supply the directory containing `xray.exe`, `SelectRouteHost17.exe` and the optional-for-rollback legacy binary `SelectRouteHost.exe` (required by the packaging command so the stock archive always includes rollback). This command verifies all three hashes before creating a ZIP. It does not download or run the binaries.

```sh
python3 packaging/build.py portable --engine-dir /path/to/verified/engine
```

Requires Python 3 and Git. Output is written to `dist/`. The binary checksums are listed in `packaging/portable/engine-sha256.json`. [Third-party material](../licenses/THIRD-PARTY.txt) includes the pinned Xray release and its source.

To rebuild the current Portable bridge separately, use Go 1.27.5:

```sh
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -buildvcs=false \
  -ldflags '-s -w -X main.itemID=nfobdlmgipabklijkgafggfcjlkpaffg' \
  -o /path/to/verified/engine/SelectRouteHost17.exe ./bridge
```

The Portable archive checks against the already verified release binaries, not an arbitrary rebuild. The current source does not build the historical rollback binary; keep the validated file from the earlier Portable package.

## Standalone Windows companion

Create `packaging/companion/engine/` and put the verified Xray Windows x64 binary there. With Go on PATH, run `packaging\companion\build.cmd <STORE_ID>` on Windows. The script produces the standalone setup and removal files in `dist/companion/`. Without an ID argument, the executable requires a publisher-provided `store-id.txt` next to it. This installer does not install an extension.
