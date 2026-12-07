ALTER TABLE practice_sessions
  ADD COLUMN question_skill_counts_json TEXT NOT NULL DEFAULT '{}';

ALTER TABLE practice_sessions
  ADD COLUMN practice_type TEXT NOT NULL DEFAULT 'test';

ALTER TABLE practice_sessions
  ADD COLUMN focus_skills_json TEXT NOT NULL DEFAULT '[]';
