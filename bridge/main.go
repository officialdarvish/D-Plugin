package main

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

type M = map[string]any

var itemID string

func trustedOrigin(got string) bool {
	if runtime.GOOS != "windows" {
		return got == "chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/"
	}
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	raw, err := os.ReadFile(filepath.Join(filepath.Dir(filepath.Dir(exe)), "com.selectroute.engine.json"))
	if err != nil {
		return false
	}
	var m struct {
		Origins []string `json:"allowed_origins"`
		Path    string   `json:"path"`
	}
	if json.Unmarshal(raw, &m) != nil || len(m.Origins) != 1 || m.Origins[0] != got || !strings.EqualFold(m.Path, exe) {
		return false
	}
	id := strings.TrimSuffix(strings.TrimPrefix(got, "chrome-extension://"), "/")
	if got != "chrome-extension://"+id+"/" || len(id) != 32 {
		return false
	}
	for _, r := range id {
		if r < 'a' || r > 'p' {
			return false
		}
	}
	return itemID == "" || id == itemID
}

func first(a ...string) string {
	for _, v := range a {
		if v != "" {
			return v
		}
	}
	return ""
}
func parse(line string) (M, string) {
	if len(line) > 16384 {
		return nil, ""
	}
	if strings.HasPrefix(strings.ToLower(line), "ss://") {
		return parseSS(line)
	}
	source := line
	if strings.HasPrefix(strings.ToLower(line), "vmess://") {
		source = "vmess://placeholder"
	}
	u, e := url.Parse(source)
	if e != nil {
		return nil, ""
	}
	proto := u.Scheme
	addr, port, id := u.Hostname(), u.Port(), u.User.Username()
	q, qe := url.ParseQuery(u.RawQuery)
	if qe != nil {
		return nil, ""
	}
	switch proto {
	case "http", "https", "socks", "socks5", "socks5h":
		return parseForward(u, q)
	case "wireguard":
		return parseWireGuard(u, q)
	}
	for k, vals := range q {
		if len(vals) != 1 || badText(vals[0]) {
			return nil, ""
		}
		switch strings.ToLower(k) {
		case "allowinsecure", "insecure", "skip-cert-verify":
			if vals[0] != "false" && vals[0] != "0" {
				return nil, ""
			}
		case "pinsha256", "pinnedpeercertificatechainsha256", "ech", "pcs", "pqv", "mldsa65verify", "extra", "ed", "plugin", "pinnedpeercertsha256", "verifypeercertbyname":
			if vals[0] != "" {
				return nil, ""
			}
		}
	}
	scy := "auto"
	if proto == "vmess" {
		b, e := base64.RawStdEncoding.DecodeString(strings.TrimRight(strings.NewReplacer("-", "+", "_", "/").Replace(strings.SplitN(line[8:], "#", 2)[0]), "="))
		if e != nil {
			return nil, ""
		}
		var v M
		if json.Unmarshal(b, &v) != nil {
			return nil, ""
		}
		get := func(k string) string {
			if v[k] == nil {
				return ""
			}
			return fmt.Sprint(v[k])
		}
		if first(get("aid"), "0") != "0" {
			return nil, ""
		}
		for _, key := range []string{"allowInsecure", "insecure", "skip-cert-verify", "pcs", "ech", "pinSHA256", "pinnedPeerCertificateChainSha256", "verifyPeerCertByName", "extra"} {
			if v := get(key); v != "" && v != "0" && v != "false" {
				return nil, ""
			}
		}
		addr, port, id = get("add"), get("port"), get("id")
		scy = first(get("scy"), "auto")
		q = url.Values{}
		for k, f := range map[string]string{"security": "tls", "type": "net", "path": "path", "host": "host", "sni": "sni", "fp": "fp", "serviceName": "path", "alpn": "alpn", "pbk": "pbk", "sid": "sid", "spx": "spx", "authority": "authority"} {
			q.Set(k, get(f))
		}
	} else if proto != "trojan" && proto != "vless" {
		return nil, ""
	}
	p, e := strconv.Atoi(port)
	if e != nil || p < 1 || p > 65535 || id == "" || addr == "" || strings.ContainsAny(addr, " /\\@%") {
		return nil, ""
	}
	addr = strings.Trim(addr, "[]")
	for _, k := range []string{"extra", "ech", "ed", "pqv", "pinSHA256", "pcs", "pinnedPeerCertificateChainSha256", "mldsa65Verify"} {
		if q.Get(k) != "" {
			return nil, ""
		}
	}
	// VLESS Encryption is independent of TLS/REALITY. Forward the complete
	// opaque client parameter, without logging it or downgrading on failure.
	if len(q["encryption"]) > 1 || (q.Has("encryption") && q.Get("encryption") == "") {
		return nil, ""
	}
	encryption := first(q.Get("encryption"), "none")
	if encryption != "none" && (proto != "vless" || !strings.HasPrefix(encryption, "mlkem768x25519plus.") || strings.ContainsAny(encryption, " \t\r\n")) {
		return nil, ""
	}
	if first(q.Get("headerType"), "none") != "none" {
		return nil, ""
	}
	get := q.Get
	netw := first(get("type"), "tcp")
	if netw == "splithttp" {
		netw = "xhttp"
	}
	if netw == "raw" {
		netw = "tcp"
	}
	sec := get("security")
	if proto == "trojan" && sec == "" {
		sec = "tls"
	}
	sni := first(get("sni"), get("host"), addr)
	if !validServerName(sni) {
		return nil, ""
	}
	if proto == "vless" && sec == "" {
		sec = "none"
	}
	if flow := get("flow"); flow != "" && (proto != "vless" || netw != "tcp" || (flow != "xtls-rprx-vision" && flow != "xtls-rprx-vision-udp443")) {
		return nil, ""
	}
	if badText(addr) || badText(id) || badText(sni) {
		return nil, ""
	}
	st := M{"network": netw, "security": sec}
	switch sec {
	case "none":
		if proto != "vless" || netw != "tcp" || get("flow") != "" {
			return nil, ""
		}
		for _, k := range []string{"sni", "fp", "alpn", "pbk", "sid", "spx"} {
			if q.Has(k) {
				return nil, ""
			}
		}
	case "reality":
		if get("pbk") == "" || get("sni") == "" || (netw != "tcp" && netw != "grpc" && netw != "xhttp") {
			return nil, ""
		}
		st["realitySettings"] = M{"serverName": sni, "fingerprint": first(get("fp"), "chrome"), "publicKey": get("pbk"), "shortId": get("sid"), "spiderX": first(get("spx"), "/")}
	case "tls":
		tls := M{"serverName": sni}
		if get("fp") != "" {
			tls["fingerprint"] = get("fp")
		}
		if get("alpn") != "" {
			tls["alpn"] = strings.Split(get("alpn"), ",")
		}
		st["tlsSettings"] = tls
	default:
		return nil, ""
	}
	path := first(get("path"), "/")
	host := first(get("host"), sni)
	switch netw {
	case "tcp":
	case "httpupgrade":
		st["httpupgradeSettings"] = M{"host": host, "path": path}
	case "ws":
		st["wsSettings"] = M{"host": host, "path": path}
	case "grpc":
		st["grpcSettings"] = M{"serviceName": get("serviceName"), "authority": get("authority"), "multiMode": get("mode") == "multi"}
	case "xhttp":
		st["xhttpSettings"] = M{"host": host, "path": path, "mode": first(get("mode"), "auto")}
	default:
		return nil, ""
	}
	var settings M
	if proto == "trojan" {
		settings = M{"servers": []M{{"address": addr, "port": p, "password": id}}}
	} else {
		user := M{"id": id}
		if proto == "vless" {
			user["encryption"] = encryption
			if get("flow") != "" {
				user["flow"] = get("flow")
			}
		} else {
			user["security"] = scy
			user["alterId"] = 0
		}
		settings = M{"vnext": []M{{"address": addr, "port": p, "users": []M{user}}}}
	}
	return M{"protocol": proto, "settings": settings, "streamSettings": st}, net.JoinHostPort(addr, port)
}

