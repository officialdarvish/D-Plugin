package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

//go:embed engine/xray.exe engine/SelectRouteHost.exe engine/LICENSE README-FA.txt
var assets embed.FS

const registry = `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.selectroute.engine`

var itemID string
var origin string

func validID(s string) bool {
	if len(s) != 32 {
		return false
	}
	for _, r := range s {
		if r < 'a' || r > 'p' {
			return false
		}
	}
	return true
}

func box(msg string, flags uintptr) uintptr {
	t, _ := syscall.UTF16PtrFromString("SelectRoute Bridge 1.5.0")
	m, _ := syscall.UTF16PtrFromString(msg)
	r, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), flags)
	return r
}
func reg(args ...string) error {
	c := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "reg.exe"), args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c.Run()
}
func install(root string) error {
	err := fs.WalkDir(assets, ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		target := filepath.Join(root, filepath.FromSlash(path))
		if d.IsDir() {
			return os.MkdirAll(target, 0700)
		}
		b, e := assets.ReadFile(path)
		if e != nil {
			return e
		}
		return os.WriteFile(target, b, 0600)
	})
	if err != nil {
		return err
	}
	manifest := map[string]any{"name": "com.selectroute.engine", "description": "SelectRoute Xray host", "path": filepath.Join(root, "engine", "SelectRouteHost.exe"), "type": "stdio", "allowed_origins": []string{origin}}
	b, _ := json.MarshalIndent(manifest, "", "  ")
	file := filepath.Join(root, "com.selectroute.engine.json")
	if e := os.WriteFile(file, b, 0600); e != nil {
		return e
	}
	return reg("add", registry, "/ve", "/t", "REG_SZ", "/d", file, "/f")
}
func main() {
	dir := os.Getenv("LOCALAPPDATA")
	if !filepath.IsAbs(dir) {
		box("LOCALAPPDATA is unavailable", 16)
		return
	}
	root := filepath.Join(dir, "SelectRoute")
	uninstall := len(os.Args) > 1 && strings.EqualFold(os.Args[1], "/uninstall")
	if uninstall {
		if box("Remove SelectRoute files and its Chrome registration? Disconnect and remove the extension first.", 4|32) != 6 {
			return
		}
		if reg("delete", registry, "/f") != nil && reg("query", registry) == nil {
			box("Could not remove registration.", 16)
			return
		}
		var failed bool
		fs.WalkDir(assets, ".", func(p string, d fs.DirEntry, e error) error {
			if e == nil && !d.IsDir() {
				if err := os.Remove(filepath.Join(root, filepath.FromSlash(p))); err != nil && !os.IsNotExist(err) {
					failed = true
				}
			}
			return nil
		})
		os.Remove(filepath.Join(root, "com.selectroute.engine.json"))
		os.Remove(filepath.Join(root, "engine"))

		os.Remove(root)
		if failed {
			box("Close Chrome and repeat removal.", 16)
		} else {
			box("SelectRoute removed.", 64)
		}
		return
	}
	if itemID == "" {
		self, err := os.Executable()
		if err != nil {
			return
		}
		data, err := os.ReadFile(filepath.Join(filepath.Dir(self), "store-id.txt"))
		if err == nil {
			itemID = strings.TrimSpace(strings.TrimPrefix(string(data), "\ufeff"))
		}
	}
	if !validID(itemID) {
		box("No valid Chrome Web Store ID. The publisher must supply store-id.txt next to Setup.exe or build with the assigned ID.", 16)
		return
	}
	origin = "chrome-extension://" + itemID + "/"
	if box("Install SelectRoute Bridge and Xray for this Windows user?\nAllow only Chrome extension ID: "+itemID+"\nConfirm this matches your installed extension before continuing.\n\n"+root+"\n\nClose Chrome before updating. No system proxy changes.", 4|32) != 6 {
		return
	}
	if err := install(root); err != nil {
		box(fmt.Sprintf("Setup failed. Close Chrome and try again.\n%v", err), 16)
		return
	}
	exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), root).Start()
	box("Bridge installed. Open SelectRoute in Chrome and use the Windows bridge test. This installer does not install the extension.", 64)
}
