# AI Chatter

Family-friendly LLM chat and image generation UI, built for small groups. Server-side rendered on Cloudflare Workers.

## Features

- **Multi-model chat** — pick from any model available on OpenRouter (auto-synced every 6 hours)
- **Image generation** — supports image models via OpenRouter with configurable aspect ratio and size
- **Image attachments** — upload images to include in conversations (vision-capable models)
- **Web search** — toggle per-conversation web search via OpenRouter plugins
- **Personalization** — user profiles and AI memories injected into system prompts, toggleable per conversation
- **Memory summarization** — bookmark a conversation to generate reusable AI memories from it
- **Per-conversation settings** — temperature, web search, image config, customizations toggle
- **Admin panel** — manage users, enable/disable models, per-user model restrictions, usage stats
- **Streaming responses** — SSE-based with abort support
- **Favorites** — star conversations for quick access

## Stack

- [React Router 7](https://reactrouter.com/) (SSR, framework mode) + [Ant Design 6](https://ant.design/) + React 19
- [Cloudflare Workers](https://developers.cloudflare.com/workers/) + [D1](https://developers.cloudflare.com/d1/) (SQLite) + [R2](https://developers.cloudflare.com/r2/) (image storage)
- [OpenRouter](https://openrouter.ai/) as LLM gateway
- Auth: [Cloudflare Zero Trust](https://developers.cloudflare.com/cloudflare-one/) (email header)

## Security

**This app must be deployed behind Cloudflare Zero Trust (Access).** It does not have its own login system — it relies on Zero Trust to authenticate users via the `Cf-Access-Authenticated-User-Email` header. Without Zero Trust, anyone can access the app and use your OpenRouter API key.

Set up a Zero Trust Access application for your domain and restrict it to allowed email addresses. Users must be pre-added in the admin panel (or via `ADMIN_EMAILS` env var) before they can use the app.

In local development, auth is bypassed and all users are treated as admin.

## Setup

### Prerequisites

- [Node.js](https://nodejs.org/) 20+
- [pnpm](https://pnpm.io/)
- [Wrangler](https://developers.cloudflare.com/workers/wrangler/) (installed globally)
- A Cloudflare account with Workers, D1, and R2 enabled
- An [OpenRouter](https://openrouter.ai/) API key

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment

Copy the example files and fill in your values:

```bash
cp .dev.vars.example .dev.vars
cp wrangler.jsonc.example wrangler.jsonc
```

- `.dev.vars` — set `OPENROUTER_API_KEY`, `ADMIN_EMAILS`, and keep `DEV_MODE=true` (enables local dev without Zero Trust)
- `wrangler.jsonc` — set your Cloudflare account ID, D1 database ID, R2 bucket name, and domain

### 3. Create D1 database and R2 bucket

```bash
wrangler d1 create ai-chatter-db
wrangler r2 bucket create ai-chatter-images
```

Update `wrangler.jsonc` with the D1 database ID from the output.

### 4. Run migrations

```bash
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0001_init.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0002_models_sync.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0003_usage_log.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0004_user_model_restrictions.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0005_advanced_settings.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0006_conversation_favorites.sql
wrangler d1 execute ai-chatter-db --local --file=server/db/migrations/0007_user_profiles.sql
```

For production, replace `--local` with `--remote`.

### 5. Run locally

```bash
pnpm dev
```

The app runs at `http://localhost:5173`. In local dev, auth is bypassed and you're automatically an admin.

### Deploy to production

```bash
wrangler secret put OPENROUTER_API_KEY
pnpm run deploy
```

Set up a Cloudflare Zero Trust Access application for your domain before making it publicly accessible.

## License

MIT
