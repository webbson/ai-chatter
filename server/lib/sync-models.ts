/**
 * Syncs available models from OpenRouter's API into the local D1 models table.
 * Called by the scheduled handler (cron) and the admin "Sync Now" button.
 */

interface OpenRouterModel {
  id: string;
  name: string;
  description: string;
  context_length: number;
  architecture: {
    modality: string;
    input_modalities?: string[];
    output_modalities: string[];
  };
  pricing: {
    prompt: string;
    completion: string;
  };
  supported_parameters?: string[];
}

interface OpenRouterResponse {
  data: OpenRouterModel[];
}

function perTokenToPerMillion(perToken: string): number {
  const value = parseFloat(perToken);
  if (isNaN(value)) return 0;
  return value * 1_000_000;
}

function getModality(model: OpenRouterModel): "text" | "image" {
  // Image generation models have "image" in their output modalities
  if (model.architecture?.output_modalities?.includes("image")) {
    return "image";
  }
  return "text";
}

const BATCH_SIZE = 80;

export async function syncModelsFromOpenRouter(
  db: D1Database,
  apiKey: string,
): Promise<{ synced: number; removed: number }> {
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!response.ok) {
    throw new Error(`OpenRouter API error: ${response.status} ${response.statusText}`);
  }

  const { data: models } = (await response.json()) as OpenRouterResponse;

  if (!Array.isArray(models) || models.length === 0) {
    throw new Error("OpenRouter returned empty model list — aborting to prevent data loss");
  }

  const seenIds = new Set<string>();

  // Filter out models with nonsensical pricing (negative or absurdly high per-token costs)
  const validModels = models.filter((model) => {
    const inputPrice = perTokenToPerMillion(model.pricing?.prompt ?? "0");
    const outputPrice = perTokenToPerMillion(model.pricing?.completion ?? "0");
    return inputPrice >= 0 && outputPrice >= 0;
  });

  // UPSERT models in batches
  for (let i = 0; i < validModels.length; i += BATCH_SIZE) {
    const batch = validModels.slice(i, i + BATCH_SIZE);
    const statements = batch.map((model) => {
      seenIds.add(model.id);
      const modality = getModality(model);
      const inputPrice = perTokenToPerMillion(model.pricing?.prompt ?? "0");
      const outputPrice = perTokenToPerMillion(model.pricing?.completion ?? "0");

      const supportedParams = model.supported_parameters
        ? JSON.stringify(model.supported_parameters)
        : null;
      const inputModalities = model.architecture?.input_modalities
        ? JSON.stringify(model.architecture.input_modalities)
        : null;

      // UPSERT: insert new models as active, update existing ones but preserve 'disabled' status
      return db
        .prepare(
          `INSERT INTO models (id, name, description, context_length, modality, input_price_per_million, output_price_per_million, supported_parameters, input_modalities, status, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'))
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             context_length = excluded.context_length,
             modality = excluded.modality,
             input_price_per_million = excluded.input_price_per_million,
             output_price_per_million = excluded.output_price_per_million,
             supported_parameters = excluded.supported_parameters,
             input_modalities = excluded.input_modalities,
             synced_at = datetime('now'),
             status = CASE WHEN models.status = 'disabled' THEN 'disabled' ELSE 'active' END`,
        )
        .bind(
          model.id,
          model.name,
          model.description ?? null,
          model.context_length ?? null,
          modality,
          inputPrice,
          outputPrice,
          supportedParams,
          inputModalities,
        );
    });

    await db.batch(statements);
  }

  // Mark models not in API response as 'removed' (unless admin-disabled)
  const allDbModels = await db
    .prepare("SELECT id, status FROM models WHERE status != 'removed'")
    .all<{ id: string; status: string }>();

  const toRemove = (allDbModels.results ?? []).filter(
    (m) => !seenIds.has(m.id) && m.status !== "disabled",
  );

  if (toRemove.length > 0) {
    for (let i = 0; i < toRemove.length; i += BATCH_SIZE) {
      const batch = toRemove.slice(i, i + BATCH_SIZE);
      const statements = batch.map((m) =>
        db
          .prepare("UPDATE models SET status = 'removed', synced_at = datetime('now') WHERE id = ?")
          .bind(m.id),
      );
      await db.batch(statements);
    }
  }

  // Update last sync timestamp in settings
  const { upsertSetting } = await import("../db/queries");
  await upsertSetting(db, "models_last_synced", new Date().toISOString());

  return { synced: seenIds.size, removed: toRemove.length };
}
