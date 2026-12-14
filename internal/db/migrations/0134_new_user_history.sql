-- Old accounts without a preference may have deliberately erased their history.
-- Create the default only at registration, never on login, upgrade or search.
CREATE FUNCTION set_new_user_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO search_history_preferences(user_id) VALUES (NEW.id);
    RETURN NEW;
END $$;
CREATE TRIGGER new_user_history AFTER INSERT ON users
    FOR EACH ROW WHEN (NEW.system_identity IS NULL)
    EXECUTE FUNCTION set_new_user_history();
