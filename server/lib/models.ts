export type ModelType = "chat" | "image";
export type ModelTier = "budget" | "mid" | "premium";

/** Row from the D1 models table */
export interface ModelRow {
  id: string;
  name: string;
  description: string | null;
  context_length: number | null;
  modality: "text" | "image";
  input_price_per_million: number;
  output_price_per_million: number;
  supported_parameters: string | null;
  input_modalities: string | null;
  status: "active" | "disabled" | "removed";
  synced_at: string;
  created_at: string;
}

/** Compute a display tier from output price */
export function getTier(outputPricePerMillion: number): ModelTier {
  if (outputPricePerMillion < 1) return "budget";
  if (outputPricePerMillion < 5) return "mid";
  return "premium";
}

/** Legacy in-memory interface — kept for backward compat during migration */
export interface CuratedModel {
  id: string;
  name: string;
  type: ModelType;
  tier: ModelTier;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  description: string;
}

// Hardcoded fallback — used only when DB isn't available (e.g. build-time imports)
export const CURATED_MODELS: CuratedModel[] = [
  { id: "meta-llama/llama-4-scout", name: "Llama 4 Scout", type: "chat", tier: "budget", inputPricePerMillion: 0.08, outputPricePerMillion: 0.30, description: "Fast and affordable open-source model" },
  { id: "meta-llama/llama-4-maverick", name: "Llama 4 Maverick", type: "chat", tier: "budget", inputPricePerMillion: 0.15, outputPricePerMillion: 0.60, description: "Strong open-source model, great value" },
  { id: "minimax/minimax-m2.7", name: "MiniMax M2.7", type: "chat", tier: "budget", inputPricePerMillion: 0.30, outputPricePerMillion: 1.20, description: "Capable budget model with large context" },
  { id: "google/gemini-3.1-flash-lite-preview", name: "Gemini 3.1 Flash Lite", type: "chat", tier: "mid", inputPricePerMillion: 0.25, outputPricePerMillion: 1.50, description: "Google's fast and efficient model" },
  { id: "deepseek/deepseek-v3.2-speciale", name: "DeepSeek V3.2 Speciale", type: "chat", tier: "mid", inputPricePerMillion: 0.40, outputPricePerMillion: 1.20, description: "Strong reasoning, great value" },
  { id: "deepseek/deepseek-r1-0528", name: "DeepSeek R1", type: "chat", tier: "mid", inputPricePerMillion: 0.45, outputPricePerMillion: 2.15, description: "Reasoning-focused, thinks step by step" },
  { id: "openai/gpt-5.3-chat", name: "GPT-5.3 Chat", type: "chat", tier: "premium", inputPricePerMillion: 1.75, outputPricePerMillion: 14.0, description: "OpenAI's latest flagship chat model" },
  { id: "anthropic/claude-sonnet-4.6", name: "Claude Sonnet 4.6", type: "chat", tier: "premium", inputPricePerMillion: 3.0, outputPricePerMillion: 15.0, description: "Anthropic's balanced performance model" },
  { id: "anthropic/claude-opus-4.6", name: "Claude Opus 4.6", type: "chat", tier: "premium", inputPricePerMillion: 5.0, outputPricePerMillion: 25.0, description: "Anthropic's most capable model" },
  { id: "google/gemini-3.1-flash-image-preview", name: "Gemini 3.1 Flash Image", type: "image", tier: "budget", inputPricePerMillion: 0.50, outputPricePerMillion: 3.0, description: "Fast and cheap image generation" },
  { id: "openai/gpt-5-image-mini", name: "GPT-5 Image Mini", type: "image", tier: "mid", inputPricePerMillion: 2.5, outputPricePerMillion: 2.0, description: "Good quality image generation, balanced cost" },
  { id: "google/gemini-3-pro-image-preview", name: "Gemini 3 Pro Image", type: "image", tier: "premium", inputPricePerMillion: 2.0, outputPricePerMillion: 12.0, description: "Google's premium image generation" },
  { id: "openai/gpt-5-image", name: "GPT-5 Image", type: "image", tier: "premium", inputPricePerMillion: 10.0, outputPricePerMillion: 10.0, description: "Highest quality image generation" },
];

export const MODELS_BY_ID = new Map(CURATED_MODELS.map((m) => [m.id, m]));

/** Fallback cost calculation using hardcoded pricing (used when OpenRouter doesn't report cost) */
export function calculateCost(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const model = MODELS_BY_ID.get(modelId);
  if (!model) return 0;
  return (
    (inputTokens / 1_000_000) * model.inputPricePerMillion +
    (outputTokens / 1_000_000) * model.outputPricePerMillion
  );
}

/** Cost calculation using DB pricing — preferred over hardcoded */
export function calculateCostFromRow(
  model: ModelRow,
  inputTokens: number,
  outputTokens: number,
): number {
  return (
    (inputTokens / 1_000_000) * model.input_price_per_million +
    (outputTokens / 1_000_000) * model.output_price_per_million
  );
}

/** Convert a ModelRow to CuratedModel format for backward compat */
export function modelRowToCurated(row: ModelRow): CuratedModel {
  return {
    id: row.id,
    name: row.name,
    type: row.modality === "image" ? "image" : "chat",
    tier: getTier(row.output_price_per_million),
    inputPricePerMillion: row.input_price_per_million,
    outputPricePerMillion: row.output_price_per_million,
    description: row.description ?? "",
  };
}
