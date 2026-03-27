import { useState } from "react";
import { useLoaderData, useFetcher } from "react-router";
import {
  App,
  Card,
  Select,
  List,
  Button,
  Input,
  Space,
  Typography,
  Divider,
  Tag,
  Empty,
} from "antd";
import {
  PlusOutlined,
  DeleteOutlined,
  SyncOutlined,
  CloseOutlined,
} from "@ant-design/icons";
import type { Route } from "./+types/admin.settings";
import { getUser } from "../../server/lib/auth.server";
import { getTier, type ModelRow } from "../../server/lib/models";
import ModelBrowserModal, { TIER_COLORS, fmtPrice, fmtCtx } from "../components/ModelBrowser";
import {
  getAllSettings,
  getAllAvailableModels,
  upsertSettingsBatch,
  type SettingRow,
} from "../../server/db/queries";
import { settingsActionSchema, formToObject } from "../../server/validation";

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

  if (!user.isAdmin) {
    throw new Response("Forbidden", { status: 403 });
  }

  const [settings, allModels] = await Promise.all([
    getAllSettings(DB),
    getAllAvailableModels(DB),
  ]);

  const lastSynced = settings.find(
    (s) => s.key === "models_last_synced",
  )?.value;

  return {
    settings,
    allModels,
    lastSynced: lastSynced ?? null,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { DB, ADMIN_EMAILS, OPENROUTER_API_KEY } = context.cloudflare.env as {
    DB: D1Database;
    ADMIN_EMAILS: string;
    OPENROUTER_API_KEY: string;
  };
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  if (!user.isAdmin) {
    throw new Response("Forbidden", { status: 403 });
  }

  const form = await request.formData();
  const _action = String(form.get("_action") ?? "");

  if (_action === "syncModels") {
    const { syncModelsFromOpenRouter } = await import(
      "../../server/lib/sync-models"
    );
    const result = await syncModelsFromOpenRouter(DB, OPENROUTER_API_KEY);
    return { ok: true, synced: result.synced, removed: result.removed };
  }

  const parsed = settingsActionSchema.safeParse(formToObject(form));

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid settings" };
  }

  const { enabledChatModels, enabledImageModels, defaultChatModel, defaultImageModel, memorySummaryModel, stylePresets } = parsed.data;

  const entries = [
    { key: "enabled_chat_models", value: enabledChatModels },
    { key: "enabled_image_models", value: enabledImageModels },
    { key: "default_chat_model", value: defaultChatModel },
    { key: "default_image_model", value: defaultImageModel },
    { key: "style_presets", value: stylePresets },
  ];
  if (memorySummaryModel) {
    entries.push({ key: "memory_summary_model", value: memorySummaryModel });
  }

  await upsertSettingsBatch(DB, entries);

  return { ok: true };
}

function parseJsonSetting<T>(
  settings: SettingRow[],
  key: string,
  fallback: T,
): T {
  const entry = settings.find((s) => s.key === key);
  if (!entry) return fallback;
  try {
    return JSON.parse(entry.value) as T;
  } catch {
    return fallback;
  }
}

function getStringSetting(
  settings: SettingRow[],
  key: string,
  fallback = "",
): string {
  return settings.find((s) => s.key === key)?.value ?? fallback;
}

