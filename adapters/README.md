# Optional standalone clients · D Plugin 1.2.0

Extract this optional package separately. Copy only the clients you need from `engine` into Portable’s `engine` directory. Read CORES.md before using them. Files are unsigned. The adapters are independent processes. These licenses apply only to their respective components.

**Experimental** · Never use the minivpn research client with real traffic or credentials. The upstream implementation has known serious limitations. Prefer an established OpenVPN client and the Windows adapter option for actual use.

- `dplugin-brook.exe` uses [Brook](https://github.com/txthinking/brook). The standalone adapter in this directory is distributed under GPL-3.0-only.
- `dplugin-minivpn.exe` uses [minivpn](https://github.com/ooni/minivpn) and the WireGuard userspace network stack. The separate adapter is distributed under GPL-3.0-or-later.
- `dnstt-client.exe` is the [upstream DNSTT client](https://www.bamsoftware.com/software/dnstt/). See its COPYING file.
- `noizdns-client.exe` uses [NoizDNS](https://github.com/anonvector/noizdns) under AGPL-3.0 with its matching DNSTT dependency.
- The optional distribution includes corresponding source, applicable license texts and vendored Go dependencies under `sources/`. Each dependency retains its original terms. No warranty.

For offline rebuilds use Go 1.25.5 with GOOS=windows, GOARCH=amd64, CGO_ENABLED=0. In each source folder run `go build -mod=vendor -buildvcs=false -trimpath -ldflags="-s -w" -o <output.exe> <target>`. The targets are `.` for brook and minivpn, `./cmd/noizdns-client` for noizdns and `./dnstt-client` for dnstt-client. Online packaging from the main repository uses `python packaging/extras.py`.
