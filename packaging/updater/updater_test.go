package main

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func workspace(t *testing.T) *os.Root {
	t.Helper()
	fs, err := os.OpenRoot(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { fs.Close() })
	if err = fs.Mkdir(".updates", 0700); err != nil {
		t.Fatal(err)
	}
	return fs
}
func must(t *testing.T, e error) {
	t.Helper()
	if e != nil {
		t.Fatal(e)
	}
}
func expect(t *testing.T, fs *os.Root, p, want string) {
	t.Helper()
	b, err := get(fs, p)
	if err != nil || string(b) != want {
		t.Fatalf("unexpected %s (%v)", p, err)
	}
}
func TestReleaseSelection(t *testing.T) {
	makeItem := func(v string) release {
		return release{Tag: "v" + v, Assets: []asset{
			{Name: candidate{Version: v}.filename(), Digest: "sha256:" + strings.Repeat("a", 64), Size: 100, State: "uploaded"},
			{Name: bundleName, Size: 20, State: "uploaded"},
		}}
	}
	items := []release{makeItem("1.2.9"), makeItem("1.10.0"), makeItem("2.0.0"), makeItem("1.11.0")}
	items[2].Draft = true
	items[3].Prerelease = true
	for _, tc := range []struct {
		v    string
		beta bool
		want string
	}{{"1.3.0", false, "1.10.0"}, {"1.3.0", true, "1.11.0"}, {"1.11.0", true, ""}, {"1.10.0", false, ""}} {
		c, e := choose(items, tc.v, tc.beta)
		if e != nil || c.Version != tc.want {
			t.Fatal(tc, c, e)
		}
	}
	for _, v := range []string{"1.0.65536", "1.2.0-rc", "1.01.0", "1.2.3/..", "v1.0.0"} {
		if number(v) != -1 {
			t.Fatal(v)
		}
	}
	items[1].Assets = items[1].Assets[:1]
	if _, e := choose(items, "1.3.0", false); e == nil {
		t.Fatal("unsigned release")
	}
}
func TestUnsafeInput(t *testing.T) {
	for _, p := range []string{"../bad", "SelectRoute/../file", "SelectRoute/NUL.txt", "engine/evil.exe", "SelectRoute/aa:Zone.Identifier", "SelectRoute/test.", "SelectRoute//x", "docs/COM1", "docs/dir\\name", ".updates/state.json", "C:/tmp/file", "com.selectroute.engine.json"} {
		if validPath(p) {
			t.Fatal(p)
		}
	}
	var buf bytes.Buffer
	binary.Write(&buf, binary.LittleEndian, uint32(5000))
	if _, e := readMessage(&buf); e == nil {
		t.Fatal("oversized message")
	}
	if _, e := version([]byte(`{"name":"D Plugin","version":"1.4.0","manifest_version":3,"key":"YWJjZA=="}`)); e == nil {
		t.Fatal("foreign extension")
	}
	c := candidate{Version: "1.3.0", digest: strings.Repeat("a", 64)}
	if c.verify([]byte("{}")) == nil {
		t.Fatal("invalid attestation")
	}
}
func TestCommitUndoAndRecovery(t *testing.T) {
	fs := workspace(t)
	var s state
	const name = "SelectRoute/index.html"
	must(t, atomic(fs, name, []byte("before")))
	must(t, atomic(fs, "engine/custom.exe", []byte("keep")))
	must(t, atomic(fs, "com.selectroute.engine.json", []byte("keep")))
	must(t, commit(fs, &s, files{name: []byte("after"), "docs/new.md": []byte("new")}, "1.3.0", false))
	expect(t, fs, name, "after")
	old, e := readBackup(fs, s.Backup)
	must(t, e)
	must(t, commit(fs, &s, old, "1.4.0", true))
	expect(t, fs, name, "before")
	if _, e := fs.Stat("docs/new.md"); !os.IsNotExist(e) {
		t.Fatal("leftover")
	}
	s.Pending, e = backup(fs, files{name: []byte("before")})
	must(t, e)
	must(t, save(fs, journal, s))
	must(t, atomic(fs, name, []byte("interrupted")))
	disk, e := loadState(fs)
	must(t, e)
	must(t, recoverPending(fs, &disk))
	expect(t, fs, name, "before")
	expect(t, fs, "engine/custom.exe", "keep")
	expect(t, fs, "com.selectroute.engine.json", "keep")
	if commit(fs, &disk, files{bootstrap: []byte("foreign")}, "1.3.0", false) == nil {
		t.Fatal("launcher overwritten")
	}
}
func TestAutomaticRecoveryAfterFailedWrite(t *testing.T) {
	fs := workspace(t)
	var s state
	must(t, atomic(fs, "NOTICE.md", []byte("original")))
	// A path that is both a file and a parent forces a mid-transaction failure.
	err := commit(fs, &s, files{"NOTICE.md": []byte("changed"), "docs/x": []byte("x"), "docs/x/y": []byte("y")}, "1.3.0", false)
	if err == nil {
		t.Fatal("expected failure")
	}
	expect(t, fs, "NOTICE.md", "original")
	if s.Pending != "" {
		t.Fatal("not recovered")
	}
}
func TestClientVerification(t *testing.T) {
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	f, e := w.Create("x")
	must(t, e)
	f.Write([]byte("MZhello"))
	must(t, w.Close())
	item := pin{Files: map[string]string{"x": "mieru.exe"}}
	if _, e = extractClient(item, b.Bytes()); e == nil {
		t.Fatal("unsigned client")
	}
	item.SHA256 = sum(b.Bytes())
	files, e := extractClient(item, b.Bytes())
	must(t, e)
	if string(files["engine/mieru.exe"]) != "MZhello" {
		t.Fatal("wrong client")
	}
}
func TestLockAndTamperedBackup(t *testing.T) {
	fs := workspace(t)
	a, e := fs.OpenFile(".updates/lock", os.O_CREATE|os.O_RDWR, 0600)
	must(t, e)
	defer a.Close()
	must(t, lock(a))
	b, e := fs.OpenFile(".updates/lock", os.O_RDWR, 0600)
	must(t, e)
	defer b.Close()
	if lock(b) == nil {
		t.Fatal("concurrent write allowed")
	}
	key, e := backup(fs, files{"README.md": []byte("old")})
	must(t, e)
	must(t, atomic(fs, ".updates/"+key+"/README.md", []byte("tampered")))
	if _, e = readBackup(fs, key); e == nil {
		t.Fatal("tampered backup")
	}
}

