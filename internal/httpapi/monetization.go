package httpapi

import (
	"encoding/json"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

type monetizationItem struct {
	Title      string `json:"title"`
	Quarter    string `json:"quarter"`
	Segment    string `json:"segment"`
	Status     string `json:"status"`
	Hypothesis string `json:"hypothesis"`
	Metric     string `json:"metric"`
	Guardrail  string `json:"guardrail"`
	Owner      string `json:"owner"`
	Result     string `json:"result"`
}
type monetizationPlan struct {
	Version  int                `json:"version"`
	Targets  map[string]float64 `json:"targets"`
	Costs    float64            `json:"costs"`
	CostDays int                `json:"cost_days"`
	WhaleRub int64              `json:"whale_rub"`
	Items    []monetizationItem `json:"items"`
}

func (s *Server) handleProductEvent(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Event  string `json:"event"`
		Source string `json:"source"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Event != "session" && req.Event != "store_view" && req.Event != "buy_click" {
		writeError(w, 422, "validation_failed", "unknown event")
		return
	}
	// Hourly deduplication bounds storage and retries; these are unique-user
	// product signals, never authoritative payment records.
	_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO product_events(user_id,event,source) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, userIDFrom(r.Context()), req.Event, sourceChannel(req.Source))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handleMonetization(w http.ResponseWriter, r *http.Request) {
	days := 30
	if v := r.URL.Query().Get("days"); v != "" {
		n, e := strconv.Atoi(v)
		if e != nil || (n != 7 && n != 30 && n != 90) {
			writeError(w, 422, "validation_failed", "days must be 7, 30 or 90")
			return
		}
		days = n
	}
	var raw []byte
	var version int
	if err := s.store.Pool().QueryRow(r.Context(), `SELECT data,version FROM monetization_plan WHERE id=1`).Scan(&raw, &version); err != nil {
		s.internalError(w, r, err)
		return
	}
	plan := monetizationPlan{WhaleRub: 10000, CostDays: 30, Targets: map[string]float64{}, Items: []monetizationItem{}}
	if err := json.Unmarshal(raw, &plan); err != nil {
		s.internalError(w, r, err)
		return
	}
	plan.Version = version
	metrics, err := s.store.Monetization(r.Context(), days, plan.WhaleRub*100)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"metrics": metrics, "plan": plan})
}

func (s *Server) handleMonetizationPlan(w http.ResponseWriter, r *http.Request) {
	var p monetizationPlan
	if !decodeJSON(w, r, &p) {
		return
	}
	valid := p.Version >= 0 && p.Costs >= 0 && p.Costs <= 1e12 && !math.IsNaN(p.Costs) && (p.CostDays == 7 || p.CostDays == 30 || p.CostDays == 90) && p.WhaleRub >= 1 && p.WhaleRub <= 1000000000 && len(p.Items) <= 100 && len(p.Targets) <= 6
	for k, v := range p.Targets {
		if !slices.Contains([]string{"arpu", "arppu", "conversion", "paying", "ltv", "roi"}, k) || v < 0 || v > 1e12 || math.IsNaN(v) || ((k == "paying" || k == "conversion") && v > 100) {
			valid = false
		}
	}
	for _, i := range p.Items {
		if strings.TrimSpace(i.Title) == "" || len([]rune(i.Title)) > 160 || len(i.Quarter) > 20 || len(i.Owner) > 160 || len(i.Hypothesis) > 3000 || len(i.Metric) > 1000 || len(i.Guardrail) > 1000 || len(i.Result) > 5000 {
			valid = false
		}
		if !slices.Contains([]string{"new", "returning", "paying", "whales", "all"}, i.Segment) || !slices.Contains([]string{"backlog", "planned", "running", "review", "done", "stopped"}, i.Status) {
			valid = false
		}
	}
	if !valid {
		writeError(w, 422, "validation_failed", "invalid monetization plan")
		return
	}
	if p.Targets == nil {
		p.Targets = map[string]float64{}
	}
	if p.Items == nil {
		p.Items = []monetizationItem{}
	}
	data, err := json.Marshal(p)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE monetization_plan SET data=$1, version=version+1,updated_at=now() WHERE id=1 AND version=$2`, data, p.Version)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "conflict", "plan changed, reload before saving")
		return
	}
	writeJSON(w, 200, map[string]int{"version": p.Version + 1})
}
