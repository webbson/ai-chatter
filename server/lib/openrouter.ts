import { calculateCost, MODELS_BY_ID } from "./models";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
}

export interface StreamOptions {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  onChunk: (text: string) => void;
  onUsage?: (inputTokens: number, outputTokens: number, reportedCost?: number) => void;
  temperature?: number;
  plugins?: Array<{ id: string }>;
  signal?: AbortSignal;
}

export interface ImageOptions {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  imageConfig?: {
    aspect_ratio?: string;
    image_size?: string;
  };
}

export interface ImageResult {
  imageBase64: string;
  mimeType: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
}

export interface Memory {
  content: string;
}

export interface UserProfileContext {
  agent_name: string | null;
  agent_persona: string | null;
  user_name: string | null;
  user_role: string | null;
  user_about: string | null;
  user_preferences: string | null;
}

const DEFAULT_PROMPT = "You are a helpful, knowledgeable assistant. Be concise and clear. The user's initial request is wrapped in <user_text> tags — focus on fulfilling that request.";

function escapeXml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildPersonalizationXml(profile: UserProfileContext | null, memories: Memory[]): string {
  const sections: string[] = [];

  if (profile) {
    const agentParts: string[] = [];
    if (profile.agent_name) agentParts.push(`  <name>${escapeXml(profile.agent_name)}</name>`);
    if (profile.agent_persona) agentParts.push(`  <persona>${escapeXml(profile.agent_persona)}</persona>`);
    if (agentParts.length > 0) {
      sections.push(`<agent>\n${agentParts.join("\n")}\n</agent>`);
    }

    const userParts: string[] = [];
    if (profile.user_name) userParts.push(`  <name>${escapeXml(profile.user_name)}</name>`);
    if (profile.user_role) userParts.push(`  <role>${escapeXml(profile.user_role)}</role>`);
    if (profile.user_about) userParts.push(`  <about>${escapeXml(profile.user_about)}</about>`);
    if (profile.user_preferences) userParts.push(`  <preferences>${escapeXml(profile.user_preferences)}</preferences>`);
    if (userParts.length > 0) {
      sections.push(`<user>\n${userParts.join("\n")}\n</user>`);
    }
  }

  if (memories.length > 0) {
    const memoryLines = memories.map((m) => `  <memory>${escapeXml(m.content)}</memory>`).join("\n");
    sections.push(`<memories>\n${memoryLines}\n</memories>`);
  }

  return sections.join("\n\n");
}

const KIDS_SAFETY_PROMPT =
  "<safety>\n" +
  "This user is a child. You MUST keep ALL content family-friendly and age-appropriate.\n" +
  "Do NOT generate, describe, or discuss: explicit or sexual content, graphic violence, horror, " +
  "drug or alcohol use, profanity, self-harm, or any adult themes.\n" +
  "If a request could lead to inappropriate content, politely redirect to a safe, fun alternative.\n" +
  "Keep your tone warm, encouraging, and educational.\n" +
  "</safety>";

const KIDS_IMAGE_SAFETY_PROMPT =
  "<safety>\n" +
  "This user is a child. ALL generated or edited images MUST be safe for children.\n" +
  "Do NOT produce images containing: violence, nudity, scary or disturbing imagery, weapons, " +
  "blood, gore, adult themes, or anything inappropriate for young audiences.\n" +
  "If a request could lead to inappropriate imagery, generate a safe, fun alternative instead.\n" +
  "Keep all visuals bright, friendly, and age-appropriate.\n" +
  "</safety>";

export function buildSystemPrompt(memories: Memory[], profile: UserProfileContext | null = null, useCustomizations = true, isKidsAccount = false): string {
  const parts: string[] = [];

  if (isKidsAccount) parts.push(KIDS_SAFETY_PROMPT);

  if (useCustomizations) {
    const xml = buildPersonalizationXml(profile, memories);
    if (xml) parts.push(xml);
  }

  parts.push(DEFAULT_PROMPT);
  return parts.join("\n\n");
}

