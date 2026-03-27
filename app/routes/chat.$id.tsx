import { useEffect, useRef, useState, useCallback } from "react";
import { useLoaderData, useFetcher, useRevalidator, redirect, data } from "react-router";
import { Input, Button, Typography, theme, Spin } from "antd";
import { SendOutlined, StopOutlined } from "@ant-design/icons";
import type { Route } from "./+types/chat.$id";
import { getUser } from "../../server/lib/auth.server";
import ChatHeader from "../components/ChatHeader";
import SummarizeModal from "../components/SummarizeModal";
import { MessageBubble, StreamingBubble } from "../components/MessageBubble";
import type { Message } from "../components/MessageBubble";
import { SettingsBar } from "../components/SettingsBar";
import { ImageAttachment, useImagePaste } from "../components/ImageAttachment";
import { useSSE } from "../hooks/useSSE";
import {
  getConversation,
  getConversationById,
  getConversationMessages,
  getConversationImageKeys,
  getConversationTokenCount,
  getEnabledModels,
  getModelFromDB,
  getModelName as getModelNameFromDB,
  getSettings,
  updateConversationTitle,
  updateConversationModel,
  updateConversationStyle,
  updateConversationSettings,
  deleteConversation,
  toggleConversationFavorite,
  getUserModelRestrictions,
  type ConversationRow,
} from "../../server/db/queries";
import { MODELS_BY_ID } from "../../server/lib/models";
import { chatActionSchema, conversationSettingsSchema, formToObject, type ConversationSettings } from "../../server/validation";

const { Text } = Typography;
const { TextArea } = Input;

