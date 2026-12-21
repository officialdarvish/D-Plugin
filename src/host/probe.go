package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptrace"
	"net/url"
	"time"
)

const probeMode = "proxy-head-keepalive"
const probeTarget = "https://example.com/"

// Always use the local core, even in selected-sites mode. A fresh transport per
// measurement prevents pooled connections to a previously selected server.
func probeTransport(p int) *http.Transport {
	proxy := &url.URL{Scheme: "socks5", Host: fmt.Sprintf("127.0.0.1:%d", p)}
	return &http.Transport{
		Proxy:           http.ProxyURL(proxy),
		MaxConnsPerHost: 1, MaxIdleConnsPerHost: 1, IdleConnTimeout: 15 * time.Second,
		TLSHandshakeTimeout: 7 * time.Second, ResponseHeaderTimeout: 7 * time.Second,
		DisableKeepAlives: false, DisableCompression: true,
	}
}

func warmHead(t *http.Transport, target string) (int64, error) {
	defer t.CloseIdleConnections()
	ctx, cancel := context.WithTimeout(context.Background(), 14*time.Second)
	defer cancel()
	var first net.Conn
	for pass := 0; pass < 2; pass++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodHead, target, nil)
		if err != nil {
			return 0, err
		}
		var conn net.Conn
		var reused bool
		trace := &httptrace.ClientTrace{GotConn: func(info httptrace.GotConnInfo) {
			conn = info.Conn
			reused = info.Reused
		}}
		req = req.WithContext(httptrace.WithClientTrace(req.Context(), trace))
		// RoundTrip does not follow redirects. Exclude the first handshake from timing.
		before := time.Now()
		res, err := t.RoundTrip(req)
		elapsed := time.Since(before)
		if err != nil {
			return 0, err
		}
		res.Body.Close()
		if res.TLS == nil || conn == nil || res.StatusCode < 200 || res.StatusCode >= 300 {
			return 0, fmt.Errorf("invalid HTTPS response")
		}
		if pass == 0 {
			if res.Close {
				return 0, fmt.Errorf("keepalive unavailable")
			}
			first = conn
			continue
		}
		if !reused || conn != first {
			return 0, fmt.Errorf("TLS session not reused")
		}
		return (elapsed.Nanoseconds() + 999999) / 1000000, nil
	}
	return 0, fmt.Errorf("no sample")
}

func probe() M {
	if !running() {
		return M{"error": "stopped"}
	}
	ms, err := warmHead(probeTransport(port), probeTarget)
	if err != nil {
		return M{"error": "probe"}
	}
	if !running() {
		return M{"error": "stopped"}
	}
	return M{"ms": ms, "port": port, "mode": probeMode}
}

// The native host handles messages serially. Only launch a temporary core
// when disconnected. Never replace the active tunnel for a list measurement.
func ping(lines []string) M {
	if running() {
		return M{"error": "busy"}
	}
	if len(lines) != 1 {
		return M{"error": "limit"}
	}
	defer stop()
	if r := start(lines[0]); r["error"] != nil {
		return r
	}
	return probe()
}
