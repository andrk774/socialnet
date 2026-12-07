// android-runtime belongs on a separate Linux/KVM execution host.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"socialnet/internal/androidruntime"
	"strings"
	"syscall"
	"time"
)

func main() {
	configPath := os.Getenv("ANDROID_RUNTIME_CONFIG")
	keyPath := os.Getenv("ANDROID_RUNTIME_KEY_FILE")
	if configPath == "" || keyPath == "" {
		log.Fatal("ANDROID_RUNTIME_CONFIG and ANDROID_RUNTIME_KEY_FILE are required")
	}
	// #nosec G304,G703 -- operator-selected config path, never request input.
	data, e := os.ReadFile(configPath)
	if e != nil {
		log.Fatal("Cannot read runtime configuration")
	}
	var cfg androidruntime.Config
	if json.Unmarshal(data, &cfg) != nil {
		log.Fatal("Invalid runtime configuration")
	}
	key, e := os.ReadFile(keyPath) // #nosec G304,G703 -- operator-selected local key file, never request input.
	if e != nil {
		log.Fatal("Cannot read service key")
	}
	cfg.Key = strings.TrimSpace(string(key))
	driver := androidruntime.Docker{}
	service, e := androidruntime.New(cfg, driver)
	if e != nil {
		log.Fatal(e)
	}
	if !driver.Available() {
		log.Fatal("KVM is unavailable: do not run Android sessions on this host")
	}
	if e = driver.Recover(); e != nil {
		log.Fatal("Cannot clean orphan Android sessions")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	server := &http.Server{Addr: "127.0.0.1:8096", Handler: service, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				service.Sweep()
			}
		}
	}()
	go func() {
		<-ctx.Done()
		service.Close()
		c, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = server.Shutdown(c)
	}()
	log.Print("Android runtime listening on loopback; URL logging disabled")
	if e = server.ListenAndServe(); e != nil && !errors.Is(e, http.ErrServerClosed) {
		log.Fatal(e)
	}
}
