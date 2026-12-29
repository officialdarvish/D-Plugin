package main

import (
	"bytes"
	"encoding/json"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func put(t *testing.T, path, value string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(value), 0600); err != nil {
		t.Fatal(err)
	}
}

func TestProfileMatrix(t *testing.T) {
	root, dir := t.TempDir(), t.TempDir()
	data := map[string]string{
		"sing-box":  `{"type":"socks","server":"127.0.0.1","server_port":1080}`,
		"mihomo":    `{"type":"socks5","server":"127.0.0.1","port":1080}`,
		"brook":     `{"link":"brook://server?server=127.0.0.1%3A1080&password=example-only"}`,
		"amneziawg": `{"type":"wireguard","server":"127.0.0.1","private-key":"example-only","public-key":"test","dns":["10.1.1.1"],"amnezia-wg-option":{"jc":3}}`,
		"mieru":     `{"activeProfile":"demo","socks5ListenLAN":false,"socks5Port":2187}`,
		"juicity":   `{"server":"test.invalid:443","uuid":"test","password":"example-only","listen":"127.0.0.1:2118"}`,
		"usque":     `{"endpoint_pub_key":"test","private_key":"example-only"}`,
		"naive":     `{"listen":"socks://127.0.0.1:2119","proxy":"https://demo:example-only@example.invalid"}`,
		"tor":       "{}", "snowflake": `{"bridge":"snowflake 192.0.2.1:443"}`,
		"dnstt":       `{"domain":"example.invalid","resolver":"192.0.2.10:53","publicKey":"` + strings.Repeat("a", 64) + `"}`,
		"slipstream":  `{"domain":"example.invalid","resolver":"192.0.2.10:53"}`,
		"minivpn":     `{"researchOnly":true,"dns":"10.0.0.1"}`,
		"openconnect": `{"server":"https://127.0.0.1:443","username":"demo","password":"example-only","dns":"10.0.0.1"}`,
		"sstp":        `{"interface":"no-such-device-DPlugin","address":"10.90.10.2","dns":"10.1.1.1"}`,
	}
	data["noizdns"] = data["dnstt"]
	data["openvpn"] = data["sstp"]
	if len(data) != len(tools) {
		t.Fatal("missing coverage")
	}
	put(t, filepath.Join(root, executable("lyrebird")), "")
	put(t, filepath.Join(dir, "slipstream", "test.pem"), "")
	put(t, filepath.Join(dir, "minivpn", "test.ovpn"), "")
	for k, d := range data {
		t.Run(k, func(t *testing.T) {
			put(t, filepath.Join(root, executable(tools[k])), "")
			put(t, filepath.Join(dir, k, "test.json"), d)
			spec, why := prepare(root, dir, k, "test", 17888)
			if k == "sstp" || k == "openvpn" {
				if why != "adapter" {
					t.Fatal("unbound interface accepted", why)
				}
				return
			}
			if why != "" || spec.bind < 1024 || spec.binary != tools[k] {
				t.Fatal(why, spec.binary)
			}
			args := strings.Join(spec.args, " ")
			if strings.Contains(args, "example-only") || strings.Contains(args, "0.0.0.0") {
				t.Fatal("exposed credentials or listener")
			}
			if k == "openconnect" || k == "mihomo" || k == "sing-box" || k == "amneziawg" {
				if !json.Valid(spec.input) || !strings.Contains(string(spec.input), "127.0.0.1") || !strings.Contains(string(spec.input), "selected") {
					t.Fatal("bad routing")
				}
			}
			if k == "snowflake" && !strings.Contains(args, "--UseBridges 1 --ClientTransportPlugin snowflake exec") {
				t.Fatal("transport missing")
			}
			if k == "openconnect" && !strings.Contains(string(spec.input), `"no_udp":true`) {
				t.Fatal("expected CSTP")
			}
		})
	}
	result := string(encode(inventory(root, dir)))
	if strings.Contains(result, "example-only") || strings.Contains(result, dir) || !strings.Contains(result, `"test"`) {
		t.Fatal("inventory exposed private data or lost IDs")
	}
}

