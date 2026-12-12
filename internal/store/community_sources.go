package store

import (
	"context"
	"fmt"
	"github.com/jackc/pgx/v5"
)

type CommunitySource struct {
	Kind       string `json:"kind"`
	URL        string `json:"url"`
	Text       string `json:"text"`
	DocumentID string `json:"-"`
}

func (s *Store) CommunitySources(ctx context.Context, viewer, cid int64) ([]CommunitySource, error) {
	c, err := s.CommunityByID(ctx, viewer, cid)
	if err != nil {
		return nil, err
	}
	if c.Hidden || c.Visibility == "closed" && c.MyRole == "" {
		return nil, ErrNotFound
	}
	rows, err := s.pool.Query(ctx, `WITH visible AS (
 SELECT p.id,p.text FROM posts p JOIN users a ON a.id=p.author_id JOIN communities c ON c.id=p.community_id
 WHERE p.community_id=$2 AND `+postVisible+` ORDER BY p.id DESC LIMIT 200)
 SELECT 'post',id::text,left(text,12000),'' FROM visible
 UNION ALL
 (SELECT 'document',d.id::text,d.title||'.'||d.ext,CASE WHEN d.ext IN ('txt','md','doc','docx','pdf') THEN d.id::text ELSE '' END
 FROM visible v JOIN post_documents pd ON pd.post_id=v.id JOIN documents d ON d.id=pd.document_id
 WHERE d.deleted_at IS NULL AND d.hidden_at IS NULL ORDER BY v.id DESC,pd.position LIMIT 30) ORDER BY 1,2`, viewer, cid)
	if err != nil {
		return nil, err
	}
	result, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (CommunitySource, error) {
		var item CommunitySource
		var id string
		err := row.Scan(&item.Kind, &id, &item.Text, &item.DocumentID)
		item.URL = "/p/" + id
		if item.Kind == "document" {
			item.URL = "/api/v1/documents/" + id + "/download"
		}
		return item, err
	})
	if err != nil {
		return nil, err
	}
	rows, err = s.pool.Query(ctx, `SELECT p.id,p.section,p.title||E'\n'||p.body,coalesce(s.read_role,'everyone')
 FROM community_pages p LEFT JOIN community_sections s ON s.community_id=p.community_id AND p.section=s.section
 WHERE p.community_id=$1 AND p.section IN ('wiki','files') ORDER BY p.id DESC LIMIT 200`, cid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	counts := map[string]int{}
	for rows.Next() {
		var id int64
		var section, body, read string
		if err := rows.Scan(&id, &section, &body, &read); err != nil {
			return nil, err
		}
		counts[section]++
		if counts[section] > 100 || read != "everyone" && !RoleAtLeast(c.MyRole, "admin") && !RoleAtLeast(c.MyRole, read) {
			continue
		}
		result = append(result, CommunitySource{Kind: section, Text: body, URL: fmt.Sprintf("/c/%s?section=%s&page=%d#page-%d", c.Slug, section, id, id)})
	}
	return result, rows.Err()
}
