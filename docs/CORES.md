# D Plugin 1.2.0 · Windows x64

## راه‌اندازی فارسی

۱. از ریلیز نسخهٔ ۱.۲.۰ بستهٔ Portable را بگیرید. بعد از استخراج، `Setup-Portable.cmd` را اجرا کنید. در کروم افزونه را دوباره بارگذاری کنید. «تست رابط» باید نسخهٔ ۱.۸ را نشان دهد. اشتراک‌های HTTPS قبلی همچنان با Xray-core کار می‌کنند.

۲. برای دریافت هسته‌های اختیاری، در پوشهٔ Portable فایل `DPluginCores.exe` را باز کنید. نام هسته‌ها را با فاصله یا کلمهٔ `all` را برای هر هفت دانلود وارد کنید. نصب‌کننده فایل‌های رسمی را از GitHub می‌گیرد و SHA-256 را پیش از نصب بررسی می‌کند. فایل متفاوت موجود را بازنویسی نمی‌کند. برای چهار کلاینت جداگانه، بستهٔ Optional Clients را بگیرید و فقط فایل لازم را از پوشهٔ engine آن در پوشهٔ engine نسخهٔ Portable قرار دهید. Tor و Snowflake بستهٔ جداگانهٔ Tor Expert Bundle را لازم دارند.

۳. با کلیدهای Win+R مسیر `%LOCALAPPDATA%` را باز کنید. پوشهٔ `DPlugin\profiles` و زیرپوشهٔ هستهٔ دلخواه از جدول را بسازید. هر پروفایل یک فایل JSON با کدگذاری UTF-8 است. نمونهٔ مسیر برای یک سرور `%LOCALAPPDATA%\DPlugin\profiles\sing-box\home.json` است. نمونه‌های پایین صفحه صرفاً قالب هستند. مشخصات را از ارائه‌دهندهٔ مورد اعتماد بگیرید.

۴. در حالت قطع از «اشتراک‌ها ← افزودن هستهٔ محلی» هسته را انتخاب کنید. «بررسی نصب» و «افزودن پروفایل‌ها» را بزنید. سرور را انتخاب کنید و بعد از اتصال، آزمون HTTPS را اجرا کنید. به‌روزرسانی گروه، فهرست محلی را دوباره می‌خواند. حذف گروه فایل‌های روی دیسک را پاک نمی‌کند.

**حریم خصوصی** · نام فایل‌ها در افزونه نمایش داده می‌شود. کلید و رمز را در نام فایل قرار ندهید. فایل‌های محلی و وضعیت هسته‌ها خارج از خزانهٔ رمزگذاری‌شدهٔ کروم هستند. پوشه را خصوصی نگه دارید. برای SSTP و OpenVPN سیستمی، اتصال را ابتدا در ویندوز برقرار کنید و پس از پایان استفاده جداگانه قطع کنید. این اتصال ممکن است روی برنامه‌های دیگر هم اثر بگذارد. minivpn فقط آزمایشی است و برای داده‌های واقعی مناسب نیست.

## Windows setup

Install Portable, run Setup-Portable.cmd, reload the extension and confirm Bridge 1.8. Use **Subscriptions → Add a local core → Check installation → Add profiles** while disconnected. Select a profile and use the HTTPS test after connecting. Refresh rescans filenames. Regular subscription links use Xray-core. Local groups are separate from network subscriptions. Removing a group leaves the local files intact.

Run DPluginCores.exe in Portable to install one or more named clients (space separated) or type `all` for all seven upstream ZIPs. The installer contacts GitHub and checks each pinned SHA-256 before extraction. It refuses to overwrite different files. For Optional Clients, copy just the executable you need from that ZIP’s engine folder. Keep the separately supplied Tor libraries next to tor.exe. Check the source and license for each client before use.

