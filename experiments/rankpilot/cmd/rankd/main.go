// rankd runs only on a Unix socket inside a private, operator-owned directory.
package main

import (
	"flag"
	"log"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"socialnet/rankpilot"
	"syscall"
	"time"
)

func main() {
	path := flag.String("socket", "", "absolute socket name inside a private directory (0700)")
	flag.Parse()
	info, err := os.Lstat(filepath.Dir(*path))
	if err != nil || !filepath.IsAbs(*path) || !info.IsDir() || info.Mode().Perm() != 0700 || info.Sys().(*syscall.Stat_t).Uid != uint32(os.Geteuid()) {
		log.Fatal("provide a private directory owned by this process user")
	}
	l, err := net.Listen("unix", *path)
	if err != nil {
		log.Fatal(err)
	}
	defer l.Close()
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
