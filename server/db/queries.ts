import { ulid } from "ulid";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UserRow {
  id: string;
  email: string;
  display_name: string;
  is_kids_account: number;
}

export interface ConversationRow {
  id: string;
  user_id: string;
  title: string | null;
  model_id: string;
  total_cost: number;
  style_preset: string | null;
  style_locked: number;
  style_custom: string | null;
  settings: string | null;
  is_favorite: number;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  image_keys: string | null;
  model_id: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost: number | null;
  created_at: string;
}

export interface MemoryRow {
  id: string;
  user_id: string;
  content: string;
  source: "auto" | "manual";
  updated_at: string;
}

export interface UserProfileRow {
  user_id: string;
  agent_name: string | null;
  agent_persona: string | null;
  user_name: string | null;
  user_role: string | null;
  user_about: string | null;
  user_preferences: string | null;
  created_at: string;
  updated_at: string;
}

export interface SettingRow {
  key: string;
  value: string;
}

export interface UserBreakdown {
  user_id: string;
  email: string;
  conversation_count: number;
  message_count: number;
  total_cost: number;
}

export interface ModelBreakdown {
  model_id: string;
  message_count: number;
  total_cost: number;
}

export interface DailySpend {
  day: string;
  total: number;
}

export interface DashboardStats {
  totalSpend: number;
  userCount: number;
  messageCount: number;
  imageCount: number;
}

// ─── Users ────────────────────────────────────────────────────────────────────

export async function findUserByEmail(
  db: D1Database,
  email: string,
): Promise<UserRow | null> {
  return db
    .prepare("SELECT id, email, display_name FROM users WHERE email = ?")
    .bind(email)
    .first<UserRow>();
}

export async function createUser(
  db: D1Database,
  email: string,
  displayName: string,
): Promise<string> {
  const id = ulid();
  const result = await db
    .prepare(
      "INSERT INTO users (id, email, display_name) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET email=email RETURNING id",
    )
    .bind(id, email, displayName)
    .first<{ id: string }>();
  return result!.id;
}

// ─── Conversations ────────────────────────────────────────────────────────────

export async function getUserConversations(
  db: D1Database,
  userId: string,
): Promise<Pick<ConversationRow, "id" | "title" | "model_id" | "total_cost" | "is_favorite" | "updated_at">[]> {
  const result = await db
    .prepare(
      "SELECT id, title, model_id, total_cost, is_favorite, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC",
    )
    .bind(userId)
    .all<Pick<ConversationRow, "id" | "title" | "model_id" | "total_cost" | "is_favorite" | "updated_at">>();
  return result.results;
}

export async function getConversation(
  db: D1Database,
  conversationId: string,
  userId: string,
): Promise<ConversationRow | null> {
  return db
    .prepare("SELECT * FROM conversations WHERE id = ? AND user_id = ?")
    .bind(conversationId, userId)
    .first<ConversationRow>();
}

export async function getConversationById(
  db: D1Database,
  conversationId: string,
  userId: string,
): Promise<{ id: string } | null> {
  return db
    .prepare("SELECT id FROM conversations WHERE id = ? AND user_id = ?")
    .bind(conversationId, userId)
    .first<{ id: string }>();
}

export async function createConversation(
  db: D1Database,
  id: string,
  userId: string,
  title: string,
  modelId: string,
  stylePreset: string | null,
  styleCustom: string | null,
  settings: string | null = null,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO conversations (id, user_id, title, model_id, style_preset, style_custom, settings) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, userId, title, modelId, stylePreset, styleCustom, settings)
    .run();
}

export async function updateConversationTitle(
  db: D1Database,
  conversationId: string,
  title: string,
  userId?: string,
): Promise<void> {
  if (userId) {
    await db
      .prepare("UPDATE conversations SET title = ? WHERE id = ? AND user_id = ?")
      .bind(title, conversationId, userId)
      .run();
  } else {
    await db
      .prepare("UPDATE conversations SET title = ? WHERE id = ?")
      .bind(title, conversationId)
      .run();
  }
}

