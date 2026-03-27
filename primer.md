# AI Chatter — Session Primer

## What This Is
A family-friendly web interface for chatting with LLMs and generating/editing images. Built for non-technical users with smart defaults, plus power-user controls for the admin. SSR on Cloudflare Workers.

## Tech Stack
- **Framework:** React Router 7 (framework mode, SSR)
- **UI:** Ant Design 6, React 19
- **Runtime:** Cloudflare Workers
- **Database:** Cloudflare D1 (SQLite) — ID: `67998a92-4206-413e-8402-4f3fb381dfe9`
- **Image Storage:** Cloudflare R2 (`ai-chatter-images`)
- **LLM Gateway:** OpenRouter (single API key, all models)
- **Auth:** Cloudflare Zero Trust (email from header), auto-admin in local dev
- **Domain:** `ai.stevens.se` (workers.dev disabled)
- **Account ID:** `04aaec171ec0049bf69be79d345fd08a`

## Current State
Fully working SSR app with chat streaming, image generation/editing, cost tracking, style presets, admin dashboard, scheduled model sync, model switching, context tracking, advanced settings, image references, favorites, and personalization (Customize page with agent identity, user profile, memories, and per-conversation customizations toggle). Not yet deployed.

### Architecture
Single React Router 7 app — no separate API server. All DB queries centralized in `server/db/queries.ts`. All route input validated with zod schemas in `server/validation.ts`. Two bypass routes in `server/app.ts` handle SSE streaming and R2 image proxy outside React Router. A `scheduled` handler syncs models from OpenRouter every 6h via cron.

### Key Files
- `server/app.ts` — Worker entry point (fetch + scheduled handlers)
- `server/db/queries.ts` — **All D1 database queries** (centralized DB access layer)
- `server/validation.ts` — Zod schemas for all route input + image validation + conversation settings + user profile
- `server/lib/models.ts` — Model types, hardcoded fallbacks, tier computation, cost calculation
- `server/lib/sync-models.ts` — OpenRouter model sync
- `server/lib/openrouter.ts` — OpenRouter streaming + image generation + XML system prompt builder
- `server/lib/messages.server.ts` — SSE message handler (loads user profile + memories, builds personalized system prompt)
- `server/lib/auth.server.ts` — Zero Trust auth helper
- `app/routes/layout.tsx` — Sidebar layout with conversation list (favorites/recent sections, collapsible)
- `app/routes/chat.tsx` — New chat (full-width model picker, Chat/Image toggle, collapsible settings)
- `app/routes/chat.$id.tsx` — Existing chat (SSE streaming, model switcher, SettingsBar, context bar, summarize modal)
- `app/routes/customize.tsx` — Customize page (agent identity, user info, memories)
- `app/routes/api.summarize.ts` — Conversation summarization API (non-streaming, returns memory drafts)
- `app/routes/admin.settings.tsx` — Model management, sync, presets, memory summary model config
- `app/routes/admin.tsx` — Admin dashboard with stats
- `app/components/ChatHeader.tsx` — Chat header (title editing, model switcher, context bar, cost, bookmark button)
- `app/components/SummarizeModal.tsx` — Modal for reviewing/editing AI-generated memory drafts
- `app/components/SettingsBar.tsx` — In-conversation settings bar (temperature, web search, customizations toggle)
- `app/components/MessageBubble.tsx` — Message display with markdown, syntax highlighting, code copy, image zoom
- `app/components/ImageAttachment.tsx` — Image file picker and paste handler
- `app/hooks/useSSE.ts` — SSE streaming hook with AbortController + cancel support

### Database Tables
- `users`, `conversations` (incl. `settings` JSON column, `is_favorite` column), `messages`, `memories`, `user_profiles`, `settings`
- `models` — synced from OpenRouter with id, name, description, context_length, modality, pricing, status, `supported_parameters`, `input_modalities`
- `usage_log`, `user_model_restrictions`

### What Changed This Session
Replaced the Memories page with a Customize page and added AI-powered memory creation:

1. **Customize page** (`/customize`) — Replaces `/memories`. Three stacked card sections: Agent Identity (name + persona), About You (name, role, about me, preferences with char limits), and Memories (CRUD list with source tags). Profile fields auto-save on blur with debounce.
2. **User profiles** — New `user_profiles` table (migration 0007). Stores agent persona and user info per user. Queries: `getUserProfile`, `upsertUserProfile`.
3. **XML system prompt** — System prompt now uses XML tags (`<agent>`, `<user>`, `<memories>`) for structured context injection. Empty sections omitted. Falls back to generic prompt when no profile exists.
4. **Per-conversation customizations toggle** — "Customize" switch in SettingsBar. When off, system prompt uses generic fallback (no persona/user/memories). Stored as `customizations` boolean in conversation settings JSON.
5. **Memory summarization** — Bookmark icon in chat header opens SummarizeModal. Posts to `/api/conversations/:id/summarize` which sends history to a configurable cheap model (admin setting `memory_summary_model`). AI generates 2-4 memory bullet points, user reviews/edits in modal before saving.
6. **Admin memory model setting** — New "Memory" card in admin settings to select the summarization model from enabled chat models.
7. **Navigation** — Sidebar link renamed "Memories" → "Customize" with `UserOutlined` icon.

### Local Dev
- `pnpm dev` starts React Router dev server on port 5173
- `.dev.vars` at project root with `OPENROUTER_API_KEY` and `ADMIN_EMAILS`
- `wrangler.jsonc` from `wrangler.jsonc.example` (add account ID, D1 database ID)
- D1 migrations (0001-0007):
  - `wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0001_init.sql`
  - through to `0007_user_profiles.sql`

### Known Decisions
- Memories: manual CRUD + AI-assisted from conversations (fully automated was rejected as excessive)
- Vectorize planned for future — D1 schema is ready, no changes needed when adding semantic search
- `__generate__` sentinel value triggers assistant response without re-saving user message after redirect
- Model type switching (chat↔image) blocked mid-conversation
- All DB access must go through `server/db/queries.ts` — no raw `env.DB` in routes
- All route action input validated with zod schemas from `server/validation.ts`
- Conversation settings stored as JSON blob for extensibility (avoids migration per new setting)
- SettingsBar controls shown conditionally based on model's `supported_parameters` from DB
- System prompt uses XML tags for clean section separation; generic fallback when nothing is configured

## Next Steps
1. Deploy: run all remote D1 migrations (0001-0007), `pnpm deploy`
2. Trigger model sync, configure memory summary model in admin settings
3. Set up Cloudflare Zero Trust application for `ai.stevens.se`
4. Test all features in production
5. Polish: loading states, error toasts, mobile responsiveness
6. Future: Vectorize for semantic memory search, tool calling support

## Open Blockers
- None
