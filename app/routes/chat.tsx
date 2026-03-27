import { useState, useCallback } from "react";
import { useFetcher, useLoaderData, redirect } from "react-router";
import { Input, Button, Collapse, Select, Slider, Switch, Typography, theme } from "antd";
import { SendOutlined, PictureOutlined, MessageOutlined, SettingOutlined } from "@ant-design/icons";
import { ImageAttachment, useImagePaste } from "../components/ImageAttachment";
import { ulid } from "ulid";
import type { Route } from "./+types/chat";
import { getUser } from "../../server/lib/auth.server";
import { ModelPicker } from "../components/ModelPicker";
import {
  getEnabledModels,
  getSetting,
  getUserModelRestrictions,
  createConversation,
  createMessage,
  type ModelRow,
} from "../../server/db/queries";
import {
  createConversationSchema,
  formToObject,
  validateImageDataUrl,
} from "../../server/validation";

const { Title, Text } = Typography;
const { TextArea } = Input;

interface StylePreset {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  const [chatModels, imageModels, presetsJson] = await Promise.all([
    getEnabledModels(DB, "text", user.id),
    getEnabledModels(DB, "image", user.id),
    getSetting(DB, "style_presets"),
  ]);

  let stylePresets: StylePreset[] = [];
  try {
    stylePresets = presetsJson ? JSON.parse(presetsJson) : [];
  } catch { /* ignore */ }

  return { chatModels, imageModels, stylePresets };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { DB, ADMIN_EMAILS, IMAGES } = context.cloudflare.env as {
    DB: D1Database;
    ADMIN_EMAILS: string;
    IMAGES: R2Bucket;
  };
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  const form = await request.formData();
  const parsed = createConversationSchema.safeParse(formToObject(form));

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const { modelId, content, stylePreset, styleCustom, imageDataUrl, settings } = parsed.data;

  // Validate model access for this user
  const restrictions = await getUserModelRestrictions(DB, user.id);
  if (restrictions.length > 0 && !restrictions.includes(modelId)) {
    return { error: "Model not available" };
  }

  const conversationId = ulid();
  const title = content.slice(0, 50);

  const hasSettings = Object.keys(settings).length > 0;
  await createConversation(
    DB,
    conversationId,
    user.id,
    title,
    modelId,
    stylePreset === "none" ? null : stylePreset,
    styleCustom || null,
    hasSettings ? JSON.stringify(settings) : null,
  );

  const messageId = ulid();
  let imageKeys: string | null = null;

  if (imageDataUrl) {
    const result = validateImageDataUrl(imageDataUrl);
    if ("error" in result) {
      return { error: result.error };
    }
    const imageKey = `${conversationId}/${messageId}/attached.${result.ext}`;
    const imageBuffer = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
    await IMAGES.put(imageKey, imageBuffer, {
      httpMetadata: { contentType: result.mimeType },
    });
    imageKeys = JSON.stringify([imageKey]);
  }

  await createMessage(DB, {
    id: messageId,
    conversationId,
    role: "user",
    content,
    imageKeys,
  });

  throw redirect(`/chat/${conversationId}`);
}

const ASPECT_RATIOS = [
  { value: "1:1", label: "1:1" },
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "3:2", label: "3:2" },
  { value: "2:3", label: "2:3" },
  { value: "4:3", label: "4:3" },
  { value: "3:4", label: "3:4" },
  { value: "5:4", label: "5:4" },
  { value: "4:5", label: "4:5" },
  { value: "21:9", label: "21:9" },
];

const IMAGE_SIZES = [
  { value: "0.5K", label: "0.5K" },
  { value: "1K", label: "1K" },
  { value: "2K", label: "2K" },
  { value: "4K", label: "4K" },
];

function getModelSupportedParams(models: ModelRow[], modelId: string): string[] {
  const model = models.find((m) => m.id === modelId);
  if (!model?.supported_parameters) return [];
  try { return JSON.parse(model.supported_parameters); } catch { return []; }
}

