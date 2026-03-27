# AI Chatter — Design Spec

## Context

A family-friendly web interface for interacting with LLMs and generating images. The app is designed for non-technical users with smart defaults, while exposing power-user controls (model selection, cost details) for the admin. Hosted on Cloudflare Workers, protected by Cloudflare Zero Trust (auth via header).

## Tech Stack

- **Frontend:** React 19, React Router, Ant Design 6, Vite 8
- **Backend:** Cloudflare Worker (Hono framework)
- **Database:** Cloudflare D1 (SQLite)
- **Object Storage:** Cloudflare R2 (generated images)
- **LLM Gateway:** OpenRouter (single API key, unified billing, pricing metadata)
- **Auth:** Cloudflare Zero Trust — `Cf-Access-Authenticated-User-Email` header
- **Package Manager:** pnpm

## Architecture

```
Browser (React SPA)
    |
    | HTTPS (Zero Trust)
    |
Cloudflare Worker (Hono)
    |--- D1 (conversations, messages, memories, users, settings)
    |--- R2 (generated images)
    |--- OpenRouter API (LLM + image generation)
```

Monorepo structure:
- `app/` — React SPA (Vite 8 build, served by worker)
- `worker/` — Cloudflare Worker (API + static asset serving)

## Auth

- Zero Trust handles authentication before requests reach the worker
- Worker reads `Cf-Access-Authenticated-User-Email` header
- On first request, a user record is created automatically
- Admin access: if user email is in `ADMIN_EMAILS` env var (comma-separated)

## Data Model (D1)

### `users`
| Column | Type | Notes |
|--------|------|-------|
| id | TEXT PK | ULID |
| email | TEXT UNIQUE | From Zero Trust header |
| display_name | TEXT | Editable by user |
| default_chat_model | TEXT | Nullable, overrides global default |
| default_image_model | TEXT | Nullable, overrides global default |
| created_at | TEXT | ISO 8601 |
| updated_at | TEXT | ISO 8601 |

### `conversations`
| Column | Type | Notes |
|--------|------|-------|
| id | TEXT PK | ULID |
| user_id | TEXT FK | References users.id |
| title | TEXT | Auto-generated: first user message truncated to 50 chars, editable |
| model_id | TEXT | OpenRouter model ID |
| style_preset | TEXT | Nullable, active style preset name |
| style_locked | TEXT | Nullable, JSON style descriptors from a generated image |
| style_custom | TEXT | Nullable, user-edited style text |
| total_cost | REAL | Running total, updated per message |
| created_at | TEXT | ISO 8601 |
| updated_at | TEXT | ISO 8601 |

### `messages`
| Column | Type | Notes |
|--------|------|-------|
| id | TEXT PK | ULID |
| conversation_id | TEXT FK | References conversations.id |
| role | TEXT | 'user', 'assistant', 'system' |
| content | TEXT | Message text / prompt |
| image_keys | TEXT | Nullable, JSON array of R2 keys |
| model_id | TEXT | Model used for this response |
| input_tokens | INTEGER | From OpenRouter response |
| output_tokens | INTEGER | From OpenRouter response |
| cost | REAL | Calculated from tokens + model pricing |
| created_at | TEXT | ISO 8601 |

### `memories`
| Column | Type | Notes |
|--------|------|-------|
| id | TEXT PK | ULID |
| user_id | TEXT FK | References users.id |
| content | TEXT | Memory entry text |
| source | TEXT | 'auto' or 'manual' |
| created_at | TEXT | ISO 8601 |
| updated_at | TEXT | ISO 8601 |

### `settings`
| Column | Type | Notes |
|--------|------|-------|
| key | TEXT PK | Setting identifier |
| value | TEXT | JSON-encoded value |

Settings keys:
- `enabled_chat_models` — JSON array of enabled model IDs
- `enabled_image_models` — JSON array of enabled model IDs
- `default_chat_model` — model ID string
- `default_image_model` — model ID string
- `style_presets` — JSON array of `{ name, description, prompt }` objects