var child *exec.Cmd
var done chan struct{}
var port int

func running() bool {
	if child == nil {
		return false
	}
	select {
	case <-done:
		return false
	default:
		return true
	}
}
func stop() {
	if running() {
		child.Process.Kill()
		<-done
	}
	child = nil
	port = 0
}
func start(line string) M {
	out, _ := parse(line)
	if out == nil {
		return M{"error": "unsupported"}
	}
	return launch(engineRoot(), func(p int) (plan, string) { return xrayPlan(out, p), "" })
}

func startProfile(key, id string, experimental bool) M {
	if key == "minivpn" && !experimental {
		return M{"error": "research"}
	}
	root := engineRoot()
	return launch(root, func(p int) (plan, string) { return prepare(root, profilesRoot(), key, id, p) })
}

func launch(root string, build func(int) (plan, string)) M {
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return M{"error": "port"}
	}
	defer listener.Close()
	random := listener.Addr().(*net.TCPAddr).Port
	spec, problem := build(random)
	if problem != "" {
		return M{"error": problem}
	}
	if root == "" || !filepath.IsAbs(root) {
		return M{"error": "engine"}
	}
	stop()
	if spec.bind != random {
		fixed, e := net.Listen("tcp4", "127.0.0.1:"+strconv.Itoa(spec.bind))
		if e != nil {
			return M{"error": "port"}
		}
		fixed.Close()
	}
	cmd := exec.Command(filepath.Join(root, executable(spec.binary)), spec.args...)
	cmd.Dir = root
	cmd.Stdin = bytes.NewReader(spec.input)
	if len(spec.env) > 0 {
		for _, kv := range os.Environ() {
			if !strings.HasPrefix(strings.ToUpper(kv), "MIERU_CONFIG_") {
				cmd.Env = append(cmd.Env, kv)
			}
		}
		cmd.Env = append(cmd.Env, spec.env...)
	}
	hide(cmd)
	listener.Close()
	if cmd.Start() != nil {
		return M{"error": "engine"}
	}
	child = cmd
	port = spec.bind
	done = make(chan struct{})
	go func(ch chan struct{}) { cmd.Wait(); close(ch) }(done)
	until := time.Now().Add(18 * time.Second)
	for running() && time.Now().Before(until) {
		if socksReady(port) && running() {
			return M{"port": port}
		}
		select {
		case <-done:
		case <-time.After(100 * time.Millisecond):
		}
	}
	stop()
	return M{"error": "config"}
}

