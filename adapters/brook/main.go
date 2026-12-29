// Standalone Brook client adapter. Credentials are read from stdin, never argv.
package main

import (
	"github.com/txthinking/brook"
	"io"
	"net/netip"
	"os"
	"strings"
)

func main() {
	if len(os.Args) != 2 {
		os.Exit(2)
	}
	addr, err := netip.ParseAddrPort(os.Args[1])
	if err != nil || addr.Addr().String() != "127.0.0.1" || addr.Port() < 1024 {
		os.Exit(2)
	}
	data, err := io.ReadAll(io.LimitReader(os.Stdin, 16385))
	if err != nil || len(data) > 16384 {
		os.Exit(2)
	}
	link := strings.TrimSpace(string(data))
	kind, server, q, err := brook.ParseLink(link)
	if err != nil || !strings.HasPrefix(link, "brook://") || server == "" || q.Get("password") == "" || q.Has("insecure") {
		os.Exit(2)
	}
	switch kind {
	case "server", "wsserver", "wssserver", "quicserver":
	default:
		os.Exit(2)
	}
	for k, values := range q {
		if len(values) != 1 || (k != kind && k != "password" && k != "name") {
			os.Exit(2)
		}
	}
	client, err := brook.NewBrookLink(link)
	if err != nil || client.PrepareSocks5Server(addr.String(), "127.0.0.1", 60, 60) != nil || client.ListenAndServe() != nil {
		os.Exit(1)
	}
}
