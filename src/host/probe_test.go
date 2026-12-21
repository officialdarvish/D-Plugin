package main

import (
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

// Local SOCKS5 relay accepts only the test destination.
func relay(c net.Conn, target string) {
	defer c.Close()
	c.SetDeadline(time.Now().Add(5 * time.Second))
	var b [260]byte
	read := func(n int) bool { _, err := io.ReadFull(c, b[:n]); return err == nil }
	if !read(2) || b[0] != 5 || !read(int(b[1])) {
		return
	}
	c.Write([]byte{5, 0})
	if !read(4) || b[0] != 5 || b[1] != 1 || b[3] != 1 || !read(6) {
		return
	}
	if fmt.Sprintf("%s:%d", net.IP(b[:4]), binary.BigEndian.Uint16(b[4:6])) != target {
		return
	}
	d, e := net.DialTimeout("tcp", target, time.Second)
	if e != nil {
		return
	}
	defer d.Close()
	c.Write([]byte{5, 0, 0, 1, 127, 0, 0, 1, 0, 1})
	go io.Copy(d, c)
	io.Copy(c, d)
}
func TestProxyHEAD(t *testing.T) {
	for _, mode := range []string{"success", "close", "redirect", "failure", "blocked"} {
		t.Run(mode, func(t *testing.T) {
			var hits, dials atomic.Int32
			srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != "HEAD" {
					t.Error("wrong method")
				}
				n := hits.Add(1)
				if mode == "close" {
					w.Header().Set("Connection", "close")
				}
				if mode == "redirect" {
					w.WriteHeader(302)
					return
				}
				if mode == "failure" && n == 2 {
					w.WriteHeader(503)
					return
				}
				if n == 1 {
					time.Sleep(240 * time.Millisecond)
				} else {
					time.Sleep(35 * time.Millisecond)
				}
				w.WriteHeader(204)
			}))
			defer srv.Close()
			l, e := net.Listen("tcp4", "127.0.0.1:0")
			if e != nil {
				t.Fatal(e)
			}
			defer l.Close()
			go func() {
				for {
					c, e := l.Accept()
					if e != nil {
						return
					}
					dials.Add(1)
					if mode == "blocked" {
						c.Close()
						continue
					}
					go relay(c, srv.Listener.Addr().String())
				}
			}()
			tr := probeTransport(l.Addr().(*net.TCPAddr).Port)
			tr.TLSClientConfig = srv.Client().Transport.(*http.Transport).TLSClientConfig.Clone()
			ms, err := warmHead(tr, srv.URL)
			t.Logf("HEAD=%d SOCKS=%d measured=%d ms", hits.Load(), dials.Load(), ms)
			if mode == "success" {
				if err != nil || ms < 35 || ms >= 240 || hits.Load() != 2 || dials.Load() != 1 {
					t.Fatal("warm measurement failed", err)
				}
			} else if err == nil || ms != 0 {
				t.Fatal("accepted invalid probe")
			}
			if mode == "blocked" && hits.Load() != 0 {
				t.Fatal("direct fallback")
			}
		})
	}
}
