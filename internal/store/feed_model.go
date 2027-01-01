package store

import (
	"context"
	"math"
)

// A private, sparse logistic regression. A negative source denotes a community,
// preserving the same grouping as the diversity pass. The model lives for one
// request so undo, unlike and access revocation also remove training examples.
type feedExample struct {
	source   int64
	tags     []int64
	positive bool
}
type feedModel struct{ sources, tags map[int64]float64 }

func (m feedModel) logit(source int64, tags []int64) float64 {
	z := m.sources[source]
	for _, tag := range tags {
		z += m.tags[tag]
	}
	return z
}

func fitFeedModel(examples []feedExample) feedModel {
	var positives int
	for _, x := range examples {
		if x.positive {
			positives++
		}
	}
	// A single class has no contrasting examples. Keep the cold-start ranking.
	if positives == 0 || positives == len(examples) {
		return feedModel{}
	}
	m := feedModel{make(map[int64]float64), make(map[int64]float64)}
	for epoch := 0; epoch < 8; epoch++ {
		for _, x := range examples {
			residual := -1 / (1 + math.Exp(-m.logit(x.source, x.tags)))
			if x.positive {
				residual++
			}
			step := .25 / math.Sqrt(float64((epoch+1)*(1+len(x.tags))))
			m.sources[x.source] += step * (residual - .08*m.sources[x.source])
			for _, tag := range x.tags {
				m.tags[tag] += step * (residual - .08*m.tags[tag])
			}
		}
	}
	return m
}

func (s *Store) viewerFeedModel(ctx context.Context, viewer int64) (feedModel, error) {
	// Saving and liking the same post count once. A hide overrides both.
	rows, err := s.pool.Query(ctx, `WITH signals AS (
 (SELECT post_id,true AS positive FROM post_likes WHERE user_id=$1 AND created_at >= `+feedLearningStart+` ORDER BY post_id DESC LIMIT 200)
 UNION ALL
 (SELECT p.id,true FROM (SELECT target FROM bookmarks WHERE user_id=$1 AND kind='post' AND created_at >= `+feedLearningStart+`
    ORDER BY id DESC LIMIT 200) b JOIN posts p ON p.id=CASE WHEN b.target ~ '^[0-9]{1,19}$'
    AND (length(b.target)<19 OR b.target COLLATE "C" <= '9223372036854775807') THEN b.target::bigint END)
 UNION ALL
 (SELECT post_id,false FROM feed_hidden_posts WHERE user_id=$1 ORDER BY post_id DESC LIMIT 200)
 ), labels AS (SELECT post_id,bool_and(positive) AS positive FROM signals GROUP BY post_id)
 SELECT coalesce(-p.community_id,p.author_id),l.positive,
 ARRAY(SELECT hashtag_id FROM post_hashtags WHERE post_id=p.id ORDER BY hashtag_id LIMIT 24)
 FROM labels l JOIN posts p ON p.id=l.post_id JOIN users a ON a.id=p.author_id
 LEFT JOIN communities c ON c.id=p.community_id WHERE p.author_id<>$1 AND `+postVisible+` ORDER BY p.id`, viewer)
	if err != nil {
		return feedModel{}, err
	}
	defer rows.Close()
	var examples []feedExample
	for rows.Next() {
		var x feedExample
		if err := rows.Scan(&x.source, &x.positive, &x.tags); err != nil {
			return feedModel{}, err
		}
		examples = append(examples, x)
	}
	if err := rows.Err(); err != nil {
		return feedModel{}, err
	}
	return fitFeedModel(examples), nil
}
