package main

import (
	"context"
	"errors"
	"net/http"
	"time"
)

// serveSupport is private to the container. The main listener forwards only
// the selected routes and keeps the original authentication middleware.
func serveSupport(ctx context.Context, h http.Handler) error {
	server := &http.Server{Addr: "127.0.0.1:17942", Handler: h, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 64 << 10}
	done := make(chan error, 1)
	go func() { done <- server.ListenAndServe() }()
	select {
	case err := <-done:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
		drain, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		return server.Shutdown(drain)
	}
}
