ALTER TABLE reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_type_check
 CHECK (target_type IN ('post','comment','message','user','community','track','video','document','route','companion','route_point','article','review'));