export async function updateConversationModel(
  db: D1Database,
  conversationId: string,
  modelId: string,
): Promise<void> {
  await db
    .prepare(
      "UPDATE conversations SET model_id = ?, updated_at = datetime('now') WHERE id = ?",
    )
    .bind(modelId, conversationId)
    .run();
}

export async function updateConversationStyle(
  db: D1Database,
  conversationId: string,
  stylePreset: string,
  styleCustom: string | null,
): Promise<void> {
  await db
    .prepare(
      "UPDATE conversations SET style_preset = ?, style_custom = ? WHERE id = ?",
    )
    .bind(stylePreset, styleCustom, conversationId)
    .run();
}

export async function toggleConversationFavorite(
  db: D1Database,
  conversationId: string,
  userId?: string,
): Promise<void> {
  const sql = userId
    ? "UPDATE conversations SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END WHERE id = ? AND user_id = ?"
    : "UPDATE conversations SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END WHERE id = ?";
  const stmt = userId
    ? db.prepare(sql).bind(conversationId, userId)
    : db.prepare(sql).bind(conversationId);
  await stmt.run();
}

export async function updateConversationSettings(
  db: D1Database,
  conversationId: string,
  settings: string,
  userId?: string,
): Promise<void> {
  if (userId) {
    await db
      .prepare("UPDATE conversations SET settings = ? WHERE id = ? AND user_id = ?")
      .bind(settings, conversationId, userId)
      .run();
  } else {
    await db
      .prepare("UPDATE conversations SET settings = ? WHERE id = ?")
      .bind(settings, conversationId)
      .run();
  }
}

