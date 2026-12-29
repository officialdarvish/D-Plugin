package main

import (
	"os/exec"
	"syscall"
)

func hide(c *exec.Cmd) {
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}

// Windows RAS exposes an active SSTP connection as IF_TYPE_PPP (23).
func isPPP(index int) bool {
	row := syscall.MibIfRow{Index: uint32(index)}
	return syscall.GetIfEntry(&row) == nil && row.Type == 23
}