function getPreferredModel(key: string, models: ModelRow[]): string {
  if (typeof window === "undefined" || models.length === 0) return models[0]?.id ?? "";
  try {
    const stored = localStorage.getItem(key);
    if (stored && models.some((m) => m.id === stored)) return stored;
  } catch { /* ignore */ }
  return models[0]?.id ?? "";
}

function savePreferredModel(key: string, modelId: string) {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(key, modelId); } catch { /* ignore */ }
}

export default function ChatNew() {
  const { chatModels, imageModels, stylePresets } = useLoaderData<typeof loader>();
  const fetcher = useFetcher();
  const { token } = theme.useToken();

  const [isImage, setIsImage] = useState(false);
  const [modelId, setModelId] = useState(() => getPreferredModel("preferredChatModel", chatModels));
  const [content, setContent] = useState("");
  const [selectedPreset, setSelectedPreset] = useState("none");
  const [customStyle, setCustomStyle] = useState("");
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const handlePaste = useImagePaste(useCallback((dataUrl: string) => setAttachedImage(dataUrl), []));

  // Advanced settings state
  const [temperature, setTemperature] = useState(1.0);
  const [webSearch, setWebSearch] = useState(false);
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [imageSize, setImageSize] = useState("1K");

  const availableModels = isImage ? imageModels : chatModels;
  const supportedParams = getModelSupportedParams(isImage ? imageModels : chatModels, modelId);
  const hasTemperature = !isImage && supportedParams.includes("temperature");

  function handleModelChange(newModelId: string) {
    setModelId(newModelId);
    savePreferredModel(isImage ? "preferredImageModel" : "preferredChatModel", newModelId);
  }

  function handleToggleImage() {
    setIsImage((prev) => {
      const next = !prev;
      const nextModels = next ? imageModels : chatModels;
      const key = next ? "preferredImageModel" : "preferredChatModel";
      setModelId(getPreferredModel(key, nextModels));
      return next;
    });
  }

  function buildSettings(): Record<string, unknown> {
    const s: Record<string, unknown> = {};
    if (isImage) {
      if (aspectRatio !== "1:1") s.aspect_ratio = aspectRatio;
      if (imageSize !== "1K") s.image_size = imageSize;
    } else {
      if (hasTemperature && temperature !== 1.0) s.temperature = temperature;
      if (webSearch) s.web_search = true;
    }
    return s;
  }

  function handleSubmit() {
    if (!content.trim()) return;
    fetcher.submit(
      {
        modelId,
        content,
        stylePreset: isImage ? selectedPreset : "none",
        styleCustom: isImage ? customStyle : "",
        imageDataUrl: attachedImage ?? "",
        settings: JSON.stringify(buildSettings()),
      },
      { method: "post", action: "/chat" }
    );
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  const isSubmitting = fetcher.state !== "idle";

  const settingsLabel = (
    <span style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
      <SettingOutlined />
      {isImage ? "Image Settings" : "Chat Settings"}
    </span>
  );

  const settingsContent = isImage ? (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Style */}
      <SettingRow label="Style" help="Apply an artistic style to all generated images">
        <Select
          value={selectedPreset}
          onChange={setSelectedPreset}
          options={[
            { value: "none", label: "No style" },
            ...stylePresets.map((p) => ({ value: p.id ?? p.name, label: p.name })),
            { value: "custom", label: "Custom" },
          ]}
          style={{ minWidth: 140 }}
          size="middle"
          disabled={isSubmitting}
        />
      </SettingRow>
      {selectedPreset === "custom" && (
        <Input
          value={customStyle}
          onChange={(e) => setCustomStyle(e.target.value)}
          placeholder="Describe your style, e.g. watercolor painting, pixel art, oil on canvas..."
          size="middle"
          disabled={isSubmitting}
          allowClear
        />
      )}

      {/* Aspect Ratio */}
      <SettingRow label="Aspect Ratio" help="1:1 square, 16:9 widescreen, 9:16 portrait, etc.">
        <Select
          value={aspectRatio}
          onChange={setAspectRatio}
          options={ASPECT_RATIOS}
          style={{ width: 90 }}
          size="middle"
          disabled={isSubmitting}
        />
      </SettingRow>

      {/* Image Size */}
      <SettingRow label="Resolution" help="More detail costs more. 1K standard, 4K highest quality">
        <Select
          value={imageSize}
          onChange={setImageSize}
          options={IMAGE_SIZES}
          style={{ width: 80 }}
          size="middle"
          disabled={isSubmitting}
        />
      </SettingRow>
    </div>
  ) : (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Temperature */}
      {hasTemperature && (
        <SettingRow label="Temperature" help="Lower = focused and predictable. Higher = creative and varied">
          <div style={{ display: "flex", alignItems: "center", gap: 8, width: 180 }}>
            <Slider
              min={0}
              max={2}
              step={0.1}
              value={temperature}
              onChange={setTemperature}
              style={{ flex: 1, margin: 0 }}
              tooltip={{ formatter: (v) => v?.toFixed(1) }}
              disabled={isSubmitting}
            />
            <Text style={{ fontSize: 12, minWidth: 28, textAlign: "center", fontFamily: "monospace" }}>
              {temperature.toFixed(1)}
            </Text>
          </div>
        </SettingRow>
      )}

      {/* Web Search */}
      <SettingRow label="Web Search" help="Search the web for up-to-date information">
        <Switch
          size="small"
          checked={webSearch}
          onChange={setWebSearch}
          disabled={isSubmitting}
        />
      </SettingRow>
    </div>
  );

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100%",
        padding: "40px 24px",
      }}
    >
      <div style={{ textAlign: "center", marginBottom: 40 }}>
        <Title level={2} style={{ margin: 0 }}>
          AI Chatter
        </Title>
        <Text type="secondary">Start a conversation or generate an image</Text>
      </div>

      <div
        style={{
          width: "100%",
          maxWidth: 680,
          background: token.colorBgElevated,
          borderRadius: token.borderRadiusLG,
          padding: 20,
          border: `1px solid ${token.colorBorderSecondary}`,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        {/* Model selection row */}
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <ModelPicker
              models={availableModels}
              value={modelId}
              onChange={handleModelChange}
              disabled={isSubmitting}
            />
          </div>
          <Button
            icon={isImage ? <PictureOutlined /> : <MessageOutlined />}
            onClick={handleToggleImage}
            type={isImage ? "primary" : "default"}
            title={isImage ? "Switch to chat" : "Switch to image generation"}
          >
            {isImage ? "Image" : "Chat"}
          </Button>
        </div>

        {/* Collapsible settings */}
        <Collapse
          ghost
          size="small"
          items={[{
            key: "settings",
            label: settingsLabel,
            children: settingsContent,
          }]}
          style={{ margin: "0 -8px" }}
        />

        {/* Input area */}
        {attachedImage && (
          <ImageAttachment
            image={attachedImage}
            onImageChange={setAttachedImage}
            disabled={isSubmitting}
          />
        )}

        <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
          <ImageAttachment
            image={null}
            onImageChange={setAttachedImage}
            disabled={isSubmitting}
          />
          <TextArea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={isImage ? "Describe the image you want..." : "Ask anything..."}
            autoSize={{ minRows: 3, maxRows: 8 }}
            disabled={isSubmitting}
            style={{ flex: 1, resize: "none" }}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={handleSubmit}
            loading={isSubmitting}
            disabled={!content.trim()}
          >
            Send
          </Button>
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, help, children }: { label: string; help: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 16, minHeight: 32 }}>
      <div style={{ flex: 1, paddingTop: 4 }}>
        <Text style={{ fontSize: 13 }}>{label}</Text>
        <div>
          <Text type="secondary" style={{ fontSize: 11 }}>{help}</Text>
        </div>
      </div>
      <div style={{ flexShrink: 0, paddingTop: 4 }}>{children}</div>
    </div>
  );
}
