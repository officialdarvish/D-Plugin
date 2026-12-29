package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// These are the only executables a core profile can select. Keep the executable
// directory separate from the user's data directory. No shell, PATH lookup,
// user-provided argv, or downloaded subscription can add or run an executable.
var tools = map[string]string{
	"sing-box": "sing-box", "mihomo": "mihomo", "brook": "dplugin-brook",
	"amneziawg": "mihomo", "mieru": "mieru", "juicity": "juicity-client",
	"usque": "usque", "naive": "naive", "tor": "tor", "snowflake": "tor",
	"dnstt": "dnstt-client", "noizdns": "noizdns-client", "slipstream": "slipstream-client",
	"minivpn": "dplugin-minivpn", "openvpn": "xray", "openconnect": "sing-box", "sstp": "xray",
}
var profileID = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$")
var pubkey = regexp.MustCompile("^[a-fA-F0-9]{64}$")
var domainName = regexp.MustCompile("^[A-Za-z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$")

type plan struct {
	binary string
	args   []string
	input  []byte
	env    []string
	bind   int
}

func executable(name string) string {
	if runtime.GOOS == "windows" {
		return name + ".exe"
	}
	return name
}
func engineRoot() string {
	exe, e := os.Executable()
	if e != nil {
		return ""
	}
	return filepath.Dir(exe)
}
func profilesRoot() string {
	home, e := os.UserCacheDir()
	if e != nil || !filepath.IsAbs(home) {
		return ""
	}
	return filepath.Join(home, "DPlugin", "profiles")
}
func regular(path string) bool {
	st, e := os.Lstat(path)
	return e == nil && st.Mode().IsRegular()
}
func installed(root, key string) bool {
	name, ok := tools[key]
	return ok && root != "" && regular(filepath.Join(root, executable(name))) && (key != "snowflake" || regular(filepath.Join(root, executable("lyrebird"))) || regular(filepath.Join(root, executable("snowflake-client"))))
}
func inventory(root, dir string) M {
	result := M{}
	for key := range tools {
		names := []string{}
		if dir != "" {
			entries, _ := os.ReadDir(filepath.Join(dir, key))
			for _, entry := range entries {
				id, ok := strings.CutSuffix(entry.Name(), ".json")
				if !ok || !profileID.MatchString(id) || !filepath.IsLocal(id+".json") || !entry.Type().IsRegular() {
					continue
				}
				names = append(names, id)
				if len(names) == 100 {
					break
				}
			}
		}
		result[key] = M{"installed": installed(root, key), "profiles": names}
	}
	return M{"cores": result}
}

func readProfile(path string) (M, error) {
	if !regular(path) {
		return nil, os.ErrNotExist
	}
	f, e := os.Open(path)
	if e != nil {
		return nil, e
	}
	defer f.Close()
	data, e := io.ReadAll(io.LimitReader(f, 262145))
	if e != nil || len(data) > 262144 {
		return nil, os.ErrInvalid
	}
	var m M
	if json.Unmarshal(data, &m) != nil || m == nil {
		return nil, os.ErrInvalid
	}
	return m, nil
}
func str(m M, k string) string { v, _ := m[k].(string); return v }
func allow(v string, list ...string) bool {
	for _, s := range list {
		if v == s {
			return true
		}
	}
	return false
}
func fields(m M, keys ...string) bool {
	for k := range m {
		if !allow(k, keys...) {
			return false
		}
	}
	return true
}
func encode(v M) []byte { d, _ := json.Marshal(v); return d }
func loopbackPort(addr string) int {
	h, p, e := net.SplitHostPort(addr)
	n, err := strconv.ParseUint(p, 10, 16)
	if e != nil || err != nil || h != "127.0.0.1" || n < 1024 {
		return 0
	}
	return int(n)
}
func validResolver(res string) bool {
	h, p, e := net.SplitHostPort(res)
	n, err := strconv.ParseUint(p, 10, 16)
	return e == nil && err == nil && n > 0 && net.ParseIP(h) != nil
}
func noBypass(obj any) bool {
	switch m := obj.(type) {
	case map[string]any:
		for k, v := range m {
			switch strings.ToLower(k) {
			case "skip-cert-verify", "insecure", "allow_insecure", "allowinsecure", "skip_cert_verify":
				if v != false {
					return false
				}
			case "dialer-proxy", "detour", "routing_mark", "bind_interface", "interface-name", "plugin", "plugin_opts", "plugin-opts", "protect_path":
				return false
			}
			if !noBypass(v) {
				return false
			}
		}
	case []any:
		for _, v := range m {
			if !noBypass(v) {
				return false
			}
		}
	}
	return true
}

