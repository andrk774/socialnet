package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"io"
	"net/http"
	"slices"
	"socialnet/internal/androidruntime"
)

type androidPolicy struct {
	Enabled     bool `json:"enabled"`
	RootEnabled bool `json:"root_enabled"`
}

func (s *Server) loadAndroidPolicy(ctx context.Context) (androidPolicy, error) {
	p := androidPolicy{Enabled: true}
	err := s.store.Pool().QueryRow(ctx, `SELECT enabled,root_enabled FROM android_runtime_settings WHERE id=true`).Scan(&p.Enabled, &p.RootEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		err = nil
	}
	return p, err
}

func (s *Server) androidCapabilities(ctx context.Context) (androidruntime.Capabilities, error) {
	var c androidruntime.Capabilities
	cfg := s.cfg.AndroidRuntime
	if cfg.URL == "" || cfg.Key == "" {
		return c, fmt.Errorf("not configured")
	}
	req, err := http.NewRequestWithContext(ctx, "GET", cfg.URL+"/v1/capabilities", nil)
	if err != nil {
		return c, err
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Key)
	res, err := runtimeHTTP.Do(req)
	if err != nil {
		return c, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != 200 {
		return c, fmt.Errorf("runtime unavailable")
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 16384)).Decode(&c)
	return c, err
}

func rootAvailable(p androidPolicy, c androidruntime.Capabilities, id string) bool {
	return p.Enabled && p.RootEnabled && c.Available && c.KVM.Available && slices.Contains(c.RootApps, id)
}

func (s *Server) handleGetAndroidSettings(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	p, err := s.loadAndroidPolicy(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	c, err := s.androidCapabilities(r.Context())
	configured := s.cfg.AndroidRuntime.URL != "" && s.cfg.AndroidRuntime.Key != ""
	status := "ready"
	if !configured {
		status = "not_configured"
	} else if err != nil {
		status = "unreachable"
	} else if !c.KVM.Available {
		status = c.KVM.Reason
	} else if !c.Available {
		status = "runtime_unavailable"
	}
	writeJSON(w, 200, map[string]any{"enabled": p.Enabled, "root_enabled": p.RootEnabled, "configured": configured, "status": status, "ready": err == nil && c.Available && c.KVM.Available, "local_kvm": androidruntime.ProbeKVM(), "kvm": c.KVM, "root_supported": len(c.RootApps) > 0, "max_sessions": c.MaxSessions})
}

func (s *Server) handlePutAndroidSettings(w http.ResponseWriter, r *http.Request) {
	var p androidPolicy
	if !decodeJSON(w, r, &p) {
		return
	}
	if p.RootEnabled && !p.Enabled {
		writeError(w, 422, "validation", "Сначала включите запуск Android")
		return
	}
	if p.Enabled {
		c, err := s.androidCapabilities(r.Context())
		if err != nil || !c.Available || !c.KVM.Available {
			writeError(w, 409, "android_unavailable", "Проверка KVM и Android-сервера не пройдена")
			return
		}
		if p.RootEnabled && len(c.RootApps) == 0 {
			writeError(w, 409, "root_unavailable", "На Android-сервере нет подготовленного образа с root")
			return
		}
	}
	_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO android_runtime_settings(id,enabled,root_enabled) VALUES(true,$1,$2) ON CONFLICT(id) DO UPDATE SET enabled=$1,root_enabled=$2`, p.Enabled, p.RootEnabled)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}
