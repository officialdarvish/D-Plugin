package main

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/sigstore/sigstore-go/pkg/bundle"
	"github.com/sigstore/sigstore-go/pkg/root"
	"github.com/sigstore/sigstore-go/pkg/verify"
)

const repo = "officialdarvish/D-Plugin"
const web = "https://github.com/" + repo
const api = "https://api.github.com/repos/" + repo + "/releases"
const maxPackage = 160 << 20
const bundleName = "portable.sigstore.json"

//go:embed trusted_root.json
var trustedRoot []byte
var (
	errTrust       = errors.New("signature")
	errNetwork     = errors.New("network")
	errPackage     = errors.New("package")
	errStale       = errors.New("stale")
	versionPattern = regexp.MustCompile("^(0|[1-9][0-9]{0,4})[.](0|[1-9][0-9]{0,4})[.](0|[1-9][0-9]{0,4})$")
)

func number(v string) int64 {
	if !versionPattern.MatchString(v) {
		return -1
	}
	var n int64
	for _, s := range strings.Split(v, ".") {
		x, _ := strconv.Atoi(s)
		if x > 65535 {
			return -1
		}
		n = n*65536 + int64(x)
	}
	return n
}

type asset struct {
	Name   string
	Digest string
	Size   int64
	State  string
}
type release struct {
	Tag               string `json:"tag_name"`
	Draft, Prerelease bool
	Assets            []asset
}
type candidate struct {
	Version string `json:"version"`
	Size    int64  `json:"size"`
	Preview bool   `json:"preview"`
	digest  string
	proof   []byte
}

func (c candidate) filename() string { return "D-Plugin-" + c.Version + "-Portable-Windows-x64.zip" }
func (c candidate) url(name string) string {
	return web + "/releases/download/v" + c.Version + "/" + name
}
func choose(items []release, current string, beta bool) (candidate, error) {
	var best release
	highest := number(current)
	if highest <= 0 {
		return candidate{}, errPackage
	}
	for _, r := range items {
		if r.Draft || r.Prerelease && !beta || !strings.HasPrefix(r.Tag, "v") {
			continue
		}
		if n := number(r.Tag[1:]); n > highest {
			best = r
			highest = n
		}
	}
	if best.Tag == "" {
		return candidate{}, nil
	}
	c := candidate{Version: best.Tag[1:], Preview: best.Prerelease}
	var proof bool
	for _, a := range best.Assets {
		if a.State != "uploaded" {
			continue
		}
		switch a.Name {
		case c.filename():
			if !strings.HasPrefix(a.Digest, "sha256:") || c.digest != "" {
				return candidate{}, errTrust
			}
			c.Size, c.digest = a.Size, a.Digest[7:]
		case bundleName:
			proof = a.Size > 0 && a.Size <= 1<<20
		}
	}
	if !proof || len(c.digest) != 64 || c.Size <= 0 || c.Size > maxPackage {
		return candidate{}, errTrust
	}
	return c, nil
}

// Require the public Sigstore roots, transparency evidence AND this repository's
// release workflow running on main. A checksum supplied by GitHub alone is insufficient.
func (c candidate) verify(data []byte) error {
	digest, err := hex.DecodeString(c.digest)
	if err != nil || len(digest) != 32 {
		return errTrust
	}
	var b bundle.Bundle
	if json.Unmarshal(data, &b) != nil {
		return errTrust
	}
	tr, err := root.NewTrustedRootFromJSON(trustedRoot)
	if err != nil {
		return errTrust
	}
	v, err := verify.NewVerifier(tr, verify.WithTransparencyLog(1), verify.WithObserverTimestamps(1), verify.WithSignedCertificateTimestamps(1))
	if err != nil {
		return errTrust
	}
	id, err := verify.NewShortCertificateIdentity("https://token.actions.githubusercontent.com", "", web+"/.github/workflows/release.yml@refs/heads/main", "")
	if err != nil {
		return errTrust
	}
	result, err := v.Verify(&b, verify.NewPolicy(verify.WithArtifactDigest("sha256", digest), verify.WithCertificateIdentity(id)))
	if err != nil {
		return fmt.Errorf("%w: %v", errTrust, err)
	}
	st := result.Statement
	if st == nil || st.PredicateType != "https://slsa.dev/provenance/v1" || len(st.Subject) != 1 || st.Subject[0].Name != c.filename() || st.Subject[0].Digest["sha256"] != c.digest {
		return errTrust
	}
	return nil
}

func fetch(url string, timeout time.Duration) (io.ReadCloser, error) {
	client := http.Client{Timeout: timeout, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		switch req.URL.Host {
		case "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com", "api.github.com":
			if req.URL.Scheme == "https" && req.URL.User == nil && len(via) < 5 {
				return nil
			}
		}
		return errNetwork
	}}
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, errNetwork
	}
	req.Header.Set("User-Agent", "D-Plugin-Portable-Updater")
	r, err := client.Do(req)
	if err != nil {
		return nil, errNetwork
	}
	if r.StatusCode != 200 {
		r.Body.Close()
		if r.StatusCode == 403 || r.StatusCode == 429 {
			return nil, errors.New("limit")
		}
		return nil, errNetwork
	}
	return r.Body, nil
}
func metadata(url string, limit int64) ([]byte, error) {
	r, err := fetch(url, 25*time.Second)
	if err != nil {
		return nil, err
	}
	defer r.Close()
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil || int64(len(data)) > limit {
		return nil, errNetwork
	}
	return data, nil
}
func latest(current string, beta bool) (candidate, error) {
	url := api + "/latest"
	if beta {
		url = api + "?per_page=30"
	}
	data, err := metadata(url, 4<<20)
	if err != nil {
		return candidate{}, err
	}
	if !beta {
		data = bytes.Join([][]byte{[]byte("["), data, []byte("]")}, nil)
	}
	var items []release
	if json.Unmarshal(data, &items) != nil || len(items) == 0 {
		return candidate{}, errNetwork
	}
	c, err := choose(items, current, beta)
	if err != nil || c.Version == "" {
		return c, err
	}
	proof, err := metadata(c.url(bundleName), 1<<20)
	if err != nil {
		return c, err
	}
	c.proof = proof
	return c, c.verify(proof)
}
func sum(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }
func (c candidate) cached(fs *os.Root) bool {
	f, err := fs.Open(".updates/package.zip")
	if err != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(f, c.Size+1))
	return err == nil && n == c.Size && hex.EncodeToString(h.Sum(nil)) == c.digest
}
func (c candidate) download(fs *os.Root, progress func(int)) error {
	if c.cached(fs) {
		return nil
	}
	r, err := fetch(c.url(c.filename()), 6*time.Minute)
	if err != nil {
		return err
	}
	defer r.Close()
	const part = ".updates/package.part"
	fs.Remove(part)
	f, err := fs.OpenFile(part, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer fs.Remove(part)
	defer f.Close()
	h := sha256.New()
	for total := int64(0); total < c.Size; {
		n, err := io.CopyN(io.MultiWriter(f, h), r, min(1<<20, c.Size-total))
		if err != nil {
			return errNetwork
		}
		total += n
		progress(int(total * 100 / c.Size))
	}
	if n, e := r.Read(make([]byte, 1)); n != 0 || e != io.EOF || hex.EncodeToString(h.Sum(nil)) != c.digest {
		return errTrust
	}
	if f.Sync() != nil || f.Close() != nil {
		return os.ErrInvalid
	}
	return fs.Rename(part, ".updates/package.zip")
}
