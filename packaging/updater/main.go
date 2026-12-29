package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"os"
	"strings"
)

type offlineProof struct {
	Candidate candidate
	Hash      string
	Bundle    []byte
}
type request struct {
	Action, Version, Target, Core string
	Beta                          bool
}

func readMessage(in io.Reader) (request, error) {
	var r request
	var n uint32
	if binary.Read(in, binary.LittleEndian, &n) != nil || n == 0 || n > 4096 {
		return r, os.ErrInvalid
	}
	data := make([]byte, n)
	if _, err := io.ReadFull(in, data); err != nil {
		return r, err
	}
	return r, json.Unmarshal(data, &r)
}

type message map[string]any

func send(m message) {
	data, _ := json.Marshal(m)
	binary.Write(os.Stdout, binary.LittleEndian, uint32(len(data)))
	os.Stdout.Write(data)
}
func run(fs *os.Root, q request, out message) error {
	if err := fs.MkdirAll(".updates", 0700); err != nil {
		return err
	}
	f, err := fs.OpenFile(".updates/lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer f.Close()
	if lock(f) != nil {
		return errors.New("busy")
	}
	s, err := loadState(fs)
	if err != nil {
		return err
	}
	if err = recoverPending(fs, &s); err != nil {
		return err
	}
	data, err := get(fs, manifestPath)
	if err != nil {
		return err
	}
	current, err := version(data)
	if err != nil {
		return err
	}
	if current != q.Version {
		return errors.New("reload")
	}
	defer func() {
		out["previous"] = s.Previous
		out["priorCore"] = s.CoreName
		out["cores"] = installed(fs)
	}()
	switch q.Action {
	case "status":
		return nil
	case "rollback", "undoCore":
		key, label := s.Backup, current
		if q.Action == "undoCore" {
			key, label = s.CoreBackup, "core/"+s.CoreName
		}
		if key == "" {
			return errStale
		}
		old, err := readBackup(fs, key)
		if err != nil {
			return err
		}
		if q.Action == "rollback" {
			v, e := version(old[manifestPath])
			if e != nil || v != s.Previous || number(v) >= number(current) {
				return errRecovery
			}
			out["installed"] = v
		}
		for p := range old {
			if corePath(p) != (q.Action == "undoCore") {
				return errRecovery
			}
		}
		return commit(fs, &s, old, label, true)
	case "core":
		return refreshClient(fs, &s, q.Core)
	case "check", "download":
		c, err := latest(current, q.Beta)
		if err != nil {
			return err
		}
		out["candidate"] = c
		if q.Action == "download" {
			if c.Version == "" || q.Target != c.Version {
				return errStale
			}
			if err = c.download(fs, func(percent int) { send(message{"percent": percent}) }); err != nil {
				return err
			}
		}
		cached := c.Version != "" && c.cached(fs)
		if cached {
			if err = save(fs, ".updates/proof.json", offlineProof{c, c.digest, c.proof}); err != nil {
				return err
			}
		}
		out["cached"] = cached
		return nil
	case "install":
		var proof offlineProof
		b, err := get(fs, ".updates/proof.json")
		if err != nil || len(b) > 2<<20 || json.Unmarshal(b, &proof) != nil {
			return errTrust
		}
		c := proof.Candidate
		c.digest = proof.Hash
		if c.Version != q.Target || c.Preview && !q.Beta || number(c.Version) <= number(current) || c.Size <= 0 || c.Size > maxPackage {
			return errStale
		}
		if err = c.verify(proof.Bundle); err != nil {
			return err
		}
		if err = c.install(fs, &s, current); err != nil {
			return err
		}
		out["installed"] = c.Version
		fs.Remove(".updates/package.zip")
		fs.Remove(".updates/proof.json")
		return nil
	default:
		return os.ErrInvalid
	}
}
func main() {
	if len(os.Args) < 2 || os.Args[1] != "chrome-extension://"+extensionID+"/" {
		os.Exit(1)
	}
	q, err := readMessage(os.Stdin)
	if err != nil {
		os.Exit(1)
	}
	fs, err := os.OpenRoot(".")
	if err != nil {
		os.Exit(1)
	}
	defer fs.Close()
	out := message{}
	if err = run(fs, q, out); err != nil {
		code, _, _ := strings.Cut(err.Error(), ":")
		switch code {
		case "busy", "locked", "recovery", "manual", "signature", "network", "limit", "reload", "stale", "package":
		default:
			code = "disk"
		}
		send(message{"error": code})
		return
	}
	out["ok"] = true
	send(out)
}
