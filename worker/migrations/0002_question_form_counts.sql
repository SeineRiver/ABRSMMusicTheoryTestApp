ALTER TABLE practice_sessions
  ADD COLUMN question_form_counts_json TEXT NOT NULL DEFAULT '{}';
