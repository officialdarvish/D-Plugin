package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

const extensionID = "nfobdlmgipabklijkgafggfcjlkpaffg"
const manifestPath = "SelectRoute/manifest.json"
const inventory = "SHA256SUMS.txt"
const bootstrap = "DPluginUpdater.exe"
const worker = "engine/DPluginUpdateWorker.exe"
const journal = ".updates/state.json"

var errRecovery = errors.New("recovery")
var errLocked = errors.New("locked")
var validPart = regexp.MustCompile("^[A-Za-z0-9_-][A-Za-z0-9_.-]*$")
var backupName = regexp.MustCompile("^[a-f0-9]{24}$")

func validPath(p string) bool {
	if len(p) > 180 || !filepath.IsLocal(p) || path.Clean(p) != p {
		return false
	}
	for _, part := range strings.Split(p, "/") {
		if !validPart.MatchString(part) || strings.HasSuffix(part, ".") {
			return false
		}
		base, _, _ := strings.Cut(strings.ToUpper(part), ".")
		if base == "CON" || base == "PRN" || base == "AUX" || base == "NUL" || len(base) == 4 && (strings.HasPrefix(base, "COM") || strings.HasPrefix(base, "LPT")) && base[3] >= '0' && base[3] <= '9' {
			return false
		}
	}
	switch p {
	case inventory, bootstrap, worker, "DPluginCores.exe", "Setup-Portable.cmd", "Remove-Portable.cmd", "Restore-Bridge-1.6.cmd", "engine/SelectRouteHost.exe", "engine/SelectRouteHost18.exe", "engine/xray.exe", "engine/LICENSE", "README.md", "README_FA.md", "README-FA.txt", "NOTICE.md", "GO-LICENSE.txt", "THIRD-PARTY.txt":
		return true
	}
	return strings.HasPrefix(p, "SelectRoute/") || strings.HasPrefix(p, "docs/")
}

func version(b []byte) (string, error) {
	var m struct {
		Key, Version, Name string
		Manifest           int `json:"manifest_version"`
	}
	if json.Unmarshal(b, &m) != nil || m.Name != "D Plugin" || m.Manifest != 3 || number(m.Version) <= 0 {
		return "", errPackage
	}
	raw, err := base64.StdEncoding.DecodeString(m.Key)
	if err != nil {
		return "", errPackage
	}
	hash := sha256.Sum256(raw)
	for i, c := range []byte(extensionID) {
		n := hash[i/2]
		if i%2 == 0 {
			n >>= 4
		}
		if 'a'+n%16 != c {
			return "", errPackage
		}
	}
	return m.Version, nil
}

type files map[string][]byte

func unpack(r io.ReaderAt, size int64, want string) (files, error) {
	const prefix = "SelectRoute-Portable/"
	z, err := zip.NewReader(r, size)
	if err != nil || len(z.File) > 512 {
		return nil, errPackage
	}
	remain := int64(220 << 20)
	set := files{}
	keys := map[string]bool{}
	for _, f := range z.File {
		p, ok := strings.CutPrefix(f.Name, prefix)
		k := strings.ToLower(p)
		if !ok || !validPath(p) || keys[k] || !f.Mode().IsRegular() || f.UncompressedSize64 > uint64(remain) {
			return nil, errPackage
		}
		keys[k] = true
		in, err := f.Open()
		if err != nil {
			return nil, errPackage
		}
		b, err := io.ReadAll(io.LimitReader(in, int64(f.UncompressedSize64)+1))
		in.Close()
		if err != nil || len(b) != int(f.UncompressedSize64) {
			return nil, errPackage
		}
		remain -= int64(len(b))
		set[p] = b
	}
	for _, p := range []string{bootstrap, worker, "engine/xray.exe", "engine/SelectRouteHost18.exe", "DPluginCores.exe", "SelectRoute/index.html", "SelectRoute/updates.js", "SelectRoute/subscriptions.js", "Setup-Portable.cmd"} {
		if len(set[p]) == 0 {
			return nil, errPackage
		}
	}
	v, err := version(set[manifestPath])
	if err != nil || v != want {
		return nil, errPackage
	}
	listed := map[string]bool{}
	for _, line := range strings.Split(strings.TrimSpace(string(set[inventory])), "\n") {
		digest, p, ok := strings.Cut(line, "  ")
		b, exists := set[p]
		if !ok || !exists || listed[p] || p == inventory || sum(b) != digest {
			return nil, errPackage
		}
		listed[p] = true
	}
	if len(listed) != len(set)-1 {
		return nil, errPackage
	}
	return set, nil
}

// The state file is the commit point. While Pending is set, every previous
// version of a managed file is recoverable, even across a process restart.
type state struct {
	Pending, Backup, Previous, CoreBackup, CoreName string
}
type record map[string]string

