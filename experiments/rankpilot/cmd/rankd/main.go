//go:build unix

// rankd runs only on a Unix socket inside a private, operator-owned directory.
package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"socialnet/experiments/rankpilot"
	"socialnet/experiments/rankpilot/api"
	"syscall"
	"time"
)

func main() {
	path := flag.String("socket", "", "absolute socket name inside a private directory (0700)")
	check := flag.Bool("check", false, "probe the worker with a synthetic ranking request")
	flag.Parse()
	info, err := os.Lstat(filepath.Dir(*path))
	if err != nil || !filepath.IsAbs(*path) || !info.IsDir() || info.Mode().Perm() != 0700 || info.Sys().(*syscall.Stat_t).Uid != uint32(os.Geteuid()) {
		log.Fatal("provide a private directory owned by this process user")
	}
	if *check {
		if err := probe(*path); err != nil {
			log.Fatal(err)
		}
		return
	}
	l, err := listen(*path)
	if err != nil {
		log.Fatal(err)
	}
	defer func() { _ = l.Close() }()
	srv := rankpilot.NewServer()
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, os.Interrupt)
	go func() {
		<-stop
		timer := time.AfterFunc(2*time.Second, srv.Stop)
		defer timer.Stop()
		srv.GracefulStop()
	}()
	if err := srv.Serve(l); err != nil {
		log.Fatal(err)
	}
}

// A process killed before Close leaves its socket on disk. Never unlink a
// regular file or the socket of another running worker.
func listen(path string) (net.Listener, error) {
	old, err := os.Lstat(path)
	if err == nil {
		if old.Mode()&os.ModeSocket == 0 {
			return nil, errors.New("path is not a socket")
		}
		conn, err := (&net.Dialer{Timeout: 100 * time.Millisecond}).DialContext(context.Background(), "unix", path)
		if err == nil {
			_ = conn.Close()
			return nil, errors.New("worker already running")
		}
		if !errors.Is(err, syscall.ECONNREFUSED) {
			return nil, err
		}
		current, err := os.Lstat(path)
		if err != nil || !os.SameFile(old, current) {
			return nil, errors.New("socket changed")
		}
		if err := os.Remove(path); err != nil {
			return nil, err
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	return (&net.ListenConfig{}).Listen(context.Background(), "unix", path)
}

func probe(path string) error {
	c, conn, err := rankpilot.Connect(path)
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close() }()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	got, err := c.Order(ctx, &api.Page{Policy: api.Page_DIVERSE, Candidates: []*api.Candidate{{Score: 20}, {Score: 19}, {Source: 1, Score: 10}}})
	if err != nil {
		return err
	}
	if !slices.Equal(got.GetPositions(), []uint32{0, 2, 1}) {
		return errors.New("unexpected rank order")
	}
	return nil
}
