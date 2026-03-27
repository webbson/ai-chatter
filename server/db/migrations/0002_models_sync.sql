-- Models table (synced from OpenRouter)
CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  context_length INTEGER,
  modality TEXT NOT NULL DEFAULT 'text',
  input_price_per_million REAL NOT NULL DEFAULT 0,
  output_price_per_million REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled', 'removed')),
  synced_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed from curated models so the app works before first sync
INSERT OR IGNORE INTO models (id, name, description, modality, input_price_per_million, output_price_per_million, status) VALUES
  ('meta-llama/llama-4-scout', 'Llama 4 Scout', 'Fast and affordable open-source model', 'text', 0.08, 0.30, 'active'),
  ('meta-llama/llama-4-maverick', 'Llama 4 Maverick', 'Strong open-source model, great value', 'text', 0.15, 0.60, 'active'),
  ('minimax/minimax-m2.7', 'MiniMax M2.7', 'Capable budget model with large context', 'text', 0.30, 1.20, 'active'),
  ('google/gemini-3.1-flash-lite-preview', 'Gemini 3.1 Flash Lite', 'Google''s fast and efficient model', 'text', 0.25, 1.50, 'active'),
  ('deepseek/deepseek-v3.2-speciale', 'DeepSeek V3.2 Speciale', 'Strong reasoning, great value', 'text', 0.40, 1.20, 'active'),
  ('deepseek/deepseek-r1-0528', 'DeepSeek R1', 'Reasoning-focused, thinks step by step', 'text', 0.45, 2.15, 'active'),
  ('openai/gpt-5.3-chat', 'GPT-5.3 Chat', 'OpenAI''s latest flagship chat model', 'text', 1.75, 14.0, 'active'),
  ('anthropic/claude-sonnet-4.6', 'Claude Sonnet 4.6', 'Anthropic''s balanced performance model', 'text', 3.0, 15.0, 'active'),
  ('anthropic/claude-opus-4.6', 'Claude Opus 4.6', 'Anthropic''s most capable model', 'text', 5.0, 25.0, 'active'),
  ('google/gemini-3.1-flash-image-preview', 'Gemini 3.1 Flash Image', 'Fast and cheap image generation', 'image', 0.50, 3.0, 'active'),
  ('openai/gpt-5-image-mini', 'GPT-5 Image Mini', 'Good quality image generation', 'image', 2.5, 2.0, 'active'),
  ('google/gemini-3-pro-image-preview', 'Gemini 3 Pro Image', 'Google''s premium image generation', 'image', 2.0, 12.0, 'active'),
  ('openai/gpt-5-image', 'GPT-5 Image', 'Highest quality image generation', 'image', 10.0, 10.0, 'active');