| Profile folder / پوشه | Client / هسته | Source or prerequisite / پیش‌نیاز |
| --- | --- | --- |
| HTTPS subscription | Xray-core | Included in Portable |
| sing-box | sing-box | DPluginCores · sing-box |
| mihomo | mihomo (Clash Meta) | DPluginCores · mihomo |
| brook | dplugin-brook | Optional Clients |
| amneziawg | AmneziaWG | DPluginCores · mihomo |
| mieru | Mieru | DPluginCores · mieru |
| juicity | Juicity | DPluginCores · juicity |
| usque | Usque (MASQUE) | DPluginCores · usque |
| naive | NaiveProxy | DPluginCores · naiveproxy |
| tor | Tor | [Tor Expert Bundle](https://www.torproject.org/download/tor/) · tor.exe and its libraries |
| snowflake | Snowflake (Tor PT) | Tor plus lyrebird.exe or snowflake-client.exe in engine |
| dnstt | DNSTT | Optional Clients · dnstt-client.exe |
| noizdns | NoizDNS | Optional Clients · noizdns-client.exe |
| slipstream | Slipstream | DPluginCores · slipstream-rust |
| minivpn | OpenVPN via minivpn | Optional Clients · dplugin-minivpn.exe · research only |
| openvpn | Windows OpenVPN | Connected Windows VPN adapter and bundled Xray |
| openconnect | OpenConnect (CSTP) | DPluginCores · sing-box |
| sstp | MS-SSTP | Connected Windows SSTP PPP adapter and bundled Xray |
| Android only | IKEv2/IPsec | Separate Android application source under android/ikev2 |

### File formats · قالب فایل‌ها

Create `%LOCALAPPDATA%\DPlugin\profiles\<folder>\<id>.json`. Use a simple non-secret ASCII identifier (1–48 letters, digits, underscore or hyphen, starting with a letter or digit). Maximum 256 KiB per JSON and 100 names per core. Profile files belong to the user and remain in plaintext on disk. Names appear in Chrome. Only use trusted configurations. Keep the profile directory outside Git and cloud shares. A running core listens on a local port accessible to other applications on the same machine.

Each example below is a separate file. Replace example addresses, credentials and keys. These examples do not describe working servers.

**sing-box** · One outbound object. **mihomo** · One proxy object expressed as JSON. No top-level provider or rules file. Only a subset of outbound types is accepted. Do not disable certificate checks.

```json
{"type":"socks","server":"127.0.0.1","server_port":19080}
```
```json
{"type":"socks5","server":"127.0.0.1","port":19080}
```

**AmneziaWG** · Use the provider's mihomo WireGuard proxy object with a non-empty `amnezia-wg-option`, `server`, `port`, `ip`, `private-key`, `public-key` and a list of numeric `dns` addresses. Remote DNS resolution is enforced. Native .conf imports are not supported.

**Brook** · A single link with server, wsserver, wssserver or quicserver, password and optional name. Extended link options are rejected.

```json
{"link":"brook://server?server=example.invalid%3A443&password=replace-me"}
```

**Mieru** · Use the official JSON client profile with `profiles`, `activeProfile`, `rpcPort`, `socks5Port`, and `socks5ListenLAN` explicitly false. Omit the HTTP listener and SOCKS authentication. **Usque** · Use the original enrolled Usque config.json, named after your profile. This application does not register accounts.

**Juicity** and **NaiveProxy** · Choose unused local ports above 1023. Juicity also accepts sni, allow_insecure set to false, pinned_certchain_sha256, congestion_control and log_level.

```json
{"listen":"127.0.0.1:19081","server":"example.invalid:443","uuid":"replace-me","password":"replace-me","sni":"example.invalid","allow_insecure":false}
```
```json
{"listen":"socks://127.0.0.1:19082","proxy":"https://user:replace-me@example.invalid"}
```

**Tor** · Use `{}`. **Snowflake** · Use `{"bridge":"snowflake ..."}` with the complete value of one trusted Snowflake bridge line without the leading Bridge keyword. The bridge starts Tor and its transport together. Tor may need time to bootstrap before the HTTPS test succeeds. Routing Chrome via Tor does not provide the privacy properties of Tor Browser.

**DNSTT / NoizDNS** · Your provider must supply a server that terminates at a SOCKS5 service without additional SOCKS authentication. Use the actual 64-character hexadecimal public key. The chosen resolver receives DNS requests. NoizDNS can also generate background DNS requests.

```json
{"domain":"example.invalid","resolver":"192.0.2.1:53","publicKey":"replace-with-64-hex-digits"}
```

**Slipstream** · Same SOCKS5 requirement. Put the server certificate provided by your operator beside the profile with the same base name, e.g. `home.pem`. Certificate pinning is required.

```json
{"domain":"example.invalid","resolver":"192.0.2.1:53"}
```

**OpenConnect** · Cisco AnyConnect-compatible HTTPS endpoint using username and password, optional auth_group and a numeric tunnel DNS server. Uses sing-box's userspace CSTP client. Browser SSO, posture scripts and interactive MFA are not implemented.

```json
{"server":"https://vpn.example.invalid","username":"user","password":"replace-me","dns":"10.0.0.53"}
```

**Windows SSTP / OpenVPN** · Connect using the Windows client first. Use the exact active interface name, its current IPv4 address and the VPN DNS server. SSTP additionally checks for a PPP interface. Update the JSON if addresses change. Do not select a physical network adapter. This integration binds traffic to the selected adapter and cannot authenticate the VPN provider or verify the actual protocol. Other Windows traffic may also use that connection. Disconnect it separately.

```json
{"interface":"My VPN","address":"10.0.0.2","dns":"10.0.0.53"}
```

**minivpn (research only)** · Never use this client with real data or credentials. Read the [upstream warning and supported subset](https://github.com/ooni/minivpn). For a lab-only profile place a compatible `home.ovpn` beside `home.json`. Both file opt-in and explicit UI confirmation are required. IPv4 only.

```json
{"researchOnly":true,"dns":"10.0.0.53"}
```

**Android** · Open the android folder in Android Studio using JDK 17, SDK 35 and Gradle 8.9. The ikev2 module targets Android 11+ with IPsec tunnel support. Enter hostname, IKE identity, username and password for EAP-MSCHAPv2 with a trusted server certificate. Consent is handled by Android. Replacing the profile affects this app’s provisioned VPN. This is a device VPN independent from Chrome and the Windows bridge. Version 1.2.0 ships Android source only.

**اندروید** · پوشهٔ android را در Android Studio باز کنید. این بخش جداگانه به اندروید ۱۱ یا بالاتر با پشتیبانی IPsec نیاز دارد. نام دامنه، شناسهٔ IKE، نام کاربری و گذرواژه را وارد کنید. پس از تأیید سیستم، VPN برای دستگاه فعال می‌شود. در این نسخه سورس اندروید ارائه می‌شود.
