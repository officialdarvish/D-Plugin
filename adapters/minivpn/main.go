// Standalone experimental minivpn client. The userspace stack owns both
// destination DNS and TCP. It does not create an OS route or a TUN device.
package main

import (
	"context"
	"encoding/binary"
	"io"
	"net"
	"net/netip"
	"os"
	"strconv"
	"time"

	"github.com/ooni/minivpn/pkg/config"
	"github.com/ooni/minivpn/pkg/tunnel"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

func main() {
	if len(os.Args) != 4 {
		os.Exit(2)
	}
	addr, err := netip.ParseAddrPort(os.Args[1])
	if err != nil || addr.Addr().String() != "127.0.0.1" || addr.Port() < 1024 {
		os.Exit(2)
	}
	dns, err := netip.ParseAddr(os.Args[2])
	if err != nil || !dns.Is4() || !dns.IsGlobalUnicast() {
		os.Exit(2)
	}
	opts, err := config.ReadConfigFile(os.Args[3])
	if err != nil {
		os.Exit(2)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	vpn, err := tunnel.Start(ctx, &net.Dialer{}, config.NewConfig(config.WithOpenVPNOptions(opts)))
	if err != nil {
		os.Exit(1)
	}
	defer vpn.Close()
	ip, err := netip.ParseAddr(vpn.LocalAddr().String())
	if err != nil || !ip.Is4() {
		os.Exit(1)
	}
	dev, stack, err := netstack.CreateNetTUN([]netip.Addr{ip}, []netip.Addr{dns}, 1300)
	if err != nil {
		os.Exit(1)
	}
	defer dev.Close()
	ln, err := net.Listen("tcp4", addr.String())
	if err != nil {
		os.Exit(1)
	}
	defer ln.Close()
	go func() {
		defer ln.Close()
		buf := make([]byte, 65535)
		for {
			n, e := vpn.Read(buf)
			if e != nil || n < 1 {
				return
			}
			if _, e = dev.Write([][]byte{buf[:n]}, 0); e != nil {
				return
			}
		}
	}()
	go func() {
		defer ln.Close()
		buf := make([]byte, 65535)
		lengths := []int{0}
		for {
			n, e := dev.Read([][]byte{buf}, lengths, 0)
			if e != nil || n != 1 {
				return
			}
			// minivpn queues the slice for a later write.
			if _, e = vpn.Write(append([]byte(nil), buf[:lengths[0]]...)); e != nil {
				return
			}
		}
	}()
	for {
		c, e := ln.Accept()
		if e != nil {
			return
		}
		go serve(c, stack.DialContext)
	}
}

// SOCKS5 CONNECT only. Never resolve a hostname outside the tunnel.
func serve(c net.Conn, dial func(context.Context, string, string) (net.Conn, error)) {
	defer c.Close()
	c.SetDeadline(time.Now().Add(20 * time.Second))
	var b [256]byte
	read := func(n int) bool { _, e := io.ReadFull(c, b[:n]); return e == nil }
	if !read(2) || b[0] != 5 || b[1] == 0 {
		return
	}
	n := int(b[1])
	if !read(n) {
		return
	}
	ok := false
	for _, m := range b[:n] {
		if m == 0 {
			ok = true
		}
	}
	if !ok {
		c.Write([]byte{5, 255})
		return
	}
	if _, err := c.Write([]byte{5, 0}); err != nil {
		return
	}
	if !read(4) || b[0] != 5 || b[1] != 1 || b[2] != 0 {
		return
	}
	var host string
	switch b[3] {
	case 1:
		if !read(4) {
			return
		}
		host = net.IP(b[:4]).String()
	case 3:
		if !read(1) || b[0] == 0 {
			return
		}
		n = int(b[0])
		if !read(n) {
			return
		}
		host = string(b[:n])
	default:
		c.Write([]byte{5, 8, 0, 1, 0, 0, 0, 0, 0, 0})
		return
	}
	if !read(2) {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	upstream, err := dial(ctx, "tcp4", net.JoinHostPort(host, strconv.Itoa(int(binary.BigEndian.Uint16(b[:2])))))
	if err != nil {
		c.Write([]byte{5, 5, 0, 1, 0, 0, 0, 0, 0, 0})
		return
	}
	defer upstream.Close()
	if _, err = c.Write([]byte{5, 0, 0, 1, 0, 0, 0, 0, 0, 0}); err != nil {
		return
	}
	c.SetDeadline(time.Time{})
	go func() { io.Copy(upstream, c); upstream.Close() }()
	io.Copy(c, upstream)
}
