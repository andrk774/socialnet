package httpapi

import "net/http"

func (s *Server) handleCommunityAppearance(w http.ResponseWriter, r *http.Request) {
	c, ok := s.communityAdmin(w, r)
	if !ok {
		return
	}
	var input struct {
		Kind    string `json:"kind"`
		MediaID string `json:"media_id"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if (input.Kind != "avatar" && input.Kind != "cover") || (input.MediaID != "" && !validUUID(input.MediaID)) {
		writeError(w, 422, "validation", "Некорректное изображение")
		return
	}
	column := "avatar_media_id"
	if input.Kind == "cover" {
		column = "cover_media_id"
	}
	// Only a newly selected image owned by the editor may be published in a header.
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE communities SET `+column+`=NULLIF($2,'')::uuid WHERE id=$1 AND ($2='' OR EXISTS(SELECT 1 FROM media WHERE id=NULLIF($2,'')::uuid AND owner_id=$3))`, c.ID, input.MediaID, userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 422, "invalid_media", "Выберите собственное изображение")
		return
	}
	w.WriteHeader(204)
}
