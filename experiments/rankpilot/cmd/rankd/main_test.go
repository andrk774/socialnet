//go:build unix

package main

import (
	"net"
	"os"
	"path/filepath"
	"socialnet/experiments/rankpilot"
	"testing"
)

func TestSocketRecovery(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rank.sock")
	if err := os.WriteFile(path, []byte("test"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := listen(path); err == nil {
		t.Fatal("overwrote a file")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	first, err := listen(path)
	if err != nil {
		t.Fatal(err)
	}
	first.(*net.UnixListener).SetUnlinkOnClose(false)
	first.Close()
	l, err := listen(path)
	if err != nil {
		t.Fatal(err)
	}
	s := rankpilot.NewServer()
	go s.Serve(l)
	defer s.Stop()
	if _, err := listen(path); err == nil {
		t.Fatal("replaced active socket")
	}
	if err := probe(path); err != nil {
		t.Fatal(err)
	}
}
