# D Plugin

[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-red)](LICENSE)

[🇮🇷 فارسی](README_FA.md) · [📦 Downloads](https://github.com/officialdarvish/D-Plugin/releases) · [💬 Suggestions & fixes](https://github.com/officialdarvish/D-Plugin/issues)

**A Chrome proxy extension for Windows x64, built and maintained by [officialdarvish](https://github.com/officialdarvish).** Route selected websites or the entire browser through your subscription. It does not route other Windows apps.

![D Plugin: Onyx Ice Blue in Persian and English, with demo data](docs/images/d-plugin-onyx.webp)

## ✨ Features

- 🌐 Selective routing or whole-Chrome routing, with an in-place server picker.
- 🔌 Import HTTPS subscriptions in plain text or Base64. Tested formats include VLESS and VLESS Encryption, VMess, Trojan, Shadowsocks / 2022, HTTP(S) CONNECT and SOCKS5. Not every protocol or transport combination is supported.
- 🎨 Persian and English interfaces with Onyx Ice Blue, Terracotta Atlas and Indigo Desk.

## Portable updates · 1.3.0

Open **Settings → App updates**. Portable checks GitHub Releases on startup and every six hours. A badge and an in-app notice show new versions. Desktop notifications, background downloads and pre-releases are opt-in. You can postpone for a day or check manually. GitHub requests come from Windows outside Chrome routing and reveal the requesting IP. Turn off automatic checks if needed.

**Download & install** verifies the release workflow identity and SHA-256, backs up changed files and installs in the same directory. With an active route, installation waits for manual disconnect. Chrome reloads the unpacked extension. Use **Preferences and history** for the last application rollback. Keep the .updates directory. Installed clients can separately be reset to the vetted builds in this release. The Chrome Store variant uses Chrome’s own updates.

## Local core profiles · 1.2.0

Use **Subscriptions → Add a local core** with Bridge 1.8 on Windows. The standard HTTPS subscription flow still uses Xray-core. The new library lists local profiles for sing-box, mihomo (Clash Meta), Brook, AmneziaWG, Mieru, Juicity, Usque, NaiveProxy, Tor, Snowflake, DNSTT, NoizDNS, Slipstream, OpenVPN, OpenConnect and SSTP. Some clients require separate installation. The existing Windows VPN options can affect system traffic outside Chrome. The minivpn adapter is research only.

[Profile formats and installation](docs/CORES.md) · [Android IKEv2/IPsec module](https://github.com/officialdarvish/D-Plugin/tree/v1.3.0/android) (separate source, Android 11+).

## Kill Switch · 1.1.0

Enable **Settings → Kill Switch** to use All Chrome. Standby permits normal browsing until Connect. If already connected, enabling it reconnects. During connection and server changes a persistent browser rule blocks supported web requests. Only a verified mandatory SOCKS5 route with no DIRECT fallback receives a session exception. A failed check blocks browsing until recovery. Use **Reconnect** to retry now. **Disconnect** releases the block until your next connection. Turning the switch off also restores the previous routing mode and preserves your site list.

Chrome asks for request filtering and alarms. While armed, the Bridge checks example.com through the tunnel using two HTTPS HEAD requests about every 30 seconds and on reconnect. The site sees the exit IP. An unavailable test site can block a working tunnel. Alarms can be delayed during sleep. The extension restricts network prediction and direct WebRTC UDP and clears its overrides on manual disconnect. It does not control all DNS or UDP.

This covers eligible web traffic in the regular profile only. DNR cannot distinguish a direct request from a proxied one. Policy or proxy takeover, startup, existing connections and in-flight traffic can leave gaps before Chrome signals a change. Incognito, other apps, privileged traffic, disabling or removing the extension are outside the guard. This is not a system firewall.

## 🚀 Install on Windows

1. Download the **Portable Windows x64** ZIP from [Releases](https://github.com/officialdarvish/D-Plugin/releases) and extract it to a permanent folder. The built-in GitHub “Source code” ZIP is **not** the installer.
2. Run `Setup-Portable.cmd` from the extracted folder with your regular Windows account. It registers the companion for that account.
3. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the inner `SelectRoute` folder containing `manifest.json`.
4. In D Plugin, check the bridge under Settings and add an HTTPS subscription from a provider you trust.

**Updating from 1.2.0, 1.1.0, 1.0.0 or previews 1.6/1.7?** Disconnect, close Chrome and back up your installation folder. Replace its contents in place, run the new setup script, then click **Reload** in the same Chrome profile. Don't uninstall the extension. Accept the new permissions when prompted. Preview builds use a different version sequence. [Details and rollback](docs/install/portable-fa.txt).

**Test scope:** Local Linux routing and simulated extension APIs were tested. Full Chrome enforcement remains unverified. Real Windows installation, production servers, and DNS/WebRTC leak testing are not verified. Windows binaries are not digitally signed.

## 🧩 Source layout

| Directory | Contents |
| --- | --- |
| [extension/](extension/) | Shared Chrome extension source and UI assets |
| [bridge/](bridge/) | Native Windows bridge source (Go) |
| [packaging/](packaging/) | Store, Portable and standalone companion packaging |
| [docs/](docs/) | Build instructions, user guides and project images |
| [licenses/](licenses/) | Third-party notices and licenses |

See the [build guide](docs/BUILD.md). Generated packages and executables aren't checked into the repository.

## 🤝 Contribute without a public fork

Please don't create or publish a public fork of D Plugin. Open an [issue](https://github.com/officialdarvish/D-Plugin/issues) to report bugs or suggest an improvement. If you've already made a fix locally, attach a small patch and test notes to the issue. The maintainer reviews submissions before integrating them into the official project. Never include subscription URLs, passwords, or other credentials.

## 🔗 Official links

[▶️ YouTube](https://www.youtube.com/@officialdarvish) · [📣 Telegram channel](https://t.me/officialdarvishchannel) · [👥 Telegram group](https://t.me/official_darvish)

## © Ownership and rebranding

D Plugin's original code, name, logo, and visual identity belong to **officialdarvish**. No permission is granted to rebrand, white-label, remove attribution, or present the project as someone else's without the owner's prior written permission. This applies equally to manual and AI-assisted changes, including output from AI coding tools. This is a permission notice, not a technical restriction on AI systems. Third-party components retain their own licenses. [Full notice](NOTICE.md) · [Third-party licenses](licenses/THIRD-PARTY.txt)

## License

The original proprietary D Plugin material is source-available under the [authoritative English license](LICENSE) ([Persian translation](LICENSE.fa.md)). Official releases are free to download, install and use for personal or internal commercial purposes; resale, redistribution, rebranding and derivative products remain prohibited without written permission, except where applicable law or other license rights permit. Public viewing and GitHub forking do not grant additional rights. Existing grants are preserved. The independent GPL-licensed Brook and minivpn adapters and all third-party components keep their own licenses; see [Optional Clients](adapters/README.md) and [third-party notices](licenses/THIRD-PARTY.txt). No technical activation mechanism is introduced by this license.

## Sanaei inbound compatibility · 1.3.1 candidate

WireGuard share links and plain VLESS TCP are supported with the updated bridge and Xray 26.11.9. Plain VLESS has no outer TLS and may expose traffic/credentials; the UI warns before use. WireGuard remains limited to eligible Chrome traffic, not system-wide UDP or game traffic. TLS server names must be valid; correct invalid SNI at the provider before retrying. Config validation is not proof of a server connection.
