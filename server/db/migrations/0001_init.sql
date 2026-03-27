-- Users
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT,
  default_chat_model TEXT,
  default_image_model TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Conversations
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  model_id TEXT NOT NULL,
  style_preset TEXT,
  style_locked TEXT,
  style_custom TEXT,
  total_cost REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);

-- Messages
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL DEFAULT '',
  image_keys TEXT,
  model_id TEXT,
  input_tokens INTEGER DEFAULT 0,
  output_tokens INTEGER DEFAULT 0,
  cost REAL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);

-- Memories
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('auto', 'manual')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memories(user_id);

-- Settings (global key-value, no user FK)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Seed defaults
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('enabled_chat_models', '["openai/gpt-5.3-chat","anthropic/claude-sonnet-4.6","anthropic/claude-opus-4.6","google/gemini-3.1-flash-lite-preview","deepseek/deepseek-v3.2-speciale","deepseek/deepseek-r1-0528","meta-llama/llama-4-maverick","meta-llama/llama-4-scout","minimax/minimax-m2.7"]'),
  ('enabled_image_models', '["google/gemini-3.1-flash-image-preview","openai/gpt-5-image-mini","google/gemini-3-pro-image-preview","openai/gpt-5-image"]'),
  ('default_chat_model', '"openai/gpt-5.3-chat"'),
  ('default_image_model', '"google/gemini-3.1-flash-image-preview"'),
  ('style_presets', '[{"name":"Watercolor","description":"Soft watercolor painting style","prompt":"in watercolor painting style, soft colors, fluid brushstrokes, artistic"},{"name":"Studio Ghibli","description":"Anime style inspired by Studio Ghibli","prompt":"in Studio Ghibli anime style, vibrant colors, whimsical, detailed backgrounds"},{"name":"Pixel Art","description":"Retro pixel art style","prompt":"in pixel art style, 16-bit, retro gaming aesthetic, crisp pixels"},{"name":"Photorealistic","description":"Hyper-realistic photograph style","prompt":"photorealistic, ultra detailed, professional photography, natural lighting"},{"name":"Oil Painting","description":"Classical oil painting style","prompt":"in classical oil painting style, rich colors, visible brushstrokes, dramatic lighting"},{"name":"Comic Book","description":"Bold comic book illustration","prompt":"in comic book illustration style, bold outlines, dynamic composition, vibrant colors"}]');
