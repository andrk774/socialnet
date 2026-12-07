package httpapi

import "net/http"

func (s *Server) handleFriendCategories(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	if r.Method == http.MethodPut {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var req struct {
			Categories []string `json:"categories"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		allowed := map[string]bool{"university": true, "school": true, "colleagues": true, "close": true, "family": true}
		seen := map[string]bool{}
		values := []string{}
		for _, v := range req.Categories {
			if !allowed[v] {
				writeError(w, 422, "validation_failed", "Неизвестный список друзей")
				return
			}
			if !seen[v] {
				seen[v] = true
				values = append(values, v)
			}
		}
		rel, err := s.store.Relationship(r.Context(), me, id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if !rel.Friends() || rel.Blocked() {
			writeError(w, 403, "forbidden", "Списки доступны только для ваших друзей")
			return
		}
		_, err = s.store.Pool().Exec(r.Context(), `INSERT INTO friend_categories(owner_id,friend_id,categories) VALUES($1,$2,$3) ON CONFLICT(owner_id,friend_id) DO UPDATE SET categories=EXCLUDED.categories`, me, id, values)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"categories": values})
		return
	}
	rows, err := s.store.Pool().Query(r.Context(), `SELECT friend_id,categories FROM friend_categories WHERE owner_id=$1`, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	type item struct {
		ID         int64    `json:"id"`
		Categories []string `json:"categories"`
	}
	out := []item{}
	for rows.Next() {
		var v item
		if err = rows.Scan(&v.ID, &v.Categories); err != nil {
			s.internalError(w, r, err)
			return
		}
		out = append(out, v)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": out})
}
