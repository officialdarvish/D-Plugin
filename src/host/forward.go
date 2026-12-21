package main

import (
	"encoding/base64"
	"net"
	"net/url"
	"strconv"
	"strings"
	"unicode/utf8"
)

func decodeLink(s string) (string, bool) {
	data, err := base64.RawStdEncoding.DecodeString(strings.TrimRight(strings.NewReplacer("-", "+", "_", "/").Replace(s), "="))
	return string(data), err == nil && utf8.Valid(data)
}
func badText(s string) bool { return !utf8.ValidString(s) || strings.ContainsAny(s, "\r\n\x00") }
func parseSS(line string) (M, string) {
	raw, _, _ := strings.Cut(line[5:], "#")
	raw, query, _ := strings.Cut(raw, "?")
	if query != "" {
		return nil, ""
	} // SIP003 plugins cannot be substituted with plain SS.
	if !strings.Contains(raw, "@") {
		decoded, ok := decodeLink(raw)
		if !ok {
			return nil, ""
		}
		raw = decoded
	}
	at := strings.LastIndexByte(raw, '@')
	if at < 1 {
		return nil, ""
	}
	creds, server := raw[:at], strings.TrimSuffix(raw[at+1:], "/")
	method, secret, plain := strings.Cut(creds, ":")
	if !plain {
		encoded, err := url.PathUnescape(creds)
		if err != nil {
			return nil, ""
		}
		clear, ok := decodeLink(encoded)
		if !ok {
			return nil, ""
		}
		method, secret, _ = strings.Cut(clear, ":")
	} else {
		var err error
		secret, err = url.PathUnescape(secret)
		if err != nil {
			return nil, ""
		}
	}
	if secret == "" || badText(secret) {
		return nil, ""
	}
	switch method {
	case "aes-128-gcm", "aes-256-gcm", "chacha20-poly1305", "chacha20-ietf-poly1305", "xchacha20-poly1305", "xchacha20-ietf-poly1305":
	case "2022-blake3-aes-128-gcm", "2022-blake3-aes-256-gcm", "2022-blake3-chacha20-poly1305":
		size := 32
		if method == "2022-blake3-aes-128-gcm" {
			size = 16
		}
		for _, key := range strings.Split(secret, ":") {
			b, err := base64.StdEncoding.DecodeString(key)
			if err != nil || len(b) != size {
				return nil, ""
			}
		}
	default:
		return nil, ""
	}
	host, port, err := net.SplitHostPort(server)
	if err != nil || host == "" || badText(host) || strings.ContainsAny(host, " /\\@%") {
		return nil, ""
	}
	p, err := strconv.ParseUint(port, 10, 16)
	if err != nil || p == 0 {
		return nil, ""
	}
	return M{"protocol": "shadowsocks", "settings": M{"address": host, "port": p, "method": method, "password": secret}}, server
}
func parseForward(u *url.URL, q url.Values) (M, string) {
	host, port := u.Hostname(), u.Port()
	if host == "" || badText(host) || strings.ContainsAny(host, " /\\@%") || (u.Path != "" && u.Path != "/") {
		return nil, ""
	}
	p, err := strconv.ParseUint(port, 10, 16)
	if err != nil || p == 0 {
		return nil, ""
	}
	for key, vals := range q {
		if len(vals) != 1 || badText(vals[0]) {
			return nil, ""
		}
		switch key {
		case "sni", "security", "type", "fp", "alpn":
		default:
			return nil, ""
		}
	}
	if first(q.Get("type"), "tcp") != "tcp" {
		return nil, ""
	}
	proto := "socks"
	if u.Scheme == "http" || u.Scheme == "https" {
		proto = "http"
	}
	sec := first(q.Get("security"), "none")
	if u.Scheme == "https" {
		if q.Has("security") && sec != "tls" {
			return nil, ""
		}
		sec = "tls"
	}
	st := M{"network": "tcp", "security": sec}
	if sec == "tls" {
		tls := M{"serverName": first(q.Get("sni"), host)}
		if q.Get("alpn") != "" {
			tls["alpn"] = strings.Split(q.Get("alpn"), ",")
		}
		if q.Get("fp") != "" {
			tls["fingerprint"] = q.Get("fp")
		}
		st["tlsSettings"] = tls
	} else if sec != "none" || q.Has("sni") || q.Has("fp") || q.Has("alpn") {
		return nil, ""
	}
	cfg := M{"address": host, "port": p}
	if u.User != nil {
		user := u.User.Username()
		pass, ok := u.User.Password()
		if !ok || user == "" || pass == "" || badText(user) || badText(pass) || strings.Contains(user, ":") {
			return nil, ""
		}
		if proto == "socks" && (len(user) > 255 || len(pass) > 255) {
			return nil, ""
		}
		cfg["user"] = user
		cfg["pass"] = pass
	}
	return M{"protocol": proto, "settings": cfg, "streamSettings": st}, net.JoinHostPort(host, port)
}
