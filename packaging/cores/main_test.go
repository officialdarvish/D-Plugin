package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestInstaller(t *testing.T) {
	dir := t.TempDir()
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	f, _ := w.Create("sub/client.exe")
	f.Write([]byte("MZdemo"))
	w.Close()
	e := entry{Files: map[string]string{"sub/client.exe": "client.exe"}}
	if install(dir, e, bytes.NewReader(b.Bytes())) == nil {
		t.Fatal("unverified archive accepted")
	}
	e.SHA256 = fmt.Sprintf("%x", sha256.Sum256(b.Bytes()))
	if err := install(dir, e, bytes.NewReader(b.Bytes())); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(dir, "client.exe"), []byte("existing"), 0600)
	if install(dir, e, bytes.NewReader(b.Bytes())) == nil {
		t.Fatal("overwritten")
	}
}
func TestDownloads(t *testing.T) {
	var list map[string]entry
	if err := json.Unmarshal(manifest, &list); err != nil || len(list) != 7 {
		t.Fatal(err)
	}
	for name, item := range list {
		if len(item.SHA256) != 64 || len(item.Files) == 0 {
			t.Fatal(name)
		}
		if dir := os.Getenv("DPLUGIN_TEST_ARCHIVES"); dir != "" {
			f, e := os.Open(filepath.Join(dir, name+".zip"))
			if e != nil {
				t.Fatal(e)
			}
			e = install(t.TempDir(), item, f)
			f.Close()
			if e != nil {
				t.Fatal(name, e)
			}
		}
	}
}
