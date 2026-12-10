package store

import "context"

// Общий поиск по походной части: ближайшие походы, статьи, маршруты
// каталога. Права те же, что у списков: видно только то, что и так видно.

func (s *Store) SearchHikes(ctx context.Context, viewer int64, q string, limit int) ([]Event, error) {
	ids := s.searchCandidates(ctx, "hikes", q, limit)
	return s.queryEvents(ctx, eventSelect+`
		AND e.kind = 'hike' AND COALESCE(e.ends_at, e.starts_at + interval '6 hours') > now()
		AND (($4::text[] IS NULL AND lower(e.title || ' ' || e.place || ' ' || e.meeting_point || ' ' || e.description) LIKE $2) OR e.id::text=ANY($4))
		AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = e.creator_id)
		                                         OR (b.blocker_id = e.creator_id AND b.blocked_id = $1))
		ORDER BY array_position($4::text[],e.id::text),e.starts_at, e.id LIMIT $3`, viewer, likePattern(q), limit, ids)
}

func (s *Store) SearchArticles(ctx context.Context, viewer int64, q string, limit int) ([]Article, error) {
	ids := s.searchCandidates(ctx, "articles", q, limit)
	return s.queryArticles(ctx, false, ` AND a.status = 'published' AND (($5::text[] IS NULL AND lower(a.title || ' ' || a.body) LIKE $2) OR a.id::text=ANY($5))
		ORDER BY array_position($5::text[],a.id::text),similarity(lower(a.title), lower($3)) DESC, a.published_at DESC LIMIT $4`, viewer, likePattern(q), q, limit, ids)
}

func (s *Store) SearchPublicRoutes(ctx context.Context, q string, limit int) ([]PublicRoute, error) {
	ids := s.searchCandidates(ctx, "routes", q, limit)
	return s.scanPublic(ctx, false, ` AND (($4::text[] IS NULL AND lower(r.title || ' ' || r.public_note) LIKE $1) OR r.id::text=ANY($4))
		ORDER BY array_position($4::text[],r.id::text),similarity(lower(r.title), lower($2)) DESC, r.public_at DESC LIMIT $3`, likePattern(q), q, limit, ids)
}