export default function AdminSettings() {
  const { settings, allModels, lastSynced } = useLoaderData<typeof loader>();
  const { message } = App.useApp();
  const fetcher = useFetcher();
  const syncFetcher = useFetcher();

  const chatModels = allModels.filter((m) => m.modality === "text");
  const imageModels = allModels.filter((m) => m.modality === "image");

  const [enabledChat, setEnabledChat] = useState<string[]>(() =>
    parseJsonSetting<string[]>(
      settings,
      "enabled_chat_models",
      chatModels.map((m) => m.id),
    ),
  );
  const [enabledImage, setEnabledImage] = useState<string[]>(() =>
    parseJsonSetting<string[]>(
      settings,
      "enabled_image_models",
      imageModels.map((m) => m.id),
    ),
  );
  const [defaultChat, setDefaultChat] = useState(() => {
    const raw = getStringSetting(settings, "default_chat_model", "");
    try {
      return raw ? (JSON.parse(raw) as string) : (chatModels[0]?.id ?? "");
    } catch {
      return raw || (chatModels[0]?.id ?? "");
    }
  });
  const [defaultImage, setDefaultImage] = useState(() => {
    const raw = getStringSetting(settings, "default_image_model", "");
    try {
      return raw ? (JSON.parse(raw) as string) : (imageModels[0]?.id ?? "");
    } catch {
      return raw || (imageModels[0]?.id ?? "");
    }
  });
  const [presets, setPresets] = useState<StylePreset[]>(() =>
    parseJsonSetting<StylePreset[]>(settings, "style_presets", []),
  );

  const [memorySummaryModel, setMemorySummaryModel] = useState(() =>
    getStringSetting(settings, "memory_summary_model", ""),
  );

  const [editingPreset, setEditingPreset] = useState<StylePreset | null>(null);
  const [modalType, setModalType] = useState<"text" | "image" | null>(null);

  const isSaving = fetcher.state !== "idle";
  const isSyncing = syncFetcher.state !== "idle";

  function handleSave() {
    fetcher.submit(
      {
        enabledChatModels: JSON.stringify(enabledChat),
        enabledImageModels: JSON.stringify(enabledImage),
        defaultChatModel: defaultChat,
        defaultImageModel: defaultImage,
        stylePresets: JSON.stringify(presets),
        memorySummaryModel,
      },
      { method: "post" },
    );
    message.success("Settings saved");
  }

  function handleSync() {
    syncFetcher.submit({ _action: "syncModels" }, { method: "post" });
    message.info("Syncing models from OpenRouter...");
  }

  function removeModel(id: string, type: "text" | "image") {
    if (type === "text") {
      setEnabledChat((prev) => prev.filter((e) => e !== id));
    } else {
      setEnabledImage((prev) => prev.filter((e) => e !== id));
    }
  }

  function addModel(id: string, type: "text" | "image") {
    if (type === "text") {
      setEnabledChat((prev) => [...prev, id]);
    } else {
      setEnabledImage((prev) => [...prev, id]);
    }
  }

  function addPreset() {
    setEditingPreset({
      id: String(Date.now()),
      name: "",
      description: "",
      prompt: "",
    });
  }

  function savePreset(preset: StylePreset) {
    setPresets((prev) => {
      const existing = prev.findIndex((p) => p.id === preset.id);
      if (existing >= 0) {
        return prev.map((p) => (p.id === preset.id ? preset : p));
      }
      return [...prev, preset];
    });
    setEditingPreset(null);
  }

  function deletePreset(id: string) {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  }

  function EnabledModelList({
    type,
    enabled,
    defaultValue,
    setDefault,
  }: {
    type: "text" | "image";
    enabled: string[];
    defaultValue: string;
    setDefault: (v: string) => void;
  }) {
    const enabledModels = allModels.filter((m) => enabled.includes(m.id));

    return (
      <Space orientation="vertical" style={{ width: "100%" }} size={12}>
        {enabledModels.length === 0 ? (
          <Empty
            description="No models enabled"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : (
          <List
            size="small"
            dataSource={enabledModels}
            renderItem={(model) => {
              const tier = getTier(model.output_price_per_million);
              return (
                <List.Item
                  actions={[
                    <Button
                      key="remove"
                      type="text"
                      size="small"
                      danger
                      icon={<CloseOutlined />}
                      onClick={() => removeModel(model.id, type)}
                    />,
                  ]}
                >
                  <List.Item.Meta
                    title={
                      <span>
                        {model.name}{" "}
                        <Tag
                          color={TIER_COLORS[tier]}
                          style={{ fontSize: 10 }}
                        >
                          {tier}
                        </Tag>
                        {model.status === "disabled" && (
                          <Tag color="orange" style={{ fontSize: 10 }}>
                            disabled on OpenRouter
                          </Tag>
                        )}
                      </span>
                    }
                    description={
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        ${fmtPrice(model.input_price_per_million)}/M in · ${fmtPrice(model.output_price_per_million)}/M out
                        {model.context_length ? ` · ${fmtCtx(model.context_length)}` : ""}
                      </Text>
                    }
                  />
                </List.Item>
              );
            }}
          />
        )}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => setModalType(type)}
          >
            Add Models
          </Button>
          <div style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Default:
            </Text>
            <Select
              value={defaultValue}
              onChange={setDefault}
              size="small"
              style={{ minWidth: 180 }}
              popupMatchSelectWidth={false}
              options={enabledModels.map((m) => ({
                value: m.id,
                label: m.name,
              }))}
            />
          </div>
        </div>
      </Space>
    );
  }

  return (
    <div style={{ padding: "32px 24px", maxWidth: 900, margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 24,
        }}
      >
        <Title level={3} style={{ margin: 0 }}>
          Settings
        </Title>
        <Space>
          <Button
            icon={<SyncOutlined spin={isSyncing} />}
            onClick={handleSync}
            loading={isSyncing}
          >
            Sync Models
          </Button>
          <Button type="primary" onClick={handleSave} loading={isSaving}>
            Save All
          </Button>
        </Space>
      </div>

      {lastSynced && (
        <Text
          type="secondary"
          style={{ display: "block", marginBottom: 16, fontSize: 12 }}
        >
          Last synced: {new Date(lastSynced).toLocaleString()} ·{" "}
          {allModels.length} models available
        </Text>
      )}

      <Card title="Chat Models" style={{ marginBottom: 16 }}>
        <EnabledModelList
          type="text"
          enabled={enabledChat}
          defaultValue={defaultChat}
          setDefault={setDefaultChat}
        />
        <Divider style={{ margin: "16px 0 12px" }} />
        <Text type="secondary" style={{ fontSize: 12, display: "block", marginBottom: 8 }}>
          Memory summary model — used to summarize conversations into memories. Choose a fast, cheap model.
        </Text>
        <Select
          value={memorySummaryModel || undefined}
          onChange={setMemorySummaryModel}
          placeholder="Select a model for memory summarization"
          style={{ width: "100%" }}
          allowClear
          showSearch
          optionFilterProp="label"
          options={chatModels
            .filter((m) => enabledChat.includes(m.id))
            .map((m) => ({ value: m.id, label: m.name }))}
        />
      </Card>
      <Card title="Image Models" style={{ marginBottom: 16 }}>
        <EnabledModelList
          type="image"
          enabled={enabledImage}
          defaultValue={defaultImage}
          setDefault={setDefaultImage}
        />
      </Card>

      <Card
        title="Style Presets"
        style={{ marginTop: 16 }}
        extra={
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={addPreset}
            disabled={editingPreset !== null}
          >
            Add Preset
          </Button>
        }
      >
        {editingPreset && (
          <>
            <PresetForm
              preset={editingPreset}
              onSave={savePreset}
              onCancel={() => setEditingPreset(null)}
            />
            <Divider />
          </>
        )}
        <List
          dataSource={presets}
          locale={{ emptyText: "No style presets" }}
          renderItem={(preset) => (
            <List.Item
              actions={[
                <Button
                  key="edit"
                  type="text"
                  size="small"
                  onClick={() => setEditingPreset(preset)}
                >
                  Edit
                </Button>,
                <Button
                  key="delete"
                  type="text"
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => deletePreset(preset.id)}
                />,
              ]}
            >
              <List.Item.Meta
                title={preset.name}
                description={
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {preset.description}
                  </Text>
                }
              />
            </List.Item>
          )}
        />
      </Card>

      {/* Model browser modal */}
      <ModelBrowserModal
        open={modalType !== null}
        type={modalType ?? "text"}
        allModels={allModels}
        enabled={modalType === "image" ? enabledImage : enabledChat}
        onAdd={(id) => addModel(id, modalType ?? "text")}
        onClose={() => setModalType(null)}
      />
    </div>
  );
}

function PresetForm({
  preset,
  onSave,
  onCancel,
}: {
  preset: StylePreset;
  onSave: (p: StylePreset) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(preset.name);
  const [description, setDescription] = useState(preset.description);
  const [prompt, setPrompt] = useState(preset.prompt);

  return (
    <Space orientation="vertical" style={{ width: "100%" }} size={8}>
      <Input
        placeholder="Preset name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Input
        placeholder="Short description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <TextArea
        placeholder="System prompt"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        autoSize={{ minRows: 3, maxRows: 8 }}
      />
      <Space>
        <Button
          type="primary"
          size="small"
          onClick={() => onSave({ ...preset, name, description, prompt })}
          disabled={!name.trim()}
        >
          Save
        </Button>
        <Button size="small" onClick={onCancel}>
          Cancel
        </Button>
      </Space>
    </Space>
  );
}
