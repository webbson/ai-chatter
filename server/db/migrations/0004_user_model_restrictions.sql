-- Per-user model restrictions (allowlist semantics)
-- If a user has rows here, they can ONLY use those models.
-- If no rows, they have access to all globally enabled models.
CREATE TABLE IF NOT EXISTS user_model_restrictions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  PRIMARY KEY (user_id, model_id)
);
CREATE INDEX IF NOT EXISTS idx_umr_user ON user_model_restrictions(user_id);
