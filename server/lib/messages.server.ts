import { z } from "zod";
import { ulid } from "ulid";
import { getUser } from "./auth.server";
import {
  streamChatCompletion,
  generateImage,
  buildSystemPrompt,
  buildImageSystemPrompt,
  type ChatMessage,
  type Memory,
} from "./openrouter";
import { calculateCostFromRow } from "./models";
import {
  getConversation,
  createMessage,
  createAssistantMessageWithCost,
  updateConversationTitle,
  getConversationHistory,
  getUserMemoryContents,
  getUserProfile,
  getSetting,
  getModelModality,
  getModelFromDB,
  getUserModelRestrictions,
  getIsKidsAccount,
} from "../db/queries";
import { getModelType } from "./openrouter";
import { validateImageDataUrl, conversationSettingsSchema, type ConversationSettings } from "../validation";

export interface Env {
  DB: D1Database;
  IMAGES: R2Bucket;
  OPENROUTER_API_KEY: string;
  ADMIN_EMAILS: string;
  DEV_MODE?: string;
}

const bodySchema = z.object({
  content: z.string().min(1),
  imageDataUrl: z.string().optional(),
});

function sseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function handleMessageStream(
  request: Request,
  env: Env,
): Promise<Response> {
  const url = new URL(request.url);
  const match = url.pathname.match(/\/api\/conversations\/([^/]+)\/messages$/);
  const conversationId = match?.[1];

  if (!conversationId || !/^[A-Z0-9]{26}$/.test(conversationId)) {
    return new Response("Bad request", { status: 400 });
  }

  const user = await getUser(env.DB, env.ADMIN_EMAILS, request, !!env.DEV_MODE);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return new Response(JSON.stringify(parsed.error.flatten()), { status: 422 });
  }
  const { content, imageDataUrl } = parsed.data;

  // Verify conversation belongs to user
  const conversation = await getConversation(env.DB, conversationId, user.id);

  if (!conversation) {
    return new Response("Not found", { status: 404 });
  }

  // Verify user has access to this conversation's model
  const restrictions = await getUserModelRestrictions(env.DB, user.id);
  if (restrictions.length > 0 && !restrictions.includes(conversation.model_id)) {
    return new Response(JSON.stringify({ error: "Model not available" }), { status: 403 });
  }

  // Parse conversation advanced settings
  let settings: ConversationSettings = {};
  if (conversation.settings) {
    try {
      settings = conversationSettingsSchema.parse(JSON.parse(conversation.settings));
    } catch { /* use defaults */ }
  }

  // __generate__ is a signal to skip saving and just generate a response
  // (used when the user message was already saved by the new chat action)
  const generateOnly = content === "__generate__";

  if (!generateOnly) {
    // Save user message (with optional attached image)
    const userMsgId = ulid();
    let userImageKeys: string | null = null;

    if (imageDataUrl) {
      const result = validateImageDataUrl(imageDataUrl);
      if ("error" in result) {
        return new Response(JSON.stringify({ error: result.error }), { status: 422 });
      }
      const imageKey = `${conversationId}/${userMsgId}/attached.${result.ext}`;
      let imageBuffer: Uint8Array;
      try {
        imageBuffer = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
      } catch {
        return new Response(JSON.stringify({ error: "Invalid base64 image data" }), { status: 422 });
      }
      await env.IMAGES.put(imageKey, imageBuffer, {
        httpMetadata: { contentType: result.mimeType },
      });
      userImageKeys = JSON.stringify([imageKey]);
    }

    await createMessage(env.DB, {
      id: userMsgId,
      conversationId,
      role: "user",
      content,
      imageKeys: userImageKeys,
    });

    // Update conversation title from first message if needed
    if (!conversation.title || conversation.title === "New conversation") {
      const title = content.slice(0, 50) + (content.length > 50 ? "..." : "");
      await updateConversationTitle(env.DB, conversationId, title);
    }
  }

  // Load history, memories, and user profile
  const [historyRows, memoryRows, userProfile, isKidsAccount] = await Promise.all([
    getConversationHistory(env.DB, conversationId, 50),
    getUserMemoryContents(env.DB, user.id, 20),
    getUserProfile(env.DB, user.id),
    getIsKidsAccount(env.DB, user.id),
  ]);

  const memories: Memory[] = memoryRows;
  const useCustomizations = settings.customizations !== false;
  const modelId = conversation.model_id;

  // Determine model type from DB, falling back to hardcoded lookup
  const modality = await getModelModality(env.DB, modelId);
  const modelType = modality === "image" ? "image" : modality === "text" ? "chat" : getModelType(modelId);

  // Build style text for image models
  let styleText = "";
  if (modelType === "image") {
    if (conversation.style_custom) {
      styleText = conversation.style_custom;
    } else if (conversation.style_preset && conversation.style_preset !== "none") {
      // Resolve preset ID to its prompt from settings
      const presetJson = await getSetting(env.DB, "style_presets");
      if (presetJson) {
        try {
          const presets: { id?: string; name: string; prompt: string }[] = JSON.parse(presetJson);
          const found = presets.find((p) => (p.id ?? p.name) === conversation.style_preset);
          if (found) styleText = found.prompt;
        } catch { /* ignore */ }
      }
    }
  }

  // Build chat messages from history, tracking whether any user images are attached
  let hasAttachedImages = false;
  const historyMessages: ChatMessage[] = [];
  let firstUserWrapped = false;

  for (const row of historyRows) {
    const isFirstUser = !firstUserWrapped && row.role === "user";
    if (isFirstUser) firstUserWrapped = true;

    if (row.role === "user" && row.image_keys) {
      hasAttachedImages = true;
      const parts: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> = [];
      if (row.content) {
        const text = isFirstUser ? `<user_text>\n${row.content}\n</user_text>` : row.content;
        parts.push({ type: "text", text });
      }
      try {
        const keys: string[] = JSON.parse(row.image_keys);
        for (const key of keys) {
          const obj = await env.IMAGES.get(key);
          if (obj) {
            const buf = await obj.arrayBuffer();
            const bytes = new Uint8Array(buf);
            // Chunked base64 encoding to avoid stack overflow on large images
            let binary = "";
            for (let i = 0; i < bytes.length; i += 8192) {
              binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
            }
            const base64 = btoa(binary);
            const mime = obj.httpMetadata?.contentType ?? "image/png";
            parts.push({ type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } });
          }
        }
      } catch { /* ignore malformed keys */ }
      historyMessages.push({ role: "user", content: parts });
    } else {
      const content = isFirstUser ? `<user_text>\n${row.content}\n</user_text>` : row.content;
      historyMessages.push({ role: row.role as "user" | "assistant", content });
    }
  }

  const systemPrompt =
    modelType === "image"
      ? buildImageSystemPrompt(memories, styleText, hasAttachedImages, userProfile, useCustomizations, isKidsAccount)
      : buildSystemPrompt(memories, userProfile, useCustomizations, isKidsAccount);

  const chatMessages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    ...historyMessages,
  ];

  const assistantMsgId = ulid();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(sseEvent(event, data)));
      };

      try {
        if (modelType === "image") {
          const result = await generateImage({
            apiKey: env.OPENROUTER_API_KEY,
            model: modelId,
            messages: chatMessages,
            imageConfig: (settings.aspect_ratio || settings.image_size) ? {
              ...(settings.aspect_ratio && { aspect_ratio: settings.aspect_ratio }),
              ...(settings.image_size && { image_size: settings.image_size }),
            } : undefined,
          });

          const imageKey = `${conversationId}/${assistantMsgId}/0.png`;
          let imageBuffer: Uint8Array;
          try {
            imageBuffer = Uint8Array.from(atob(result.imageBase64), (c) => c.charCodeAt(0));
          } catch {
            throw new Error("Invalid base64 in image response");
          }
          await env.IMAGES.put(imageKey, imageBuffer, {
            httpMetadata: { contentType: result.mimeType },
          });

          send("image", { key: imageKey, url: `/api/images/${imageKey}` });

          // Atomic: insert message + update cost in one batch
          await createAssistantMessageWithCost(env.DB, {
            id: assistantMsgId,
            conversationId,
            content: "",
            imageKeys: JSON.stringify([imageKey]),
            modelId,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            cost: result.cost,
          });

          send("done", { cost: result.cost, inputTokens: result.inputTokens, outputTokens: result.outputTokens });
        } else {
          let fullText = "";
          let inputTokens = 0;
          let outputTokens = 0;
          let reportedCost: number | undefined;

          await streamChatCompletion({
            apiKey: env.OPENROUTER_API_KEY,
            model: modelId,
            messages: chatMessages,
            temperature: settings.temperature,
            plugins: settings.web_search ? [{ id: "web" }] : undefined,
            signal: request.signal,
            onChunk: (chunk) => {
              fullText += chunk;
              send("chunk", { text: chunk });
            },
            onUsage: (inp, out, rc) => {
              inputTokens = inp;
              outputTokens = out;
              reportedCost = rc;
            },
          });

          let cost = reportedCost ?? 0;
          if (!reportedCost) {
            const modelRow = await getModelFromDB(env.DB, modelId);
            cost = modelRow ? calculateCostFromRow(modelRow, inputTokens, outputTokens) : 0;
          }

          // Atomic: insert message + update cost in one batch
          await createAssistantMessageWithCost(env.DB, {
            id: assistantMsgId,
            conversationId,
            content: fullText,
            modelId,
            inputTokens,
            outputTokens,
            cost,
          });

          send("done", { cost, inputTokens, outputTokens });
        }
      } catch (err) {
        console.error("Stream error:", err);
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        const message = isAbort ? "Request cancelled" : "An error occurred while generating the response";
        send("error", { error: message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
