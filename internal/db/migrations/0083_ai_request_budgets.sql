CREATE TABLE ai_requests (
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id text NOT NULL,
 month date NOT NULL,
 reserved_microusd bigint NOT NULL CHECK(reserved_microusd>0),
 PRIMARY KEY(user_id,request_id)
);
CREATE INDEX ai_requests_month ON ai_requests(month);
