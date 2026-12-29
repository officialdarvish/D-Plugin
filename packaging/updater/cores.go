package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/officialdarvish/D-Plugin/packaging"
)

type pin struct {
	URL, SHA256 string
	Files       map[string]string
}

var catalog map[string]pin

func init() {
	if json.Unmarshal(packaging.Catalog, &catalog) != nil {
		panic("catalog")
	}
}
func corePath(name string) bool {
	for _, item := range catalog {
		for _, dst := range item.Files {
			if "engine/"+dst == name {
				return true
			}
		}
	}
	return false
}
func installed(fs *os.Root) []string {
	names := []string{}
	for name, item := range catalog {
		for _, dst := range item.Files {
			if strings.HasSuffix(dst, ".exe") {
				if st, e := fs.Lstat("engine/" + dst); e == nil && st.Mode().IsRegular() {
					names = append(names, name)
				}
			}
		}
	}
	sort.Strings(names)
	return names
}
func extractClient(item pin, b []byte) (files, error) {
	if sum(b) != item.SHA256 {
		return nil, errTrust
	}
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, errPackage
	}
	out := files{}
	for src, dst := range item.Files {
		f, e := z.Open(src)
		if e != nil {
			return nil, errPackage
		}
		data, e := io.ReadAll(io.LimitReader(f, maxPackage+1))
		f.Close()
		if e != nil || len(data) > maxPackage || !bytes.HasPrefix(data, []byte("MZ")) {
			return nil, errPackage
		}
		out["engine/"+dst] = data
	}
	return out, nil
}
func refreshClient(fs *os.Root, s *state, name string) error {
	item, ok := catalog[name]
	if !ok || !strings.HasPrefix(item.URL, "https://github.com/") {
		return errPackage
	}
	for _, dst := range item.Files {
		info, err := fs.Lstat("engine/" + dst)
		if err != nil || !info.Mode().IsRegular() {
			return errPackage
		}
	}
	r, err := fetch(item.URL, 5*time.Minute)
	if err != nil {
		return err
	}
	defer r.Close()
	b, err := io.ReadAll(io.LimitReader(r, maxPackage+1))
	if err != nil || len(b) > maxPackage {
		return errNetwork
	}
	set, err := extractClient(item, b)
	if err != nil {
		return err
	}
	return commit(fs, s, set, "core/"+name, false)
}
