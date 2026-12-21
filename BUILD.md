# D Plugin 1.0.0

SelectRoute/ contains the unkeyed extension. SelectRoute-Portable/ is the Windows Portable variant (1.0.0) with its original extension key. Copy the two original Windows executables from 1.6.0 Portable into SelectRoute-Portable/engine. Rebuild the additional 1.7 host with Go 1.27.5.

    GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags "-s -w -X main.itemID=nfobdlmgipabklijkgafggfcjlkpaffg" -o SelectRoute-Portable/engine/SelectRouteHost17.exe ./src/host
    (cd SelectRoute-Portable && sha256sum --check SHA256SUMS.txt)

Run go test -v ./src/host for the loopback SOCKS5 + HTTPS tests. Run node test-clock.cjs and CHROMIUM=/path/to/chromium python test-ui.py from this directory. The Playwright suite uses a temporary test profile with mocked Chrome, network and bridge responses. No live subscription is required. The optional ping measures the second HTTPS HEAD response over one verified TLS connection. No direct TCP comparison is used. To avoid competing with an active session the host only starts temporary per-node cores while disconnected.



Only ZIP the contents of SelectRoute/, with manifest.json at root. This is the complete code sent to the store. No key, native executable, remote code or installer belongs in that ZIP. The Windows companion is independent. The former development ID appears in Linux lab tests only. Never assume it is the public ID.

## Windows companion

Place xray.exe from the separate 26.11.9 Windows x64 package inside engine/ next to LICENSE. Compare hashes against THIRD-PARTY.txt. Use Go 1.27.5 or compatible. Run build.cmd with the 32-character item ID as its only argument after uploading a draft. The command builds both binaries with the same main.itemID. Run without arguments for a generic installer that refuses to install until store-id.txt (UTF-8, only the ID) is provided beside the installer. Remove.cmd runs Setup.exe /uninstall. The bridge registers one Chrome native host under HKCU and does not install any Chrome extension.

Linux cross-build (from repository root, no Xray download performed by build):

    export GOOS=windows GOARCH=amd64 CGO_ENABLED=0
    go build -buildvcs=false -trimpath -ldflags "-s -w -X main.itemID=$STORE_ID" -o engine/SelectRouteHost.exe ./src/host
    go build -buildvcs=false -trimpath -ldflags "-s -w -H windowsgui -X main.itemID=$STORE_ID" -o Setup.exe .
    unset GOOS GOARCH CGO_ENABLED

The public item ID must be the same in the dashboard and the installed host manifest. The installed bridge checks the caller against the single allowed origin and verifies its own executable path. The Windows installer embeds Xray and the local helper, not the browser add-on. Do not mix builds. Developer-mode testing: use the store public key in a temporary development copy only, for that test profile only. Keep the final submitted ZIP unchanged.

## Tests

Node 22+, OpenSSL and jsdom 26.1.0:

    npm install --no-save jsdom@26.1.0
    node test-clock.cjs
    node test-picker.cjs
    node test-import.cjs
    node test-subscription.cjs
    node test-routing.cjs
    node test-privacy.cjs
    node test-controls.cjs

The UI test mocks Chrome APIs, network, storage and native messaging. The subscription test uses real local TLS with a Node HTTPS transport and synthetic data.

On Linux with Python 3, OpenSSL, Go, curl, Playwright and a matching Chrome Headless Shell, extract xray from Xray-linux-64.zip v26.11.9 into lab/ and chmod +x lab/xray. Expected Linux archive SHA256 b651f7e1d9966ee2c1b1ee1bf8b52c72771824d3065dce96bbc8bcc19ed95f82.

    go build -buildvcs=false -o lab/host ./src/host
    go build -buildvcs=false -o lab/server src/lab.go
    python3 test-engine.py lab/host
    python3 test-matrix.py lab
    python3 test-formats.py lab
    python3 test-proxy-loopback.py lab
    python3 test-ws-loopback.py lab 0
    python3 test-ws-loopback.py lab 1
    python3 test-vless-loopback.py lab 0
    python3 test-vless-loopback.py lab 1
    python3 test-tunnel.py lab
    python3 test-shell.py lab /absolute/path/to/chrome-headless-shell

The native Linux lab uses a synthetic loopback server and a test-only origin. test-shell.py reuses test-tunnel.py and supplies the actual generated PAC to Headless Shell, using mapped test names. This is not a Windows or installed-extension test. Real Windows installation, production servers, WebRTC and DNS leaks are not covered.

## Onyx Ice Blue
Local assets are in SelectRoute/ice.js, ice.css and fjord.webp in each variant. The worker stores a start timestamp in encrypted local configuration, clears it on disconnect and resets it after a successful restore. The UI displays the elapsed wall time and uses the existing manual HTTPS test for response time. No periodic network probes are added.

Run node test-clock.cjs for the simulated lifecycle test. Run test-ui.py with CHROMIUM set as above for the popup HTML and settings with mocked browser APIs, motion checks and 320 px layout checks. The simulated connection values are not network measurements.
