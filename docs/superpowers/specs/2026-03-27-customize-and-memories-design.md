# Customize Page & Memory Rework

## Context

The current Memories page is minimal — manual-only CRUD for text memories injected into every conversation. This redesign replaces it with a **Customize page** that centralizes all personalization: agent identity, user info, and memories. It also adds AI-powered memory creation from conversations and structured system prompt injection using XML tags.

**Goals:**
- Give users control over the assistant's personality and tone (global agent persona)
- Provide structured + freeform user context the model can reference
- Replace fully-automated memories with a user-initiated, AI-assisted flow
- Inject all personalization into a well-structured system prompt
- Design for future Vectorize integration without breaking changes

## Data Model

### New `user_profiles` table

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `user_id` | TEXT | PK, FK → users | One row per user |
| `agent_name` | TEXT | nullable | Display name for the agent (e.g. "Luna") |
| `agent_persona` | TEXT | nullable, max 500 chars | Tone/identity instructions |
| `user_name` | TEXT | nullable | User's preferred name |
| `user_role` | TEXT | nullable, max 100 chars | What they do |
| `user_about` | TEXT | nullable, max 300 chars | Freeform about me |
| `user_preferences` | TEXT | nullable, max 300 chars | Freeform preferences/notes |
| `created_at` | TEXT | NOT NULL | ISO timestamp |
| `updated_at` | TEXT | NOT NULL | ISO timestamp |

Migration: `server/db/migrations/0007_user_profiles.sql`

### Existing tables — no changes

- **`memories`** table stays as-is (id, user_id, content, source, timestamps)
- **`conversations.settings`** JSON column gains one new key: `customizations` (boolean, default true) — no migration needed

### New admin setting

- `memory_summary_model` in the `settings` table — the model ID used for conversation summarization (e.g. `google/gemini-2.0-flash-001`)

## Customize Page (`/customize`)

Replaces the current `/memories` route. Three stacked card sections:

### Section 1: Agent Identity
- **Agent name** — text input, optional, max 50 chars
- **Persona / Tone** — textarea, optional, max 500 chars, with character counter
- Helper text: *"Describe how the assistant should behave — tone, style, personality"*

### Section 2: About You
- **Name** — text input, max 50 chars
- **Role** — text input, max 100 chars
- Two freeform textareas with character counters:
  - **About me** — max 300 chars
  - **Preferences** — max 300 chars

### Section 3: Memories
- List of existing memories with edit/delete actions (same as current Memories page)
- "Add memory" button for manual creation
- Each memory shows source tag (manual = blue, auto = green)
- Empty state: *"No memories yet. Use the bookmark icon in a conversation to save memories."*

**Save behavior:** Auto-save on blur/change (debounced) for profile fields. Memories use explicit save/delete actions as they do today.

### Navigation
- Sidebar: rename "Memories" → "Customize", change icon to `UserOutlined`
- Route: `/customize`
- Delete `/memories` route

## Memory Creation from Conversations

### Button placement
- Bookmark icon in the conversation header bar (alongside model picker, settings)
- Tooltip: "Save as memory"

### Flow
1. User clicks bookmark icon in conversation header
2. Frontend sends POST to `/api/conversations/:id/summarize`
3. Server loads conversation history + sends to the configured `memory_summary_model` via OpenRouter (non-streaming — needs full response before showing modal)
4. Prompt: *"Extract 2-4 key facts worth remembering about the user from this conversation. Return each fact as a single concise sentence, one per line. Only include facts about the user, their preferences, or important context — not conversation topics."*
5. Response parsed into individual bullet points
6. Frontend shows a **modal** with:
   - Editable list of draft memories (each in a text input)
   - Delete button per item
   - "Add another" button
   - Save / Cancel buttons
7. On save, each item → `memories` table with `source = 'auto'`

### Admin configuration
- New setting: `memory_summary_model` — selectable from enabled chat models
- Added to admin settings page in a new "Memory" section

## System Prompt Construction

When a conversation message is sent, build the system prompt from the user's profile and memories using XML tags:

```xml
<agent>
  <name>Luna</name>
  <persona>You are friendly, casual, and concise. Use simple language.</persona>
</agent>

<user>
  <name>Tom</name>
  <role>Software engineer</role>
  <about>I build web apps on Cloudflare Workers. Father of two.</about>
  <preferences>Keep answers concise. Prefer TypeScript examples.</preferences>
</user>

<memories>
  <memory>Prefers TypeScript over JavaScript</memory>
  <memory>Works on Cloudflare Workers projects</memory>
  <memory>Has 2 kids who use the image generation feature</memory>
</memories>
```

**Rules:**
- Empty fields are omitted (no empty tags)
- Empty sections are omitted entirely
- If no profile and no memories exist, fall back to current generic system prompt: *"You are a helpful, knowledgeable assistant. Be concise and clear."*
- If conversation setting `customizations = false`, skip all XML sections and use the generic prompt
- Image model prompts: XML sections are prepended before the existing image-specific instructions
- Memory limit: 20 most recent (same as current)

### Per-conversation opt-out
- New toggle in conversation settings bar: "Use customizations" (default: on)
- Stored as `customizations: boolean` in the `conversations.settings` JSON
- When off, system prompt uses the generic fallback

## Key Files to Modify

| File | Changes |
|------|---------|
| `server/db/migrations/0007_user_profiles.sql` | New migration |
| `server/db/queries.ts` | Add `getUserProfile`, `upsertUserProfile` queries |
| `server/validation.ts` | Add profile validation schema, summarize schema |
| `server/lib/openrouter.ts` | Rewrite `buildSystemPrompt` / `buildImageSystemPrompt` to use XML structure |
| `server/lib/messages.server.ts` | Load user profile alongside memories, pass to prompt builder |
| `app/routes/customize.tsx` | New route (replaces `memories.tsx`) |
| `app/routes/memories.tsx` | Delete |
| `app/routes/api.summarize.ts` | New API route for conversation summarization |
| `app/routes/layout.tsx` | Update sidebar nav link |
| `app/routes/chat.$id.tsx` | Add bookmark button to header, add customizations toggle to settings |
| `app/routes/admin.settings.tsx` | Add memory summary model selector |
| `app/components/SummarizeModal.tsx` | New modal for reviewing/editing draft memories |

## Vectorize-Readiness

The design is ready for future Vectorize integration:
- Memories stay in D1 as the source of truth
- When Vectorize is added: embed memories on save, query by relevance instead of recency
- No schema changes needed — add a Vectorize index alongside D1
- The XML `<memories>` section stays the same, just populated differently

## Verification

1. **Profile CRUD**: Create/update profile fields on Customize page, verify they persist on reload
2. **System prompt**: Send a message, verify XML tags appear correctly in the OpenRouter request (check server logs or network tab)
3. **Customizations toggle**: Turn off in conversation settings, verify system prompt falls back to generic
4. **Memory summarization**: Open a conversation with several messages, click bookmark, verify modal shows reasonable draft memories
5. **Save memories**: Edit/delete draft items in modal, save, verify they appear on Customize page with `auto` source tag
6. **Empty state**: New user with no profile — verify generic system prompt is used
7. **Image models**: Verify XML sections work correctly with image generation prompts
8. **Type check**: `npx tsc --noEmit` passes
9. **Navigation**: Sidebar shows "Customize" link, old `/memories` URL no longer works
