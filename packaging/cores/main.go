// Download optional Windows clients directly from pinned upstream releases.
// Run explicitly by the owner. Never launched by Chrome or the native host.
package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

//go:embed downloads.json
var manifest []byte

type entry struct {
	URL    string
	SHA256 string
	Files  map[string]string
}

const limit = 128 << 20

func install(dir string, item entry, r io.Reader) error {
	data, e := io.ReadAll(io.LimitReader(r, limit+1))
	if e != nil || len(data) > limit || fmt.Sprintf("%x", sha256.Sum256(data)) != item.SHA256 {
		return fmt.Errorf("archive checksum mismatch")
	}
	z, e := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if e != nil {
		return e
	}
	files := map[string][]byte{}
	for source, target := range item.Files {
		if filepath.Base(target) != target || !filepath.IsLocal(target) {
			return os.ErrInvalid
		}
		stream, e := z.Open(source)
		if e != nil {
			return e
		}
		b, e := io.ReadAll(io.LimitReader(stream, limit+1))
		stream.Close()
		if e != nil || len(b) > limit || len(b) < 2 || string(b[:2]) != "MZ" {
			return fmt.Errorf("invalid Windows binary %s", source)
		}
		path := filepath.Join(dir, target)
		if old, err := os.ReadFile(path); err == nil {
			if !bytes.Equal(b, old) {
				return fmt.Errorf("back up and remove existing %s before updating", target)
			}
			continue
		} else if !os.IsNotExist(err) {
			return err
		}
		files[path] = b
	}
	for path, b := range files {
		f, e := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0700)
		if e != nil {
			return e
		}
		_, e = f.Write(b)
		closeErr := f.Close()
		if e != nil || closeErr != nil {
			os.Remove(path)
			return fmt.Errorf("write failed for %s", filepath.Base(path))
		}
	}
	return nil
}
func download(dir string, item entry) error {
	client := &http.Client{Timeout: 4 * time.Minute}
	res, e := client.Get(item.URL)
	if e != nil {
		return fmt.Errorf("download failed")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("HTTP %d", res.StatusCode)
	}
	return install(dir, item, res.Body)
}
func main() {
	exe, e := os.Executable()
	if e != nil {
		os.Exit(1)
	}
	dir := filepath.Join(filepath.Dir(exe), "engine")
	if st, err := os.Stat(dir); err != nil || !st.IsDir() {
		fmt.Println("Run from the Portable directory.")
		os.Exit(1)
	}
	var list map[string]entry
	if json.Unmarshal(manifest, &list) != nil {
		os.Exit(1)
	}
	keys := []string{}
	for k := range list {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	args := os.Args[1:]
	reader := bufio.NewReader(os.Stdin)
	interactive := len(args) == 0
	if interactive {
		fmt.Println("D Plugin - optional Windows clients. Downloads directly from GitHub.")
		for _, k := range keys {
			fmt.Println(k, list[k].URL)
		}
		fmt.Print("Enter names separated by spaces, all, or Enter to cancel: ")
		line, _ := reader.ReadString('\n')
		args = strings.Fields(line)
	}
	if len(args) == 1 && args[0] == "all" {
		args = keys
	}
	failed := false
	for _, k := range args {
		item, ok := list[k]
		if !ok {
			fmt.Println("Unknown core:", k)
			failed = true
			continue
		}
		fmt.Println("Downloading", k)
		if e := download(dir, item); e != nil {
			fmt.Println(k, e)
			failed = true
			continue
		}
		fmt.Println("Verified and installed", k)
	}
	if interactive && len(args) > 0 {
		fmt.Print("Press Enter to close.")
		reader.ReadString('\n')
	}
	if failed {
		os.Exit(1)
	}
}
