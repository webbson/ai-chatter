-- Add model capabilities (synced from OpenRouter)
ALTER TABLE models ADD COLUMN supported_parameters TEXT;  -- JSON array: ["temperature","tools",...]
ALTER TABLE models ADD COLUMN input_modalities TEXT;      -- JSON array: ["text","image",...]

-- Add conversation-level advanced settings (JSON blob for extensibility)
ALTER TABLE conversations ADD COLUMN settings TEXT;       -- JSON: {temperature, aspect_ratio, image_size, web_search}