func xrayPlan(out M, p int) plan {
	cfg := M{"log": M{"loglevel": "none"}, "inbounds": []M{{"listen": "127.0.0.1", "port": p, "protocol": "socks", "settings": M{"auth": "noauth", "udp": false}}}, "outbounds": []M{out}}
	return plan{binary: "xray", args: []string{"run", "-format", "json", "-c", "stdin:"}, input: encode(cfg), bind: p}
}

// An already-connected OS VPN is owned by its client. Pin both the source
// address and the outbound interface; send the numeric DNS server over it too.
func vpnPlan(key string, m M, p int) (plan, string) {
	name, ip, dns := str(m, "interface"), net.ParseIP(str(m, "address")), net.ParseIP(str(m, "dns"))
	if !fields(m, "interface", "address", "dns") || name == "" || badText(name) || ip.To4() == nil || !ip.IsGlobalUnicast() || dns.To4() == nil || !dns.IsGlobalUnicast() {
		return plan{}, "profile"
	}
	dev, err := net.InterfaceByName(name)
	if err != nil || dev.Flags&net.FlagUp == 0 || dev.Flags&net.FlagLoopback != 0 || (key == "sstp" && !isPPP(dev.Index)) {
		return plan{}, "adapter"
	}
	addrs, err := dev.Addrs()
	found := false
	for _, a := range addrs {
		v, _, _ := net.ParseCIDR(a.String())
		if v.Equal(ip) {
			found = true
		}
	}
	if err != nil || !found {
		return plan{}, "adapter"
	}
	spec := xrayPlan(M{"protocol": "freedom", "sendThrough": ip.String(), "settings": M{"domainStrategy": "ForceIPv4"}, "streamSettings": M{"sockopt": M{"interface": name}}}, p)
	var cfg M
	json.Unmarshal(spec.input, &cfg)
	cfg["dns"] = M{"servers": []string{dns.String()}, "queryStrategy": "UseIPv4", "disableFallback": true}
	spec.input = encode(cfg)
	return spec, ""
}

