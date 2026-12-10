package store

import (
	"context"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/searchindex"
	"time"
)

type SearchEngine interface {
	Search(context.Context, string, string, int) ([]string, error)
}

// SetSearchEngine is called during startup, before serving requests.
func (s *Store) SetSearchEngine(engine SearchEngine) { s.search = engine }
func (s *Store) searchCandidates(ctx context.Context, kind, q string, limit int) []string {
	if s.search == nil {
		return nil
	}
	ids, err := s.search.Search(ctx, kind, q, min(1000, max(100, limit*10)))
	// Empty/unavailable indexes preserve the PostgreSQL search path during rebuilds.
	if err != nil || len(ids) == 0 {
		return nil
	}
	return ids
}
func (s *Store) QueueSearchReindex(ctx context.Context) error {
	_, e := s.pool.Exec(ctx, `INSERT INTO search_index_queue(kind,entity_id) SELECT kind,entity_id FROM search_documents
 ON CONFLICT(kind,entity_id) DO UPDATE SET revision=nextval('search_index_revision')`)
	return e
}

// IndexSearchBatch acknowledges only the exact revisions confirmed by Meilisearch.
// The advisory transaction lock prevents multiple indexers from reordering writes.
func (s *Store) IndexSearchBatch(ctx context.Context, client *searchindex.Client) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	count := 0
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var locked bool
		if e := tx.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock(714031112)`).Scan(&locked); e != nil {
			return e
		}
		if !locked {
			return nil
		}
		rows, e := tx.Query(ctx, `SELECT q.kind,q.entity_id,q.revision,d.title,d.body FROM search_index_queue q
   LEFT JOIN search_documents d ON d.kind=q.kind AND d.entity_id=q.entity_id ORDER BY q.revision LIMIT 200`)
		if e != nil {
			return e
		}
		changes := []searchindex.Change{}
		for rows.Next() {
			var ch searchindex.Change
			var title, body *string
			if e = rows.Scan(&ch.Kind, &ch.EntityID, &ch.Revision, &title, &body); e != nil {
				rows.Close()
				return e
			}
			if title != nil {
				ch.Document = &searchindex.Document{ID: searchindex.DocumentID(ch.Kind, ch.EntityID), Kind: ch.Kind, EntityID: ch.EntityID, Title: *title}
				if body != nil {
					ch.Document.Body = *body
				}
			}
			changes = append(changes, ch)
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			return e
		}
		if len(changes) == 0 {
			return nil
		}
		if e = client.Apply(ctx, changes); e != nil {
			return e
		}
		for _, ch := range changes {
			if _, e = tx.Exec(ctx, `DELETE FROM search_index_queue WHERE kind=$1 AND entity_id=$2 AND revision=$3`, ch.Kind, ch.EntityID, ch.Revision); e != nil {
				return e
			}
		}
		count = len(changes)
		return nil
	})
	return count, err
}
