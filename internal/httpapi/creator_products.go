package httpapi

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"socialnet/internal/store"
)

func (s *Server) handleCreatorProducts(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	query := r.URL.Query()
	library := query.Get("library") == "1"
	authorID, err := strconv.ParseInt(query.Get("author"), 10, 64)
	if (query.Has("author") && (err != nil || authorID < 1 || library)) || (query.Has("library") && !library) {
		writeError(w, 422, "invalid", "Проверьте параметры каталога")
		return
	}
	p := pageParams(r)
	products, err := s.store.CreatorProducts(r.Context(), userIDFrom(r.Context()), authorID, library, p.Before, p.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, list(products, p.Limit, func(item store.CreatorProduct) int64 { return item.ID }))
}

func (s *Server) handlePublishCreatorProduct(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Kind        string `json:"kind"`
		Title       string `json:"title"`
		Description string `json:"description"`
		Price       int64  `json:"price"`
		Body        string `json:"body"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Title, req.Description, req.Body = strings.TrimSpace(req.Title), strings.TrimSpace(req.Description), strings.TrimSpace(req.Body)
	if (req.Kind != "subscription" && req.Kind != "digital") || req.Price < 1 || req.Price > 100000 ||
		req.Title == "" || utf8.RuneCountInString(req.Title) > 120 ||
		req.Description == "" || utf8.RuneCountInString(req.Description) > 600 ||
		req.Body == "" || utf8.RuneCountInString(req.Body) > 16000 {
		writeError(w, 422, "invalid", "Укажите название, описание, материал и цену от 1 до 100 000 монет")
		return
	}
	author, ok := s.requireVerified(w, r)
	if !ok {
		return
	}
	id, err := s.store.PublishCreatorProduct(r.Context(), author.ID, store.CreatorProduct{
		Kind: req.Kind, Title: req.Title, Description: req.Description, Price: req.Price, Body: req.Body,
	})
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 201, map[string]int64{"id": id})
}

func (s *Server) handleAppendCreatorProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var req struct {
		Body string `json:"body"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Body = strings.TrimSpace(req.Body)
	if req.Body == "" || utf8.RuneCountInString(req.Body) > 16000 {
		writeError(w, 422, "invalid", "Укажите текст до 16 000 символов")
		return
	}
	if err := s.store.AppendCreatorProduct(r.Context(), userIDFrom(r.Context()), id, req.Body); err != nil {
		s.moneyError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handleArchiveCreatorProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := s.store.ArchiveCreatorProduct(r.Context(), userIDFrom(r.Context()), id); err != nil {
		s.moneyError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handleBuyCreatorProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var req struct {
		Price int64  `json:"price"`
		Key   string `json:"idempotency_key"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Price < 1 || req.Price > 100000 || !validUUID(req.Key) {
		writeError(w, 422, "invalid", "Проверьте сумму и ключ операции")
		return
	}
	me, ok := s.requireVerified(w, r)
	if !ok {
		return
	}
	rec, err := s.store.BuyCreatorProduct(r.Context(), me.ID, id, req.Price, req.Key)
	if errors.Is(err, store.ErrOfferChanged) {
		writeError(w, 409, "changed", "Цена изменилась, продажи остановлены или доступ уже оплачен. Обновите каталог.")
		return
	}
	if err != nil {
		s.moneyError(w, r, err)
		return
	}
	s.respondTx(w, r, rec, store.UserAccount(me.ID))
}