## Curated Model List

### Chat Models
| Model | ID | Input $/M | Output $/M | Tier |
|-------|----|-----------|------------|------|
| Llama 4 Scout | `meta-llama/llama-4-scout` | $0.08 | $0.30 | Budget |
| Llama 4 Maverick | `meta-llama/llama-4-maverick` | $0.15 | $0.60 | Budget |
| MiniMax M2.7 | `minimax/minimax-m2.7` | $0.30 | $1.20 | Budget |
| DeepSeek V3.2 Speciale | `deepseek/deepseek-v3.2-speciale` | $0.40 | $1.20 | Mid |
| DeepSeek R1 0528 | `deepseek/deepseek-r1-0528` | $0.45 | $2.15 | Mid (reasoning) |
| Gemini 3.1 Flash Lite | `google/gemini-3.1-flash-lite-preview` | $0.25 | $1.50 | Mid |
| GPT-5.3 Chat | `openai/gpt-5.3-chat` | $1.75 | $14.00 | Premium |
| Claude Sonnet 4.6 | `anthropic/claude-sonnet-4.6` | $3.00 | $15.00 | Premium |
| Claude Opus 4.6 | `anthropic/claude-opus-4.6` | $5.00 | $25.00 | Premium |

### Image Models
| Model | ID | Input $/M | Output $/M |
|-------|----|-----------|------------|
| Gemini 3.1 Flash Image | `google/gemini-3.1-flash-image-preview` | $0.50 | $3.00 |
| GPT-5 Image Mini | `openai/gpt-5-image-mini` | $2.50 | $2.00 |
| Gemini 3 Pro Image | `google/gemini-3-pro-image-preview` | $2.00 | $12.00 |
| GPT-5 Image | `openai/gpt-5-image` | $10.00 | $10.00 |

Model pricing is hardcoded in the curated list and can be periodically updated. Admin toggles visibility and defaults from the admin settings page.

## API Routes

All routes prefixed with `/api`. Auth middleware on every request reads the Zero Trust header and resolves/creates the user.

### Chat
- `GET /api/conversations` — list user's conversations (paginated)
- `POST /api/conversations` — create conversation `{ model_id }`
- `GET /api/conversations/:id` — conversation with messages
- `DELETE /api/conversations/:id` — delete conversation and messages
- `PATCH /api/conversations/:id` — update title, model, style settings
- `POST /api/conversations/:id/messages` — send message, returns SSE stream

### Memory
- `GET /api/memories` — list user's memories
- `POST /api/memories` — create memory `{ content }`
- `PUT /api/memories/:id` — update memory
- `DELETE /api/memories/:id` — delete memory

### Models
- `GET /api/models` — returns enabled models grouped by type (chat/image) with pricing

### User
- `GET /api/me` — current user profile
- `PATCH /api/me` — update display name, default models

### Admin (gated by ADMIN_EMAILS env var)
- `GET /api/admin/stats` — global stats (total spend, per-user, per-model, over time)
- `GET /api/admin/users` — user list with usage stats
- `GET /api/admin/settings` — current app settings
- `PUT /api/admin/settings` — update enabled models, defaults, presets

### Images
- `GET /api/images/:key` — serve image from R2 (proxied through worker for auth)

## Streaming & Cost Tracking

1. Client sends message via `POST /api/conversations/:id/messages`
2. Worker builds the prompt: system prompt (with user memories injected) + conversation history + new message
3. For image conversations: style descriptors (preset/locked/custom) are prepended to the user's prompt
4. Worker calls OpenRouter with `stream: true`
5. Response chunks are piped to client via SSE
6. On stream completion, OpenRouter returns `usage` (input/output tokens)
7. Worker calculates cost from tokens * model pricing, stores message + cost in D1
8. For image responses: base64 image data is decoded, stored in R2, R2 key saved in message
9. Final SSE event includes `{ cost, input_tokens, output_tokens }`