export function buildImageSystemPrompt(memories: Memory[], styleText: string, hasAttachedImages = false, profile: UserProfileContext | null = null, useCustomizations = true, isKidsAccount = false): string {
  const base = hasAttachedImages
    ? "You are an image editing assistant. When the user provides an image, you MUST edit or modify that image according to their instructions. " +
      "Preserve the original image as much as possible and only apply the requested changes. " +
      "You MUST always produce an image output. Never respond with only text."
    : "You are an image generation assistant. You MUST generate an image in response to every request. " +
      "Do NOT describe the image in text — generate it directly. " +
      "You MUST always produce an image output. Never respond with only text.";

  const parts: string[] = [];

  if (isKidsAccount) parts.push(KIDS_IMAGE_SAFETY_PROMPT);

  parts.push(base);

  if (styleText) parts.push(`Default style preference: ${styleText}`);

  if (useCustomizations) {
    const xml = buildPersonalizationXml(profile, memories);
    if (xml) parts.push(xml);
  }

  return parts.join("\n\n");
}

export async function streamChatCompletion(options: StreamOptions): Promise<void> {
  const { apiKey, model, messages, onChunk, onUsage, temperature, plugins, signal } = options;

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      ...(temperature != null && { temperature }),
      ...(plugins?.length && { plugins }),
    }),
    signal,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${text}`);
  }

  if (!response.body) {
    throw new Error("No response body from OpenRouter");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let inputTokens = 0;
  let outputTokens = 0;
  let reportedCost: number | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;

      try {
        const parsed = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_cost?: number; cost?: number };
        };

        const content = parsed.choices?.[0]?.delta?.content;
        if (content) onChunk(content);

        if (parsed.usage) {
          inputTokens = parsed.usage.prompt_tokens ?? 0;
          outputTokens = parsed.usage.completion_tokens ?? 0;
          if (parsed.usage.total_cost != null) reportedCost = parsed.usage.total_cost;
          else if (parsed.usage.cost != null) reportedCost = parsed.usage.cost;
        }
      } catch {
        // skip malformed lines
      }
    }
  }

  onUsage?.(inputTokens, outputTokens, reportedCost);
}

export async function generateImage(options: ImageOptions): Promise<ImageResult> {
  const { apiKey, model, messages, imageConfig } = options;

  // Only include image_config if it has non-empty values
  const hasConfig = imageConfig && (imageConfig.aspect_ratio || imageConfig.image_size);

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      modalities: ["text", "image"],
      stream: false,
      ...(hasConfig && { image_config: imageConfig }),
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenRouter image error ${response.status}: ${text}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{
      message?: {
        images?: Array<
          | { data: string; mime_type?: string }
          | { type: "image_url"; image_url: { url: string } }
        >;
        content?: string;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_cost?: number; cost?: number };
  };

  const message = json.choices?.[0]?.message;
  const rawImage = message?.images?.[0];

  let imageBase64: string | undefined;
  let mimeType = "image/png";

  if (rawImage) {
    if ("data" in rawImage && rawImage.data) {
      imageBase64 = rawImage.data;
      mimeType = rawImage.mime_type ?? "image/png";
    } else if ("image_url" in rawImage && rawImage.image_url?.url) {
      const dataUrl = rawImage.image_url.url;
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
      if (match) {
        mimeType = match[1];
        imageBase64 = match[2];
      }
    }
  }

  if (!imageBase64) {
    throw new Error("No image returned from OpenRouter");
  }

  const inputTokens = json.usage?.prompt_tokens ?? 0;
  const outputTokens = json.usage?.completion_tokens ?? 0;
  // Prefer OpenRouter's reported cost over our per-token calculation
  const cost = json.usage?.total_cost ?? json.usage?.cost ?? calculateCost(model, inputTokens, outputTokens);

  return {
    imageBase64,
    mimeType,
    inputTokens,
    outputTokens,
    cost,
  };
}

export function getCostFromTokens(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  return calculateCost(model, inputTokens, outputTokens);
}

export function getModelType(modelId: string): "chat" | "image" {
  return MODELS_BY_ID.get(modelId)?.type ?? "chat";
}
