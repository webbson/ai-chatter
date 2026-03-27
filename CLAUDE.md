# AI Chatter

Family-friendly LLM chat & image generation UI. SSR on Cloudflare Workers.

## Commands

```bash
pnpm dev              # Dev server on localhost:5173
pnpm build            # Build client + server
pnpm test             # Run tests (vitest)
pnpm run deploy       # Build + wrangler deploy (must use `run` — pnpm treats bare `deploy` as workspace command)
npx tsc --noEmit      # Type check
```

## Stack

- React Router 7 (SSR, framework mode) + Ant Design 6 + React 19
- Cloudflare Workers + D1 (SQLite) + R2 (images)
- OpenRouter as LLM gateway (chat streaming + image generation)
- Auth: Cloudflare Zero Trust (email header), auto-admin in local dev

## Architecture

Single React Router 7 app — loaders/actions access D1 directly.
Two bypass routes in `server/app.ts` handle SSE streaming and R2 image proxy
outside React Router. A `scheduled` handler syncs models from OpenRouter every 6h.

### Key Directories

- `server/db/queries.ts` — **All D1 database queries** (single DB access layer)
- `server/lib/` — OpenRouter client, model sync, message handler, auth
- `server/validation.ts` — Zod schemas for all route input validation + image validation
- `app/routes/` — React Router routes (chat, admin, customize, API resource routes)
- `app/components/` — Shared UI (ModelPicker, MessageBubble, SettingsBar, ImageAttachment, SummarizeModal, ChatHeader, StylePanel)
- `app/hooks/useSSE.ts` — SSE streaming hook with AbortController support
- `server/db/migrations/` — D1 migration SQL files

### Data Flow

- New chat → `chat.tsx` action creates conversation + first message → redirects to `chat.$id.tsx`
- Messages → POST to `/api/conversations/:id/messages` → SSE stream from `messages.server.ts`
- Models → synced from OpenRouter into `models` D1 table (including `supported_parameters` and `input_modalities`), admin enables/disables via settings (per-user restrictions via `user_model_restrictions` allowlist)
- Conversation settings (temperature, aspect ratio, image size, web search, customizations toggle) stored as JSON in `conversations.settings` column, passed through to OpenRouter API
- Personalization: user profiles (`user_profiles` table) + memories → injected as XML tags in system prompt. Per-conversation `customizations` toggle to disable.
- Memory summarization: bookmark button in chat header → sends conversation to cheap model → user reviews/edits draft memories in modal → saves to `memories` table
- Deleting conversations → usage archived to `usage_log` table so admin stats persist
- Admin user management: add users by email (pre-create for Zero Trust), delete users (cascades conversations/memories/restrictions, preserves usage_log), toggle kids account mode
- Kids accounts: admin toggles `is_kids_account` flag on users → safety XML blocks injected into both chat and image system prompts to enforce family-friendly content
- All DB access goes through `server/db/queries.ts` — routes never use `env.DB` directly
- All route action input is validated with zod schemas from `server/validation.ts`

## Database

Cloudflare D1 (SQLite). Tables: `users`, `conversations`, `messages`, `memories`, `user_profiles`, `settings`, `models`, `usage_log`, `user_model_restrictions`.

Run migrations locally (`--local`) or in prod (`--remote`):
```bash
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0001_init.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0002_models_sync.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0003_usage_log.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0004_user_model_restrictions.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0005_advanced_settings.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0006_conversation_favorites.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0007_user_profiles.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0008_message_index.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0009_kids_account.sql
```

## Environment

- `.dev.vars` — `OPENROUTER_API_KEY`, `ADMIN_EMAILS`, `DEV_MODE=true` (see `.dev.vars.example`)
- `wrangler.jsonc` — account ID, D1/R2 bindings, domain (see `wrangler.jsonc.example`)
- Secrets in prod: `wrangler secret put OPENROUTER_API_KEY`

## Gotchas

- Use global wrangler, never add as project dependency
- Use pnpm, not npm or yarn
- `wrangler.jsonc` and `.dev.vars` are gitignored — use the `.example` files
- `__generate__` sentinel in message content triggers assistant response without re-saving user message (used after new chat redirect)
- D1 batch limit is 100 statements — model sync chunks at 80
- Image models identified by `"image"` in OpenRouter's `output_modalities` array
- Model capabilities (`supported_parameters`, `input_modalities`) synced from OpenRouter — UI uses these to show relevant controls (e.g. temperature slider only if model supports it)
- Conversation `settings` JSON column stores per-conversation advanced settings (temperature, aspect_ratio, image_size, web_search, customizations) — NULL means use defaults
- Web search uses OpenRouter plugins API: `plugins: [{ id: "web" }]` — toggled per-conversation
- Image config (aspect_ratio, image_size) sent via `image_config` in OpenRouter request body
- Model type switching (chat↔image) is blocked mid-conversation
- OpenRouter's reported cost takes priority over local price calculation
- Auth requires `DEV_MODE=true` in `.dev.vars` to work locally — without it, missing Zero Trust header returns 401
- `createUser` uses upsert (`INSERT ON CONFLICT`) — parallel loaders can race on first login
- `user_profiles` FK has no `ON DELETE CASCADE` — must delete profile explicitly before deleting a user
- Message insert + cost update use `db.batch()` for atomicity (no race conditions)
- Image uploads validated: MIME whitelist (png/jpeg/gif/webp), 10MB size limit
- SSE streaming supports abort via AbortController — "Stop" button in chat UI
- Ant Design 6: `Space` uses `orientation` not `direction` (deprecated). Check Ant Design 6 migration notes when using components.
- Per-user model restrictions use allowlist semantics: if user has rows in `user_model_restrictions`, those are the ONLY models they can use; no rows = full access
- Usage stats survive conversation deletion via `usage_log` — aggregated by (user, model, day) before delete