func TestRejectBadProfiles(t *testing.T) {
	root, dir := t.TempDir(), t.TempDir()
	for _, id := range []string{"", "..", "../prod", "A/B", "C:evil", "a.b", "-c", "test.json", "bad\nname"} {
		if _, why := prepare(root, dir, "tor", id, 11223); why != "profile" {
			t.Errorf("accepted name %q", id)
		}
	}
	if _, why := prepare(root, dir, "tor", "test", 11223); why != "missingCore" {
		t.Fatal(why)
	}
	if v := startProfile("minivpn", "test", false); v["error"] != "research" {
		t.Fatal(v)
	}
	for _, sample := range [][2]string{
		{"tor", `{"exec":"untrusted.exe"}`}, {"naive", `{"listen":"socks://0.0.0.0:1090","proxy":"https://example.invalid"}`},
		{"mieru", `{"socks5Port":2110,"socks5ListenLAN":true,"activeProfile":"demo"}`},
		{"juicity", `{"server":"a","uuid":"b","password":"c","listen":"127.0.0.1:5000","forward":{"a":"b"}}`},
		{"sing-box", `{"type":"direct","server":"a"}`}, {"sing-box", `{"type":"trojan","server":"a","tls":{"insecure":true}}`},
		{"mihomo", `{"type":"ss","server":"a","plugin":"x"}`}, {"amneziawg", `{"type":"wireguard","server":"x"}`},
		{"openconnect", `{"server":"https://a","username":"a","password":"b","dns":"10.10.0.1","csd":{}}`},
		{"noizdns", `{"resolver":"127.0.0.1:53","domain":"--bad","publicKey":"a"}`},
		{"snowflake", `{"bridge":"snowflake demo\nSocksPort 9999"}`}, {"tor", `null`},
	} {
		put(t, filepath.Join(root, executable(tools[sample[0]])), "")
		put(t, filepath.Join(dir, sample[0], "test.json"), sample[1])
		if _, why := prepare(root, dir, sample[0], "test", 11223); why == "" {
			t.Error("accepted invalid", sample[0])
		}
	}
}

func TestReadinessRequiresSocks(t *testing.T) {
	for _, method := range []byte{0, 2, 255} {
		ln, err := net.Listen("tcp4", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		go func() {
			c, e := ln.Accept()
			if e == nil {
				defer c.Close()
				b := make([]byte, 3)
				c.Read(b)
				c.Write([]byte{5, method})
			}
		}()
		ok := socksReady(ln.Addr().(*net.TCPAddr).Port)
		ln.Close()
		if ok != (method == 0) {
			t.Error("wrong handshake result", method)
		}
	}
}

// Run on a Windows runner with the pinned sing-box release. This test never
// requests a destination connection, provisions an account or changes routes.
func TestRealSingBox(t *testing.T) {
	root := os.Getenv("DPLUGIN_TEST_ENGINE_DIR")
	if root == "" {
		t.Skip("requires sing-box")
	}
	dir := t.TempDir()
	put(t, filepath.Join(dir, "sing-box", "demo.json"), `{"type":"socks","server":"127.0.0.1","server_port":19875}`)
	defer stop()
	r := launch(root, func(p int) (plan, string) { return prepare(root, dir, "sing-box", "demo", p) })
	if r["error"] != nil || !running() || !socksReady(port) {
		t.Fatal(r)
	}
	stop()
	if running() {
		t.Fatal("client still running")
	}
}

func TestSingBoxConfiguration(t *testing.T) {
	root := os.Getenv("DPLUGIN_TEST_ENGINE_DIR")
	if root == "" {
		t.Skip("requires sing-box")
	}
	dir := t.TempDir()
	put(t, filepath.Join(dir, "openconnect", "test.json"), `{"server":"https://vpn.example.invalid","username":"demo","password":"demo","dns":"10.1.1.1"}`)
	spec, why := prepare(root, dir, "openconnect", "test", 18453)
	if why != "" {
		t.Fatal(why)
	}
	cmd := exec.Command(filepath.Join(root, executable(spec.binary)), "check", "-c", "stdin")
	cmd.Stdin = bytes.NewReader(spec.input)
	if d, e := cmd.CombinedOutput(); e != nil {
		t.Fatalf("%v %s", e, d)
	}
}