interface EnabledModels {
  chatModels: string[];
  imageModels: string[];
  defaultChat: string;
  defaultImage: string;
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);
  const id = params.id!;

  const conversation = await getConversation(DB, id, user.id);

  if (!conversation) {
    throw data("Conversation not found", { status: 404 });
  }

  const rawMessages = await getConversationMessages(DB, id);

  const messages: Message[] = rawMessages.map((m) => {
    let image_url: string | null = null;
    if (m.image_keys) {
      try {
        const keys: string[] = JSON.parse(m.image_keys);
        if (keys[0]) image_url = `/api/images/${keys[0]}`;
      } catch {
        image_url = `/api/images/${m.image_keys}`;
      }
    }
    return { ...m, image_url };
  });

  const settingsMap = await getSettings(DB, [
    "enabled_chat_models",
    "enabled_image_models",
    "default_chat_model",
    "default_image_model",
    "style_presets",
  ]);

  const models: EnabledModels = {
    chatModels: settingsMap["enabled_chat_models"]
      ? JSON.parse(settingsMap["enabled_chat_models"])
      : [],
    imageModels: settingsMap["enabled_image_models"]
      ? JSON.parse(settingsMap["enabled_image_models"])
      : [],
    defaultChat: settingsMap["default_chat_model"] ?? "",
    defaultImage: settingsMap["default_image_model"] ?? "",
  };

  const modelNameRow = await getModelNameFromDB(DB, conversation.model_id);
  const modelName = modelNameRow ?? MODELS_BY_ID.get(conversation.model_id)?.name ?? conversation.model_id;
  const currentModel = await getModelFromDB(DB, conversation.model_id);
  const isImage = currentModel?.modality === "image" || conversation.model_id.includes("image");
  const availableModels = await getEnabledModels(DB, isImage ? "image" : "text", user.id);

  // Build model name lookup for per-message display
  const modelNameMap: Record<string, string> = {};
  for (const m of availableModels) {
    modelNameMap[m.id] = m.name;
  }
  // Also ensure the current model is in the map
  modelNameMap[conversation.model_id] = modelName;

  let stylePresets: { id: string; name: string; description: string; prompt: string }[] = [];
  try {
    stylePresets = settingsMap["style_presets"] ? JSON.parse(settingsMap["style_presets"]) : [];
  } catch { /* ignore */ }

  // Context usage: sum tokens used in conversation + model's context limit
  const totalTokens = await getConversationTokenCount(DB, id);
  const contextLength = currentModel?.context_length ?? null;

  // Parse conversation advanced settings (validate through schema)
  let conversationSettings: ConversationSettings = {};
  if (conversation.settings) {
    try { conversationSettings = conversationSettingsSchema.parse(JSON.parse(conversation.settings)); } catch { /* use defaults */ }
  }

  // Parse model capabilities
  const supportedParameters: string[] = currentModel?.supported_parameters
    ? JSON.parse(currentModel.supported_parameters)
    : [];

  return { conversation, messages, models, modelName, availableModels, modelNameMap, stylePresets, totalTokens, contextLength, conversationSettings, supportedParameters, isImage };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const { DB, ADMIN_EMAILS, IMAGES } = context.cloudflare.env as {
    DB: D1Database;
    ADMIN_EMAILS: string;
    IMAGES: R2Bucket;
  };
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);
  const id = params.id!;

  const conversation = await getConversationById(DB, id, user.id);

  if (!conversation) {
    throw data("Not found", { status: 404 });
  }

  const form = await request.formData();
  const raw = formToObject(form);
  const parsed = chatActionSchema.safeParse(raw);

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const action = parsed.data;

  if (action._action === "delete") {
    const imageRows = await getConversationImageKeys(DB, id);

    for (const img of imageRows) {
      try {
        const keys: string[] = JSON.parse(img.image_keys);
        for (const key of keys) {
          await IMAGES.delete(key);
        }
      } catch {
        // image_keys may be a single key string in older records
        await IMAGES.delete(img.image_keys);
      }
    }

    await deleteConversation(DB, id, user.id);

    throw redirect("/chat");
  }

  if (action._action === "toggleFavorite") {
    await toggleConversationFavorite(DB, id, user.id);
    return { ok: true };
  }

  if (action._action === "rename") {
    await updateConversationTitle(DB, id, action.title, user.id);
    return { ok: true };
  }

  if (action._action === "switchModel") {
    const restrictions = await getUserModelRestrictions(DB, user.id);
    if (restrictions.length > 0 && !restrictions.includes(action.modelId)) {
      return { ok: false, error: "Model not available" };
    }
    await updateConversationModel(DB, id, action.modelId);
    return { ok: true };
  }

  if (action._action === "updateStyle") {
    await updateConversationStyle(DB, id, action.style_preset, action.style_custom || null);
    return { ok: true };
  }

  if (action._action === "updateSettings") {
    await updateConversationSettings(DB, id, JSON.stringify(action.settings), user.id);
    return { ok: true };
  }

  return { ok: false };
}

