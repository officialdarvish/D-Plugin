package main

import (
	"encoding/base64"
	"net"
	"net/netip"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

var hostnameLabel = regexp.MustCompile("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")

func validServerName(v string) bool {
	if v == "" {
		return true
	}
	if net.ParseIP(strings.Trim(v, "[]")) != nil {
		return true
	}
	if len(v) > 253 {
		return false
	}
	for _, l := range strings.Split(strings.TrimSuffix(v, "."), ".") {
		if !hostnameLabel.MatchString(l) {
			return false
		}
	}
	return true
}

func validWGKey(v string) bool {
	b, e := base64.StdEncoding.Strict().DecodeString(v)
	if e != nil || len(b) != 32 || base64.StdEncoding.EncodeToString(b) != v {
		return false
	}
	for _, x := range b {
		if x != 0 {
			return true
		}
	}
	return false
}

// Only the fields of the supported Sanaei share format are accepted.
// Remote DNS is sent through the userspace WireGuard tunnel by Xray 26.11.9.
func parseWireGuard(u *url.URL, q url.Values) (M, string) {
	if u.User == nil || !validWGKey(u.User.Username()) || !validWGKey(q.Get("publickey")) {
		return nil, ""
	}
	if _, ok := u.User.Password(); ok {
		return nil, ""
	}
	addr, port := u.Hostname(), u.Port()
	p, err := strconv.Atoi(port)
	if addr == "" || !validServerName(addr) || err != nil || p < 1 || p > 65535 || (u.Path != "" && u.Path != "/") {
		return nil, ""
	}
	for k, v := range q {
		if len(v) != 1 || badText(v[0]) || !allow(k, "publickey", "address", "mtu", "dns") {
			return nil, ""
		}
	}
	addresses := strings.Split(q.Get("address"), ",")
	if len(addresses) > 4 {
		return nil, ""
	}
	v4, v6 := false, false
	for i, a := range addresses {
		a = strings.TrimSpace(a)
		pr, e := netip.ParsePrefix(a)
		if e != nil || pr.Addr().Is4In6() {
			return nil, ""
		}
		if pr.Addr().Is4() {
			v4 = true
		} else {
			v6 = true
		}
		addresses[i] = a
	}
	dns := strings.Split(q.Get("dns"), ",")
	if len(dns) > 4 {
		return nil, ""
	}
	for i, a := range dns {
		a = strings.TrimSpace(a)
		ip, e := netip.ParseAddr(a)
		if e != nil || ip.Zone() != "" || ip.Is4In6() || (ip.Is4() && !v4) || (ip.Is6() && !v6) {
			return nil, ""
		}
		dns[i] = a
	}
	mtu, e := strconv.Atoi(first(q.Get("mtu"), "1420"))
	if e != nil || mtu < 576 || mtu > 1500 || (v6 && mtu < 1280) {
		return nil, ""
	}
	allowed := []string{}
	if v4 {
		allowed = append(allowed, "0.0.0.0/0")
	}
	if v6 {
		allowed = append(allowed, "::/0")
	}
	endpoint := net.JoinHostPort(addr, port)
	return M{"protocol": "wireguard", "settings": M{"secretKey": u.User.Username(), "address": addresses, "mtu": mtu, "noKernelTun": true, "remoteDNS": dns, "peers": []M{{"publicKey": q.Get("publickey"), "endpoint": endpoint, "allowedIPs": allowed, "keepAlive": 25}}}}, endpoint
}