## Memory System

- **Auto-extraction:** After each assistant response, the worker can extract notable facts (using a lightweight LLM call or heuristic) and store as auto memories. This is a stretch goal — start with manual-only.
- **Injection:** On each message send, user's memories are formatted and injected into the system prompt: `"Things to know about this user: ..."`.
- **Management:** Users see their memories at `/memories`, can add, edit, or delete entries.

## Image Generation & Style System

### Style Presets
Admin-configured list stored in settings. Each preset has:
- `name` — display name (e.g., "Watercolor", "Studio Ghibli", "Pixel Art")
- `description` — shown to user
- `prompt` — text prepended to image generation requests

### Style Locking
When a user generates an image they like:
1. Click "Use this style" on the image
2. The system stores the full prompt (including any preset) as `style_locked` on the conversation
3. All subsequent image generations in that conversation prepend the locked style

### Manual Style Editing
- Users can view and edit the active style text in the StylePanel
- Changes are saved to `style_custom` on the conversation
- Priority: `style_custom` > `style_locked` > `style_preset`

### Image Modification
- Users can reference previous images in follow-up messages ("make the sky more blue", "add a cat")
- The previous image + modification prompt are sent to the image model
- Conversation context maintains the image thread

## Frontend

### Routes
| Path | Component | Description |
|------|-----------|-------------|
| `/` | Redirect | → `/chat` |
| `/chat` | ChatView | New conversation |
| `/chat/:id` | ChatView | Existing conversation |
| `/memories` | MemoryPage | View/edit personal memories |
| `/admin` | AdminDashboard | Global stats (admin only) |
| `/admin/settings` | AdminSettings | Model/preset management (admin only) |

### Layout
Classic sidebar + chat:
- **Sidebar:** Conversation list (newest first), "New Chat" button, nav links (Memories, Admin if applicable), user avatar/email at bottom
- **Main area:** Chat messages, input box at bottom

### Key Components
- `AppLayout` — sidebar + main content shell
- `ConversationList` — sidebar conversation list with search
- `ChatView` — message list, input, model picker, cost display
- `MessageBubble` — renders markdown (react-markdown), code blocks (syntax highlighted), images
- `ModelPicker` — Ant Design Select, grouped by tier, shows price
- `StylePanel` — preset dropdown, locked style indicator, editable text area, clear button
- `ImageMessage` — displays generated image with "Use this style" and "Download" buttons
- `MemoryPage` — Ant Design List with inline editing
- `AdminDashboard` — Ant Design Statistic cards + simple charts (recharts or ant-design-charts)
- `AdminSettings` — toggle switches for models, default selectors, preset CRUD

### UX Principles
- Model picker collapsed by default — non-technical users just type and go
- Cost shown subtly per-message and as conversation total
- Streaming responses render incrementally
- Image generation shows Ant Design Spin, then image inline
- Style bar at top of chat when style is active
- Admin nav item only visible to admin users
- Mobile responsive: sidebar collapses to hamburger menu

## Environment Variables (Worker)

- `OPENROUTER_API_KEY` — OpenRouter API key
- `ADMIN_EMAILS` — comma-separated admin email addresses
- `R2_BUCKET` — R2 bucket binding name

## Verification Plan

1. **Worker builds and deploys:** `wrangler dev` starts locally, serves API and SPA
2. **Auth works:** Mock the Zero Trust header locally, verify user creation
3. **Chat flow:** Create conversation → send message → receive streamed response → verify cost calculation
4. **Image generation:** Select image model → send prompt → verify image stored in R2 and displayed
5. **Style system:** Apply preset → generate image → lock style → generate another → verify consistency
6. **Memory:** Add/edit/delete memories → verify they appear in system prompt
7. **Admin:** Verify admin-only routes are gated → toggle models → verify model picker updates
8. **Cost tracking:** Verify per-message and conversation totals match expected pricing
9. **Mobile:** Verify sidebar collapses and chat is usable on narrow viewports