export async function deleteConversation(
  db: D1Database,
  conversationId: string,
  userId: string,
): Promise<void> {
  // Archive usage data before deleting
  const aggregated = await db
    .prepare(
      `SELECT model_id, DATE(created_at) as day,
       COUNT(*) as message_count,
       COALESCE(SUM(input_tokens), 0) as input_tokens,
       COALESCE(SUM(output_tokens), 0) as output_tokens,
       COALESCE(SUM(cost), 0) as cost
       FROM messages WHERE conversation_id = ? AND model_id IS NOT NULL
       GROUP BY model_id, DATE(created_at)`,
    )
    .bind(conversationId)
    .all<{
      model_id: string;
      day: string;
      message_count: number;
      input_tokens: number;
      output_tokens: number;
      cost: number;
    }>();

  const rows = aggregated.results ?? [];

  // Build all statements: archive inserts + deletes, executed atomically in batches
  const archiveStatements = rows.map((r) =>
    db
      .prepare(
        "INSERT INTO usage_log (id, user_id, model_id, message_count, input_tokens, output_tokens, cost, day) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(ulid(), userId, r.model_id, r.message_count, r.input_tokens, r.output_tokens, r.cost, r.day),
  );

  const deleteStatements = [
    db.prepare("DELETE FROM messages WHERE conversation_id = ?").bind(conversationId),
    db.prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").bind(conversationId, userId),
  ];

  const allStatements = [...archiveStatements, ...deleteStatements];
  for (let i = 0; i < allStatements.length; i += 80) {
    await db.batch(allStatements.slice(i, i + 80));
  }
}

// ─── Messages ─────────────────────────────────────────────────────────────────

export async function getConversationMessages(
  db: D1Database,
  conversationId: string,
): Promise<MessageRow[]> {
  const result = await db
    .prepare(
      "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC",
    )
    .bind(conversationId)
    .all<MessageRow>();
  return result.results;
}

export async function getConversationHistory(
  db: D1Database,
  conversationId: string,
  limit = 50,
): Promise<{ role: string; content: string; image_keys: string | null }[]> {
  const result = await db
    .prepare(
      "SELECT role, content, image_keys FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT ?",
    )
    .bind(conversationId, limit)
    .all<{ role: string; content: string; image_keys: string | null }>();
  return result.results ?? [];
}

export async function getConversationImageKeys(
  db: D1Database,
  conversationId: string,
): Promise<{ image_keys: string }[]> {
  const result = await db
    .prepare(
      "SELECT image_keys FROM messages WHERE conversation_id = ? AND image_keys IS NOT NULL",
    )
    .bind(conversationId)
    .all<{ image_keys: string }>();
  return result.results;
}

export async function createMessage(
  db: D1Database,
  params: {
    id: string;
    conversationId: string;
    role: "user" | "assistant";
    content: string;
    imageKeys?: string | null;
    modelId?: string | null;
    inputTokens?: number | null;
    outputTokens?: number | null;
    cost?: number | null;
  },
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO messages (id, conversation_id, role, content, image_keys, model_id, input_tokens, output_tokens, cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      params.id,
      params.conversationId,
      params.role,
      params.content,
      params.imageKeys ?? null,
      params.modelId ?? null,
      params.inputTokens ?? null,
      params.outputTokens ?? null,
      params.cost ?? null,
    )
    .run();
}

/** Insert assistant message and update conversation cost atomically */
export async function createAssistantMessageWithCost(
  db: D1Database,
  params: {
    id: string;
    conversationId: string;
    content: string;
    imageKeys?: string | null;
    modelId: string;
    inputTokens: number;
    outputTokens: number;
    cost: number;
  },
): Promise<void> {
  await db.batch([
    db
      .prepare(
        "INSERT INTO messages (id, conversation_id, role, content, image_keys, model_id, input_tokens, output_tokens, cost) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        params.id,
        params.conversationId,
        params.content,
        params.imageKeys ?? null,
        params.modelId,
        params.inputTokens,
        params.outputTokens,
        params.cost,
      ),
    db
      .prepare(
        "UPDATE conversations SET total_cost = total_cost + ? WHERE id = ?",
      )
      .bind(params.cost, params.conversationId),
  ]);
}

export async function getConversationTokenCount(
  db: D1Database,
  conversationId: string,
): Promise<number> {
  const result = await db
    .prepare(
      "SELECT COALESCE(SUM(input_tokens), 0) + COALESCE(SUM(output_tokens), 0) AS total_tokens FROM messages WHERE conversation_id = ?",
    )
    .bind(conversationId)
    .first<{ total_tokens: number }>();
  return result?.total_tokens ?? 0;
}

// ─── Memories ─────────────────────────────────────────────────────────────────

export async function getUserMemories(
  db: D1Database,
  userId: string,
): Promise<MemoryRow[]> {
  const result = await db
    .prepare(
      "SELECT * FROM memories WHERE user_id = ? ORDER BY updated_at DESC",
    )
    .bind(userId)
    .all<MemoryRow>();
  return result.results;
}

export async function getUserMemoryContents(
  db: D1Database,
  userId: string,
  limit = 20,
): Promise<{ content: string }[]> {
  const result = await db
    .prepare(
      "SELECT content FROM memories WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    )
    .bind(userId, limit)
    .all<{ content: string }>();
  return result.results ?? [];
}

export async function createMemory(
  db: D1Database,
  userId: string,
  content: string,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO memories (id, user_id, content, source, updated_at) VALUES (?, ?, ?, 'manual', datetime('now'))",
    )
    .bind(ulid(), userId, content)
    .run();
}

export async function updateMemory(
  db: D1Database,
  id: string,
  userId: string,
  content: string,
): Promise<void> {
  await db
    .prepare(
      "UPDATE memories SET content = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?",
    )
    .bind(content, id, userId)
    .run();
}

export async function deleteMemory(
  db: D1Database,
  id: string,
  userId: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM memories WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .run();
}

// ─── Usage Log ───────────────────────────────────────────────────────────────

export async function insertUsageLog(
  db: D1Database,
  userId: string,
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  cost: number,
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  await db
    .prepare(
      "INSERT INTO usage_log (id, user_id, model_id, message_count, input_tokens, output_tokens, cost, day) VALUES (?, ?, ?, 1, ?, ?, ?, ?)",
    )
    .bind(ulid(), userId, modelId, inputTokens, outputTokens, cost, today)
    .run();
}

// ─── User Profiles ───────────────────────────────────────────────────────────

export async function getUserProfile(
  db: D1Database,
  userId: string,
): Promise<UserProfileRow | null> {
  return db
    .prepare("SELECT * FROM user_profiles WHERE user_id = ?")
    .bind(userId)
    .first<UserProfileRow>();
}

export async function upsertUserProfile(
  db: D1Database,
  userId: string,
  profile: {
    agent_name: string | null;
    agent_persona: string | null;
    user_name: string | null;
    user_role: string | null;
    user_about: string | null;
    user_preferences: string | null;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO user_profiles (user_id, agent_name, agent_persona, user_name, user_role, user_about, user_preferences)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         agent_name = excluded.agent_name,
         agent_persona = excluded.agent_persona,
         user_name = excluded.user_name,
         user_role = excluded.user_role,
         user_about = excluded.user_about,
         user_preferences = excluded.user_preferences,
         updated_at = datetime('now')`,
    )
    .bind(
      userId,
      profile.agent_name,
      profile.agent_persona,
      profile.user_name,
      profile.user_role,
      profile.user_about,
      profile.user_preferences,
    )
    .run();
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export async function getAllSettings(
  db: D1Database,
): Promise<SettingRow[]> {
  const result = await db
    .prepare("SELECT key, value FROM settings")
    .all<SettingRow>();
  return result.results;
}

export async function getSetting(
  db: D1Database,
  key: string,
): Promise<string | null> {
  const row = await db
    .prepare("SELECT value FROM settings WHERE key = ?")
    .bind(key)
    .first<{ value: string }>();
  return row?.value ?? null;
}

export async function getSettings(
  db: D1Database,
  keys: string[],
): Promise<Record<string, string>> {
  const placeholders = keys.map(() => "?").join(",");
  const result = await db
    .prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`)
    .bind(...keys)
    .all<SettingRow>();
  return Object.fromEntries(result.results.map((r) => [r.key, r.value]));
}

export async function upsertSetting(
  db: D1Database,
  key: string,
  value: string,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(key, value)
    .run();
}

export async function upsertSettingsBatch(
  db: D1Database,
  entries: { key: string; value: string }[],
): Promise<void> {
  await db.batch(
    entries.map(({ key, value }) =>
      db
        .prepare(
          "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        )
        .bind(key, value),
    ),
  );
}

// ─── Models ───────────────────────────────────────────────────────────────────

export { type ModelRow } from "../lib/models";
import type { ModelRow } from "../lib/models";

export async function getModelFromDB(
  db: D1Database,
  modelId: string,
): Promise<ModelRow | null> {
  return db
    .prepare("SELECT * FROM models WHERE id = ?")
    .bind(modelId)
    .first<ModelRow>();
}

export async function getModelModality(
  db: D1Database,
  modelId: string,
): Promise<string | null> {
  const row = await db
    .prepare("SELECT modality FROM models WHERE id = ?")
    .bind(modelId)
    .first<{ modality: string }>();
  return row?.modality ?? null;
}

export async function getModelName(
  db: D1Database,
  modelId: string,
): Promise<string | null> {
  const row = await db
    .prepare("SELECT name FROM models WHERE id = ?")
    .bind(modelId)
    .first<{ name: string }>();
  return row?.name ?? null;
}

export async function getEnabledModels(
  db: D1Database,
  type: "text" | "image",
  userId?: string,
): Promise<ModelRow[]> {
  const settingKey =
    type === "image" ? "enabled_image_models" : "enabled_chat_models";

  const setting = await db
    .prepare("SELECT value FROM settings WHERE key = ?")
    .bind(settingKey)
    .first<{ value: string }>();

  if (!setting) return [];

  let enabledIds: string[];
  try {
    enabledIds = JSON.parse(setting.value) as string[];
  } catch {
    return [];
  }

  if (enabledIds.length === 0) return [];

  const placeholders = enabledIds.map(() => "?").join(",");
  const result = await db
    .prepare(
      `SELECT * FROM models WHERE id IN (${placeholders}) AND status != 'removed' ORDER BY output_price_per_million ASC`,
    )
    .bind(...enabledIds)
    .all<ModelRow>();

  let models = result.results ?? [];

  // Apply per-user model restrictions (allowlist) if any exist
  if (userId) {
    const restrictions = await getUserModelRestrictions(db, userId);
    if (restrictions.length > 0) {
      const allowed = new Set(restrictions);
      models = models.filter((m) => allowed.has(m.id));
    }
  }

  return models;
}

export async function getAllAvailableModels(
  db: D1Database,
): Promise<ModelRow[]> {
  const result = await db
    .prepare(
      "SELECT * FROM models WHERE status != 'removed' AND input_price_per_million >= 0 AND output_price_per_million >= 0 ORDER BY output_price_per_million ASC",
    )
    .all<ModelRow>();
  return result.results ?? [];
}

// ─── Admin Stats ──────────────────────────────────────────────────────────────

export async function getDashboardStats(
  db: D1Database,
): Promise<DashboardStats> {
  const [
    spendResult,
    archivedSpendResult,
    userCountResult,
    messageCountResult,
    archivedMessageResult,
    imageCountResult,
  ] = await Promise.all([
    db
      .prepare("SELECT COALESCE(SUM(cost), 0) as total FROM messages")
      .first<{ total: number }>(),
    db
      .prepare("SELECT COALESCE(SUM(cost), 0) as total FROM usage_log")
      .first<{ total: number }>(),
    db
      .prepare("SELECT COUNT(*) as count FROM users")
      .first<{ count: number }>(),
    db
      .prepare("SELECT COUNT(*) as count FROM messages")
      .first<{ count: number }>(),
    db
      .prepare(
        "SELECT COALESCE(SUM(message_count), 0) as count FROM usage_log",
      )
      .first<{ count: number }>(),
    db
      .prepare(
        "SELECT COUNT(*) as count FROM messages WHERE image_keys IS NOT NULL",
      )
      .first<{ count: number }>(),
  ]);

  return {
    totalSpend:
      (spendResult?.total ?? 0) + (archivedSpendResult?.total ?? 0),
    userCount: userCountResult?.count ?? 0,
    messageCount:
      (messageCountResult?.count ?? 0) +
      (archivedMessageResult?.count ?? 0),
    imageCount: imageCountResult?.count ?? 0,
  };
}

export async function getUserBreakdown(
  db: D1Database,
): Promise<UserBreakdown[]> {
  const result = await db
    .prepare(
      `SELECT u.id as user_id, u.email, COUNT(DISTINCT c.id) as conversation_count,
       COUNT(m.id) + COALESCE(ul.archived_messages, 0) as message_count,
       COALESCE(SUM(m.cost), 0) + COALESCE(ul.archived_cost, 0) as total_cost
       FROM users u
       LEFT JOIN conversations c ON c.user_id = u.id
       LEFT JOIN messages m ON m.conversation_id = c.id
       LEFT JOIN (
         SELECT user_id, SUM(message_count) as archived_messages, SUM(cost) as archived_cost
         FROM usage_log GROUP BY user_id
       ) ul ON ul.user_id = u.id
       GROUP BY u.id, u.email
       ORDER BY total_cost DESC`,
    )
    .all<UserBreakdown>();
  return result.results;
}

export async function getModelBreakdown(
  db: D1Database,
): Promise<ModelBreakdown[]> {
  const result = await db
    .prepare(
      `SELECT model_id, SUM(message_count) as message_count, SUM(total_cost) as total_cost FROM (
         SELECT model_id, COUNT(*) as message_count, COALESCE(SUM(cost), 0) as total_cost
         FROM messages WHERE model_id IS NOT NULL GROUP BY model_id
         UNION ALL
         SELECT model_id, SUM(message_count) as message_count, SUM(cost) as total_cost
         FROM usage_log GROUP BY model_id
       ) GROUP BY model_id ORDER BY total_cost DESC`,
    )
    .all<ModelBreakdown>();
  return result.results;
}

export async function getDailySpend(
  db: D1Database,
): Promise<DailySpend[]> {
  const result = await db
    .prepare(
      `SELECT day, SUM(total) as total FROM (
         SELECT DATE(created_at) as day, COALESCE(SUM(cost), 0) as total
         FROM messages WHERE created_at >= DATE('now', '-30 days')
         GROUP BY DATE(created_at)
         UNION ALL
         SELECT day, SUM(cost) as total
         FROM usage_log WHERE day >= DATE('now', '-30 days')
         GROUP BY day
       ) GROUP BY day ORDER BY day ASC`,
    )
    .all<DailySpend>();
  return result.results;
}

// ─── User Model Restrictions ─────────────────────────────────────────────────

export async function getUserModelRestrictions(
  db: D1Database,
  userId: string,
): Promise<string[]> {
  const result = await db
    .prepare("SELECT model_id FROM user_model_restrictions WHERE user_id = ?")
    .bind(userId)
    .all<{ model_id: string }>();
  return (result.results ?? []).map((r) => r.model_id);
}

export async function setUserModelRestrictions(
  db: D1Database,
  userId: string,
  modelIds: string[],
): Promise<void> {
  const statements: D1PreparedStatement[] = [
    db
      .prepare("DELETE FROM user_model_restrictions WHERE user_id = ?")
      .bind(userId),
  ];
  for (const id of modelIds) {
    statements.push(
      db
        .prepare(
          "INSERT INTO user_model_restrictions (user_id, model_id) VALUES (?, ?)",
        )
        .bind(userId, id),
    );
  }
  for (let i = 0; i < statements.length; i += 80) {
    await db.batch(statements.slice(i, i + 80));
  }
}

export async function getAllUsers(db: D1Database): Promise<UserRow[]> {
  const result = await db
    .prepare("SELECT id, email, display_name, is_kids_account FROM users ORDER BY email ASC")
    .all<UserRow>();
  return result.results;
}

export async function deleteUser(db: D1Database, userId: string, images?: R2Bucket): Promise<void> {
  // Clean up R2 images from all user's conversations
  if (images) {
    const conversations = await db
      .prepare("SELECT id FROM conversations WHERE user_id = ?")
      .bind(userId)
      .all<{ id: string }>();
    for (const conv of conversations.results ?? []) {
      const imageRows = await db
        .prepare("SELECT image_keys FROM messages WHERE conversation_id = ? AND image_keys IS NOT NULL")
        .bind(conv.id)
        .all<{ image_keys: string }>();
      for (const row of imageRows.results ?? []) {
        try {
          const keys: string[] = JSON.parse(row.image_keys);
          for (const key of keys) await images.delete(key);
        } catch {
          await images.delete(row.image_keys);
        }
      }
    }
  }

  // user_profiles FK has no ON DELETE CASCADE, so delete explicitly
  await db.batch([
    db.prepare("DELETE FROM user_profiles WHERE user_id = ?").bind(userId),
    db.prepare("DELETE FROM users WHERE id = ?").bind(userId),
  ]);
  // conversations, memories, user_model_restrictions cascade automatically
  // usage_log has no FK — preserved by design
}

export async function getIsKidsAccount(db: D1Database, userId: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT is_kids_account FROM users WHERE id = ?")
    .bind(userId)
    .first<{ is_kids_account: number }>();
  return row?.is_kids_account === 1;
}

export async function setKidsAccount(db: D1Database, userId: string, isKids: boolean): Promise<void> {
  await db
    .prepare("UPDATE users SET is_kids_account = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(isKids ? 1 : 0, userId)
    .run();
}