// In CI run against the exact release archive and the newly signed bundle,
// before GitHub creates a tag. Outside CI the unpacked package can be tested
// independently of signing by passing just DPLUGIN_PACKAGE.
func TestPackagedUpgrade(t *testing.T) {
	archive := os.Getenv("DPLUGIN_PACKAGE")
	if archive == "" {
		t.Skip("no package")
	}
	data, e := os.ReadFile(archive)
	must(t, e)
	ver := strings.TrimSuffix(strings.TrimPrefix(filepath.Base(archive), "D-Plugin-"), "-Portable-Windows-x64.zip")
	c := candidate{Version: ver, Size: int64(len(data)), digest: sum(data)}
	set, e := unpack(bytes.NewReader(data), c.Size, ver)
	must(t, e)
	fs := workspace(t)
	var m map[string]any
	must(t, json.Unmarshal(set[manifestPath], &m))
	m["version"] = "1.2.0"
	old, e := json.Marshal(m)
	must(t, e)
	must(t, atomic(fs, manifestPath, old))
	must(t, atomic(fs, bootstrap, set[bootstrap]))
	must(t, atomic(fs, "engine/custom.exe", []byte("unchanged")))
	must(t, atomic(fs, ".updates/package.zip", data))
	if proof := os.Getenv("DPLUGIN_PROOF"); proof != "" {
		b, e := os.ReadFile(proof)
		must(t, e)
		must(t, c.verify(b))
		bad := c
		bad.digest = sum([]byte("tampered"))
		if bad.verify(b) == nil {
			t.Fatal("accepted altered digest")
		}
		bad = c
		bad.Version = "9.9.9"
		if bad.verify(b) == nil {
			t.Fatal("accepted different file name")
		}
		must(t, save(fs, ".updates/proof.json", offlineProof{c, c.digest, b}))
		must(t, run(fs, request{Action: "install", Version: "1.2.0", Target: ver}, message{}))
	} else {
		must(t, c.install(fs, &state{}, "1.2.0"))
	}
	expect(t, fs, manifestPath, string(set[manifestPath]))
	must(t, run(fs, request{Action: "rollback", Version: ver}, message{}))
	expect(t, fs, manifestPath, string(old))
	expect(t, fs, "engine/custom.exe", "unchanged")
	t.Log(fmt.Sprintf("Verified Portable %s install and rollback", ver))
}
