// Stable Chrome Native Messaging entry point for the Portable edition.
// Run a private copy so Windows can replace the installed worker during an update.
package main

import (
	"io"
	"os"
	"os/exec"
	"path/filepath"
)

func run() error {
	if len(os.Args) < 2 || os.Args[1] != "chrome-extension://nfobdlmgipabklijkgafggfcjlkpaffg/" {
		return os.ErrPermission
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	dir := filepath.Dir(exe)
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer root.Close()
	src, err := root.Open("engine/DPluginUpdateWorker.exe")
	if err != nil {
		return err
	}
	tmp, err := os.MkdirTemp("", "DPlugin-")
	if err != nil {
		src.Close()
		return err
	}
	defer os.RemoveAll(tmp)
	copyPath := filepath.Join(tmp, "worker.exe")
	out, err := os.OpenFile(copyPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if err != nil {
		src.Close()
		return err
	}
	_, err = io.Copy(out, src)
	src.Close()
	closeErr := out.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	cmd := exec.Command(copyPath, os.Args[1])
	cmd.Dir = dir
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd.Run()
}
func main() {
	if run() != nil {
		os.Exit(1)
	}
}
