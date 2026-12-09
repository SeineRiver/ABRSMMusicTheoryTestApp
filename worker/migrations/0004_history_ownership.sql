-- Protect existing IDs without rebuilding tables or deleting legacy rows.
ALTER TABLE practice_sessions ADD COLUMN revision_at TEXT;

CREATE TRIGGER practice_session_owner_immutable
BEFORE UPDATE OF user_id ON practice_sessions
WHEN OLD.user_id <> NEW.user_id
BEGIN
  SELECT RAISE(ABORT, 'Practice session owner cannot change');
END;

CREATE TRIGGER practice_attempt_owner_immutable
BEFORE UPDATE OF user_id, session_id ON practice_attempts
WHEN OLD.user_id <> NEW.user_id OR OLD.session_id <> NEW.session_id
BEGIN
  SELECT RAISE(ABORT, 'Practice attempt ownership cannot change');
END;

CREATE TRIGGER practice_attempt_requires_owned_session
BEFORE INSERT ON practice_attempts
WHEN NOT EXISTS (
  SELECT 1 FROM practice_sessions
  WHERE id = NEW.session_id AND user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Practice attempt requires an owned session');
END;

CREATE INDEX practice_sessions_user_page_idx
  ON practice_sessions (user_id, started_at DESC, id DESC);

CREATE INDEX practice_attempts_user_page_idx
  ON practice_attempts (user_id, attempted_at DESC, id DESC);
