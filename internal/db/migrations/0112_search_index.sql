-- Durable change queue. Search results are always hydrated through PostgreSQL ACLs.
CREATE SEQUENCE search_index_revision;
CREATE TABLE search_index_queue (
    kind text NOT NULL,
    entity_id text NOT NULL,
    revision bigint NOT NULL DEFAULT nextval('search_index_revision'),
    PRIMARY KEY(kind, entity_id)
);
CREATE INDEX search_index_queue_revision_idx ON search_index_queue(revision);

CREATE VIEW search_documents AS
SELECT 'users'::text kind, id::text entity_id,
       username::text || ' ' || first_name || ' ' || last_name AS title, ''::text AS body
  FROM users WHERE banned_at IS NULL AND deleted_at IS NULL
UNION ALL SELECT 'communities', id::text, slug::text || ' ' || name, description FROM communities WHERE hidden_at IS NULL
UNION ALL SELECT 'tracks', id::text, artist || ' ' || title, '' FROM tracks WHERE removed_at IS NULL
UNION ALL SELECT 'videos', id::text, title, description FROM videos WHERE status='ready'
UNION ALL SELECT 'posts', id::text, left(text,200), text FROM posts WHERE deleted_at IS NULL AND hidden_at IS NULL
UNION ALL SELECT 'hikes', id::text, title, place || ' ' || meeting_point || ' ' || description FROM events WHERE kind='hike'
UNION ALL SELECT 'articles', id::text, title, body FROM articles WHERE status='published' AND hidden_at IS NULL
UNION ALL SELECT 'routes', id::text, title, public_note FROM routes WHERE public AND deleted_at IS NULL AND hidden_at IS NULL;

CREATE FUNCTION enqueue_search_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entity text;
BEGIN
  IF TG_OP='DELETE' THEN entity=OLD.id::text; ELSE entity=NEW.id::text; END IF;
  INSERT INTO search_index_queue(kind,entity_id) VALUES(TG_ARGV[0],entity)
  ON CONFLICT(kind,entity_id) DO UPDATE SET revision=nextval('search_index_revision');
  RETURN NULL;
END $$;
CREATE TRIGGER search_users AFTER INSERT OR DELETE OR UPDATE OF username,first_name,last_name,banned_at,deleted_at ON users FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('users');
CREATE TRIGGER search_communities AFTER INSERT OR DELETE OR UPDATE OF slug,name,description,hidden_at ON communities FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('communities');
CREATE TRIGGER search_tracks AFTER INSERT OR DELETE OR UPDATE OF artist,title,removed_at ON tracks FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('tracks');
CREATE TRIGGER search_videos AFTER INSERT OR DELETE OR UPDATE OF title,description,status ON videos FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('videos');
CREATE TRIGGER search_posts AFTER INSERT OR DELETE OR UPDATE OF text,deleted_at,hidden_at ON posts FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('posts');
CREATE TRIGGER search_hikes AFTER INSERT OR DELETE OR UPDATE OF title,place,meeting_point,description,kind ON events FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('hikes');
CREATE TRIGGER search_articles AFTER INSERT OR DELETE OR UPDATE OF title,body,status,hidden_at ON articles FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('articles');
CREATE TRIGGER search_routes AFTER INSERT OR DELETE OR UPDATE OF title,public_note,public,deleted_at,hidden_at ON routes FOR EACH ROW EXECUTE FUNCTION enqueue_search_change('routes');

INSERT INTO search_index_queue(kind,entity_id) SELECT kind,entity_id FROM search_documents;
