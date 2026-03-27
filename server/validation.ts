import { z } from "zod";

export const createConversationSchema = z.object({
  modelId: z.string().min(1, "Model is required"),
  content: z.string().min(1, "Message is required").trim(),
  stylePreset: z.string().default("none"),
  styleCustom: z.string().default("").transform((v) => v.trim()),
  imageDataUrl: z.string().default(""),
  settings: z.string().default("{}").transform((v) => {
    try { return conversationSettingsSchema.parse(JSON.parse(v)); } catch { return {}; }
  }),
});

export const sendMessageSchema = z.object({
  content: z.string().min(1),
  imageDataUrl: z.string().optional(),
});

export const memoryActionSchema = z.discriminatedUnion("_action", [
  z.object({
    _action: z.literal("create"),
    content: z.string().min(1, "Memory content is required").trim(),
  }),
  z.object({
    _action: z.literal("update"),
    id: z.string().min(1, "Memory ID is required"),
    content: z.string().min(1, "Memory content is required").trim(),
  }),
  z.object({
    _action: z.literal("delete"),
    id: z.string().min(1, "Memory ID is required"),
  }),
]);

export const conversationSettingsSchema = z.object({
  temperature: z.number().min(0).max(2).optional(),
  aspect_ratio: z.enum(["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]).optional(),
  image_size: z.enum(["0.5K", "1K", "2K", "4K"]).optional(),
  web_search: z.boolean().optional(),
  customizations: z.boolean().optional(),
});

export type ConversationSettings = z.infer<typeof conversationSettingsSchema>;

export const chatActionSchema = z.discriminatedUnion("_action", [
  z.object({ _action: z.literal("delete") }),
  z.object({ _action: z.literal("toggleFavorite") }),
  z.object({
    _action: z.literal("rename"),
    title: z.string().min(1, "Title is required").trim(),
  }),
  z.object({
    _action: z.literal("switchModel"),
    modelId: z.string().min(1, "Model ID is required"),
  }),
  z.object({
    _action: z.literal("updateStyle"),
    style_preset: z.string().default("none"),
    style_custom: z.string().default(""),
  }),
  z.object({
    _action: z.literal("updateSettings"),
    settings: z.string().transform((v, ctx) => {
      try {
        return conversationSettingsSchema.parse(JSON.parse(v));
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid settings JSON" });
        return z.NEVER;
      }
    }),
  }),
]);

export const userRestrictionsSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  modelIds: z.string().transform((v) => {
    try {
      return JSON.parse(v) as string[];
    } catch {
      return [] as string[];
    }
  }),
});

export const adminUserActionSchema = z.discriminatedUnion("_action", [
  z.object({
    _action: z.literal("addUser"),
    email: z.string().email("Valid email is required").trim().toLowerCase(),
  }),
  z.object({
    _action: z.literal("deleteUser"),
    userId: z.string().min(1, "User ID is required"),
  }),
  z.object({
    _action: z.literal("setRestrictions"),
    userId: z.string().min(1, "User ID is required"),
    modelIds: z.string().transform((v) => {
      try {
        return JSON.parse(v) as string[];
      } catch {
        return [] as string[];
      }
    }),
  }),
  z.object({
    _action: z.literal("toggleKidsAccount"),
    userId: z.string().min(1, "User ID is required"),
    isKidsAccount: z.coerce.boolean(),
  }),
]);

export const settingsActionSchema = z.object({
  enabledChatModels: z.string().transform((v) => {
    try { JSON.parse(v); return v; } catch { return "[]"; }
  }),
  enabledImageModels: z.string().transform((v) => {
    try { JSON.parse(v); return v; } catch { return "[]"; }
  }),
  defaultChatModel: z.string().default(""),
  defaultImageModel: z.string().default(""),
  memorySummaryModel: z.string().default(""),
  stylePresets: z.string().transform((v) => {
    try { JSON.parse(v); return v; } catch { return "[]"; }
  }),
});

export const userProfileSchema = z.object({
  agent_name: z.string().max(50).trim().transform((v) => v || null).default(""),
  agent_persona: z.string().max(500).trim().transform((v) => v || null).default(""),
  user_name: z.string().max(50).trim().transform((v) => v || null).default(""),
  user_role: z.string().max(100).trim().transform((v) => v || null).default(""),
  user_about: z.string().max(300).trim().transform((v) => v || null).default(""),
  user_preferences: z.string().max(300).trim().transform((v) => v || null).default(""),
});

export type UserProfile = z.infer<typeof userProfileSchema>;

/** Extract form data into a plain object for zod parsing */
export function formToObject(form: FormData): Record<string, string> {
  const obj: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") {
      obj[key] = value;
    }
  }
  return obj;
}

/** Allowed image MIME types for uploads */
export const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

/** Max image size in bytes (10MB) */
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

/** Validate and extract a base64 image data URL. Returns null if invalid. */
export function validateImageDataUrl(
  dataUrl: string,
): { mimeType: string; base64: string; ext: string } | { error: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) {
    return { error: "Invalid image data URL format" };
  }

  const mimeType = match[1];
  const base64 = match[2];

  if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
    return { error: `Unsupported image type: ${mimeType}. Allowed: ${[...ALLOWED_IMAGE_TYPES].join(", ")}` };
  }

  // Estimate decoded size from base64 length (base64 is ~4/3 of original)
  const estimatedSize = Math.ceil((base64.length * 3) / 4);
  if (estimatedSize > MAX_IMAGE_SIZE) {
    return { error: `Image too large (${(estimatedSize / 1024 / 1024).toFixed(1)}MB). Maximum: ${MAX_IMAGE_SIZE / 1024 / 1024}MB` };
  }

  const ext = mimeType.split("/")[1] ?? "png";
  return { mimeType, base64, ext };
}