func prepare(root, dir, key, id string, p int) (plan, string) {
	if _, ok := tools[key]; !ok || dir == "" || !profileID.MatchString(id) || !filepath.IsLocal(id+".json") {
		return plan{}, "profile"
	}
	if !installed(root, key) {
		return plan{}, "missingCore"
	}
	base := filepath.Join(dir, key, id)
	path := base + ".json"
	m, e := readProfile(path)
	if e != nil || !noBypass(m) {
		return plan{}, "profile"
	}
	addr := "127.0.0.1:" + strconv.Itoa(p)
	spec := plan{binary: tools[key], bind: p}
	invalid := plan{}
	switch key {
	case "openconnect":
		// Restrict AnyConnect to CSTP. Reject executable posture checks and
		// all system/TUN variants. Resolve destinations through the endpoint.
		if !fields(m, "server", "username", "password", "auth_group", "dns") || str(m, "username") == "" || str(m, "password") == "" {
			return invalid, "profile"
		}
		u, err := url.Parse(str(m, "server"))
		dns := net.ParseIP(str(m, "dns"))
		if err != nil || u.Scheme != "https" || u.User != nil || u.Hostname() == "" || u.RawQuery != "" || u.Fragment != "" || dns == nil || !dns.IsGlobalUnicast() {
			return invalid, "profile"
		}
		delete(m, "dns")
		m["type"] = "openconnect"
		m["tag"] = "selected"
		m["flavor"] = "anyconnect"
		m["no_udp"] = true
		m["system"] = false
		m["external_auth_disabled"] = true
		spec.args = []string{"run", "-c", "stdin"}
		spec.input = encode(M{
			"log":       M{"disabled": true},
			"inbounds":  []M{{"type": "socks", "listen": "127.0.0.1", "listen_port": p}},
			"endpoints": []M{m},
			"dns":       M{"servers": []M{{"type": "local", "tag": "bootstrap"}, {"type": "udp", "tag": "tunnel-dns", "server": dns.String(), "detour": "selected"}}},
			"route":     M{"final": "selected", "default_domain_resolver": "bootstrap", "rules": []M{{"action": "resolve", "server": "tunnel-dns"}}},
		})
	case "sing-box", "mihomo", "amneziawg":
		if key == "amneziawg" {
			options, _ := m["amnezia-wg-option"].(M)
			dns, _ := m["dns"].([]any)
			if str(m, "type") != "wireguard" || len(options) == 0 || len(dns) == 0 || str(m, "private-key") == "" || str(m, "public-key") == "" {
				return invalid, "profile"
			}
			for _, r := range dns {
				address, _ := r.(string)
				if !net.ParseIP(address).IsGlobalUnicast() {
					return invalid, "profile"
				}
			}
			m["remote-dns-resolve"] = true
		}
		// Only a single outbound/proxy. Never import listeners, rules or a controller.
		if !allow(str(m, "type"), "vless", "vmess", "shadowsocks", "ss", "trojan", "hysteria2", "tuic", "socks", "socks5", "http", "anytls", "wireguard", "mieru", "naive", "ssh") || str(m, "server") == "" {
			return invalid, "profile"
		}
		if key == "sing-box" {
			m["tag"] = "selected"
			spec.args = []string{"run", "-c", "stdin"}
			spec.input = encode(M{"log": M{"disabled": true}, "inbounds": []M{{"type": "socks", "listen": "127.0.0.1", "listen_port": p}}, "outbounds": []M{m}, "route": M{"final": "selected"}})
		} else {
			m["name"] = "selected"
			spec.args = []string{"-d", base + "-data", "-f", "-"}
			spec.input = encode(M{"log-level": "silent", "mode": "rule", "socks-port": p, "allow-lan": false, "bind-address": "127.0.0.1", "proxies": []M{m}, "rules": []string{"MATCH,selected"}})
		}
	case "brook":
		link := str(m, "link")
		if !fields(m, "link") || len(link) > 16384 || badText(link) || !strings.HasPrefix(link, "brook://") {
			return invalid, "profile"
		}
		spec.args = []string{addr}
		spec.input = []byte(link)
	case "usque":
		if str(m, "private_key") == "" || str(m, "endpoint_pub_key") == "" {
			return invalid, "profile"
		}
		spec.args = []string{"socks", "-c", path, "-b", "127.0.0.1", "-p", strconv.Itoa(p)}
	case "mieru":
		v, _ := m["socks5Port"].(float64)
		if v != float64(int(v)) || v < 1024 || v > 65535 || m["socks5ListenLAN"] != false || m["httpProxyPort"] != nil || m["socks5Authentication"] != nil || str(m, "activeProfile") == "" || !fields(m, "profiles", "activeProfile", "socks5Port", "socks5ListenLAN", "rpcPort", "loggingLevel", "advancedSettings") {
			return invalid, "profile"
		}
		spec.bind = int(v)
		spec.args = []string{"run"}
		spec.env = []string{"MIERU_CONFIG_JSON_FILE=" + path}
	case "juicity":
		spec.bind = loopbackPort(str(m, "listen"))
		if spec.bind == 0 || !fields(m, "listen", "server", "uuid", "password", "sni", "allow_insecure", "pinned_certchain_sha256", "congestion_control", "log_level") || str(m, "server") == "" || str(m, "uuid") == "" || str(m, "password") == "" {
			return invalid, "profile"
		}
		spec.args = []string{"run", "-c", path}
	case "naive":
		local, ok := strings.CutPrefix(str(m, "listen"), "socks://")
		u, err := url.Parse(str(m, "proxy"))
		spec.bind = loopbackPort(local)
		if !ok || spec.bind == 0 || !fields(m, "listen", "proxy") || err != nil || u.Hostname() == "" || !allow(u.Scheme, "https", "quic") {
			return invalid, "profile"
		}
		spec.args = []string{path}
	case "tor", "snowflake":
		if !fields(m, "bridge") {
			return invalid, "profile"
		}
		spec.args = []string{"-f", "-", "--ClientOnly", "1", "--SocksPort", addr, "--DataDirectory", base + "-data", "--Log", "err stderr"}
		spec.input = []byte("# D Plugin client\n")
		if key == "snowflake" {
			line := str(m, "bridge")
			if !strings.HasPrefix(line, "snowflake ") || badText(line) || strings.ContainsAny(line, "\\\"#") {
				return invalid, "profile"
			}
			pt := executable("lyrebird")
			if !regular(filepath.Join(root, pt)) {
				pt = executable("snowflake-client")
			}
			// A relative path uses the fixed engine working directory even when
			// the parent directory contains spaces.
			spec.args = append(spec.args, "--UseBridges", "1", "--ClientTransportPlugin", "snowflake exec ./"+pt, "--Bridge", line)
		} else if len(m) > 0 {
			return invalid, "profile"
		}
	case "dnstt", "noizdns", "slipstream":
		domain, res := str(m, "domain"), str(m, "resolver")
		if !domainName.MatchString(domain) || len(domain) > 253 || !validResolver(res) {
			return invalid, "profile"
		}
		if key == "slipstream" {
			if !fields(m, "domain", "resolver") || !regular(base+".pem") {
				return invalid, "profile"
			}
			spec.args = []string{"--tcp-listen-host", "127.0.0.1", "--tcp-listen-port", strconv.Itoa(p), "--resolver", res, "--domain", domain, "--cert", base + ".pem"}
		} else {
			if !fields(m, "domain", "resolver", "publicKey") || !pubkey.MatchString(str(m, "publicKey")) {
				return invalid, "profile"
			}
			spec.args = []string{"-udp", res, "-pubkey", str(m, "publicKey")}
			if key == "noizdns" {
				spec.args = append(spec.args, "-noiz")
			}
			spec.args = append(spec.args, domain, addr)
		}
	case "sstp", "openvpn":
		return vpnPlan(key, m, p)
	case "minivpn":
		dns := net.ParseIP(str(m, "dns"))
		if !fields(m, "dns", "researchOnly") || m["researchOnly"] != true || !regular(base+".ovpn") || dns.To4() == nil || !dns.IsGlobalUnicast() {
			return invalid, "profile"
		}
		spec.args = []string{addr, dns.String(), base + ".ovpn"}
	default:
		return invalid, "profile"
	}
	return spec, ""
}

// Check the actual SOCKS5 handshake (including for TCP-only transports).
func socksReady(p int) bool {
	c, e := net.DialTimeout("tcp4", fmt.Sprintf("127.0.0.1:%d", p), 200*time.Millisecond)
	if e != nil {
		return false
	}
	defer c.Close()
	c.SetDeadline(time.Now().Add(2500 * time.Millisecond))
	if _, e = c.Write([]byte{5, 1, 0}); e != nil {
		return false
	}
	var r [2]byte
	_, e = io.ReadFull(c, r[:])
	return e == nil && bytes.Equal(r[:], []byte{5, 0})
}
