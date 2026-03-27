CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  agent_name TEXT,
  agent_persona TEXT,
  user_name TEXT,
  user_role TEXT,
  user_about TEXT,
  user_preferences TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