func loadState(fs *os.Root) (state, error) {
	var s state
	b, err := fs.ReadFile(journal)
	if os.IsNotExist(err) {
		return s, nil
	}
	if err != nil || json.Unmarshal(b, &s) != nil ||
		s.Pending != "" && !backupName.MatchString(s.Pending) || s.Backup != "" && !backupName.MatchString(s.Backup) || s.CoreBackup != "" && !backupName.MatchString(s.CoreBackup) {
		return s, errRecovery
	}
	return s, nil
}
func atomic(fs *os.Root, name string, b []byte) error {
	if err := fs.MkdirAll(path.Dir(name), 0700); err != nil {
		return err
	}
	const tmp = ".updates/write.tmp"
	fs.Remove(tmp)
	out, err := fs.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if err != nil {
		return err
	}
	defer fs.Remove(tmp)
	_, err = out.Write(b)
	if err == nil {
		err = out.Sync()
	}
	closeErr := out.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return fs.Rename(tmp, name)
}
func save(fs *os.Root, name string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return atomic(fs, name, b)
}
func get(fs *os.Root, name string) ([]byte, error) {
	info, err := fs.Lstat(name)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxPackage {
		return nil, errPackage
	}
	return fs.ReadFile(name)
}
func digest(b []byte) string {
	if b == nil {
		return ""
	}
	return sum(b)
}
func backup(fs *os.Root, changed files) (string, error) {
	var id [12]byte
	if _, err := rand.Read(id[:]); err != nil {
		return "", err
	}
	key := fmt.Sprintf("%x", id)
	dir := ".updates/" + key
	if err := fs.Mkdir(dir, 0700); err != nil {
		return "", err
	}
	r := record{}
	for name, b := range changed {
		r[name] = digest(b)
		if b != nil {
			if err := atomic(fs, dir+"/"+name, b); err != nil {
				fs.RemoveAll(dir)
				return "", err
			}
		}
	}
	if err := save(fs, dir+"/index.json", r); err != nil {
		fs.RemoveAll(dir)
		return "", err
	}
	return key, nil
}
func readBackup(fs *os.Root, key string) (files, error) {
	if !backupName.MatchString(key) {
		return nil, errRecovery
	}
	dir := ".updates/" + key + "/"
	data, err := get(fs, dir+"index.json")
	var r record
	if err != nil || json.Unmarshal(data, &r) != nil || len(r) == 0 || len(r) > 1024 {
		return nil, errRecovery
	}
	old := files{}
	for p, h := range r {
		if !managed(p) || p == bootstrap {
			return nil, errRecovery
		}
		b, err := get(fs, dir+p)
		if err != nil || digest(b) != h {
			return nil, errRecovery
		}
		old[p] = b
	}
	return old, nil
}
func managed(p string) bool { return validPath(p) || corePath(p) }
func apply(fs *os.Root, set files) error {
	names := make([]string, 0, len(set))
	for name := range set {
		if name != manifestPath {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	if _, ok := set[manifestPath]; ok {
		names = append(names, manifestPath)
	}
	for _, name := range names {
		b := set[name]
		current, err := get(fs, name)
		if err != nil {
			return err
		}
		if digest(current) == digest(b) {
			continue
		}
		for attempt := 0; attempt < 4; attempt++ {
			if b == nil {
				err = fs.Remove(name)
			} else {
				err = atomic(fs, name, b)
			}
			if err == nil {
				break
			}
			time.Sleep(150 * time.Millisecond)
		}
		if err != nil {
			return errLocked
		}
	}
	for name, b := range set {
		got, err := get(fs, name)
		if err != nil || digest(got) != digest(b) {
			return errPackage
		}
	}
	return nil
}
func recoverPending(fs *os.Root, s *state) error {
	if s.Pending == "" {
		return nil
	}
	prev, err := readBackup(fs, s.Pending)
	if err != nil || apply(fs, prev) != nil {
		return errRecovery
	}
	key := s.Pending
	s.Pending = ""
	if save(fs, journal, s) != nil {
		return errRecovery
	}
	fs.RemoveAll(".updates/" + key)
	return nil
}
func commit(fs *os.Root, s *state, set files, current string, undo bool) error {
	changed := files{}
	for name, b := range set {
		if !managed(name) {
			return errPackage
		}
		old, err := get(fs, name)
		if err != nil {
			return err
		}
		if digest(old) == digest(b) {
			continue
		}
		if name == bootstrap {
			return errors.New("manual")
		}
		changed[name] = old
	}
	if len(changed) == 0 {
		return nil
	}
	key, err := backup(fs, changed)
	if err != nil {
		return err
	}
	s.Pending = key
	if err = save(fs, journal, s); err != nil {
		return err
	}
	next := *s
	next.Pending = ""
	prior := s.Backup
	if strings.HasPrefix(current, "core/") {
		prior = s.CoreBackup
		next.CoreBackup, next.CoreName = key, strings.TrimPrefix(current, "core/")
		if undo {
			next.CoreBackup, next.CoreName = "", ""
		}
	} else {
		next.Backup, next.Previous = key, current
		if undo {
			next.Backup, next.Previous = "", ""
		}
	}
	if err = apply(fs, set); err == nil {
		err = save(fs, journal, next)
	}
	if err != nil {
		if recoverPending(fs, s) != nil {
			return errRecovery
		}
		return err
	}
	if prior != "" {
		fs.RemoveAll(".updates/" + prior)
	}
	if undo {
		fs.RemoveAll(".updates/" + key)
	}
	*s = next
	return nil
}
func (c candidate) install(fs *os.Root, s *state, current string) error {
	b, err := get(fs, ".updates/package.zip")
	if err != nil || number(c.Version) <= number(current) || int64(len(b)) != c.Size || sum(b) != c.digest {
		return errTrust
	}
	set, err := unpack(bytes.NewReader(b), c.Size, c.Version)
	if err != nil {
		return err
	}
	// Delete only retired files in the prior distribution's inventory and only
	// if their content is unchanged. Never recursively replace a user's directory.
	old, err := get(fs, inventory)
	if err != nil {
		return err
	}
	for _, line := range strings.Split(string(old), "\n") {
		hash, p, ok := strings.Cut(line, "  ")
		if !ok || !validPath(p) || set[p] != nil || !strings.HasPrefix(p, "SelectRoute/") {
			continue
		}
		if b, err := get(fs, p); err == nil && b != nil && sum(b) == hash {
			set[p] = nil
		}
	}
	return commit(fs, s, set, current, false)
}
