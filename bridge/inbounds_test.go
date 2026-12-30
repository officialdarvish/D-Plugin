package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestSanaeiInboundFormats(t *testing.T) {
	raw, e := os.ReadFile("../tests/fixtures/inbounds-synthetic.txt")
	if e != nil {
		t.Fatal(e)
	}
	// Git for Windows may check text fixtures out with CRLF. Model parseSub’s\n\t// line trimming explicitly; do not pass a trailing CR into VMess Base64.\n\trows := strings.Split(strings.TrimSpace(string(raw)), "\n")
	if len(rows) != 17 {
		t.Fatal("expected 17 fixtures")
	}
	core := os.Getenv("DPLUGIN_TEST_XRAY")
	for i, line := range rows {
		out, _ := parse(strings.TrimSpace(line))
		if i == 13 {
			if out != nil {
				t.Fatal("malformed SNI accepted")
			}
			continue
		}
		if out == nil {
			t.Fatalf("fixture %d rejected", i+1)
		}
		if i >= 15 {
			settings := out["settings"].(M)
			if settings["noKernelTun"] != true || len(settings["remoteDNS"].([]string)) != 2 {
				t.Fatal("WireGuard safety settings lost")
			}
		}
		if i >= 7 && i <= 9 && out["streamSettings"].(M)["security"] != "none" {
			t.Fatal("unexpected downgrade")
		}
		if core != "" {
			p := filepath.Join(t.TempDir(), "configuration.json")
			if e := os.WriteFile(p, xrayPlan(out, 29125).input, 0600); e != nil {
				t.Fatal(e)
			}
			cmd := exec.Command(core, "run", "-test", "-c", p)
			if out, e := cmd.CombinedOutput(); e != nil {
				t.Fatalf("fixture %d: Xray rejected (%s): %s", i+1, e, out)
			}
		}
	}
}