export default function ChatDetail() {
  const { conversation, messages, modelName, availableModels, modelNameMap, stylePresets, totalTokens, contextLength, conversationSettings, supportedParameters, isImage } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const modelFetcher = useFetcher();
  const { token } = theme.useToken();

  const { streaming, streamingText, error: sseError, done: sseDone, send, cancel, reset } = useSSE();

  const [optimisticMessage, setOptimisticMessage] = useState<Message | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [summarizeOpen, setSummarizeOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isImageConversation = isImage;
  // Show per-message model names only when multiple models have been used
  const usedModels = new Set(messages.filter((m) => m.role === "assistant" && m.model_id).map((m) => m.model_id));
  const showModelPerMessage = usedModels.size > 1;

  function handleModelSwitch(newModelId: string) {
    modelFetcher.submit(
      { _action: "switchModel", modelId: newModelId },
      { method: "post" },
    );
    const key = isImageConversation ? "preferredImageModel" : "preferredChatModel";
    try { localStorage.setItem(key, newModelId); } catch { /* ignore */ }
  }
  const handlePaste = useImagePaste(useCallback((dataUrl: string) => setAttachedImage(dataUrl), []));
  const handleUseAsReference = useCallback((dataUrl: string) => setAttachedImage(dataUrl), []);

  // Auto-trigger SSE for unanswered first message (after redirect from new chat)
  const hasSentInitial = useRef(false);
  useEffect(() => {
    const lastMsg = messages[messages.length - 1];
    if (
      !hasSentInitial.current &&
      lastMsg?.role === "user" &&
      !messages.some((m) => m.role === "assistant") &&
      !streaming
    ) {
      hasSentInitial.current = true;
      send(conversation.id, "__generate__");
    }
  }, [messages, conversation.id, streaming, send]);

  // Scroll to bottom when messages or streaming text changes
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText, optimisticMessage]);

  // When streaming finishes, revalidate and clear optimistic state
  useEffect(() => {
    if (!streaming && sseDone) {
      revalidator.revalidate();
      setOptimisticMessage(null);
      reset();
    }
  }, [streaming, sseDone]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit() {
    const content = inputValue.trim();
    if (!content || streaming) return;

    const imageToSend = attachedImage;
    setInputValue("");
    setAttachedImage(null);
    setOptimisticMessage({
      id: `optimistic-${Date.now()}`,
      role: "user",
      content,
      image_url: imageToSend,
    });

    await send(conversation.id, content, imageToSend ?? undefined);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  // Enrich messages with model names for display
  const enrichedMessages: Message[] = messages.map((m) => ({
    ...m,
    model_name: m.model_id ? (modelNameMap[m.model_id] ?? m.model_id) : null,
  }));

  const allMessages: Message[] = optimisticMessage
    ? [...enrichedMessages, optimisticMessage]
    : enrichedMessages;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
      }}
    >
      {/* Settings bar — shows style/ratio/size for image, temperature/web search for text */}
      <SettingsBar
        conversationId={conversation.id}
        settings={conversationSettings}
        supportedParameters={supportedParameters}
        isImage={isImage}
        stylePreset={conversation.style_preset}
        styleCustom={conversation.style_custom}
        presets={stylePresets}
      />

      {/* Header */}
      <ChatHeader
        conversation={conversation}
        modelName={modelName}
        availableModels={availableModels}
        streaming={streaming}
        totalTokens={totalTokens}
        contextLength={contextLength}
        messageCount={messages.length}
        onModelSwitch={handleModelSwitch}
        onSummarize={!isImageConversation ? () => setSummarizeOpen(true) : undefined}
      />

      <SummarizeModal
        open={summarizeOpen}
        conversationId={conversation.id}
        onClose={() => setSummarizeOpen(false)}
      />

      {/* Message list */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "20px 20px 8px",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {allMessages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} showModel={showModelPerMessage} onUseImageAsReference={!streaming ? handleUseAsReference : undefined} />
        ))}

        {streaming && (
          <StreamingBubble
            text={streamingText}
          />
        )}

        {sseError && (
          <div style={{ padding: "8px 16px", marginBottom: 8 }}>
            <Text type="danger" style={{ fontSize: 13 }}>
              Error: {sseError}
            </Text>
          </div>
        )}

        {revalidator.state === "loading" && !streaming && (
          <div style={{ display: "flex", justifyContent: "center", padding: 8 }}>
            <Spin size="small" />
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input area */}
      <div
        style={{
          padding: "12px 20px",
          borderTop: `1px solid ${token.colorBorderSecondary}`,
          flexShrink: 0,
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        {attachedImage && (
          <ImageAttachment
            image={attachedImage}
            onImageChange={setAttachedImage}
            disabled={streaming}
          />
        )}
        <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
          <ImageAttachment
            image={null}
            onImageChange={setAttachedImage}
            disabled={streaming}
          />
          <TextArea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={isImageConversation ? "Describe the image..." : "Type a message..."}
            autoSize={{ minRows: 2, maxRows: 6 }}
            disabled={streaming}
            style={{ flex: 1, resize: "none" }}
          />
          {streaming ? (
            <Button
              icon={<StopOutlined />}
              onClick={cancel}
              danger
              aria-label="Stop generating"
              style={{ height: "auto", minHeight: 0 }}
            >
              Stop
            </Button>
          ) : (
            <Button
              type="primary"
              icon={<SendOutlined />}
              onClick={handleSubmit}
              disabled={!inputValue.trim()}
              style={{ height: "auto", minHeight: 0 }}
            >
              Send
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