func main() {
	if len(os.Args) < 2 || !trustedOrigin(os.Args[1]) {
		return
	}
	defer stop()
	for {
		var size uint32
		if binary.Read(os.Stdin, binary.LittleEndian, &size) != nil || size == 0 || size > 4<<20 {
			return
		}
		b := make([]byte, size)
		if _, err := io.ReadFull(os.Stdin, b); err != nil {
			return
		}
		var req struct {
			Action, Line, Engine, Profile string
			Experimental                  bool
			Lines                         []string
			ID                            int
		}
		if json.Unmarshal(b, &req) != nil {
			return
		}
		var res M
		switch req.Action {
		case "cores":
			res = inventory(engineRoot(), profilesRoot())
		case "startProfile":
			res = startProfile(req.Engine, req.Profile, req.Experimental)
		case "pingProfile":
			if running() {
				res = M{"error": "busy"}
			} else {
				res = startProfile(req.Engine, req.Profile, req.Experimental)
				if res["error"] == nil {
					res = probe()
					stop()
				}
			}
		case "start":
			res = start(req.Line)
		case "ping":
			res = ping(req.Lines)
		case "probe":
			res = probe()
		case "stop":
			stop()
			res = M{"ok": true}
		case "status":
			res = M{"running": running(), "port": port, "mode": probeMode, "vlessEncryption": true, "bridgeVersion": "1.8.1", "localProfiles": true, "inboundFormats": true}
		default:
			return
		}
		res["id"] = req.ID
		data, _ := json.Marshal(res)
		if binary.Write(os.Stdout, binary.LittleEndian, uint32(len(data))) != nil {
			return
		}
		if _, err := os.Stdout.Write(data); err != nil {
			return
		}
	}
}
