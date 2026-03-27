import { useState, useCallback, useRef } from "react";
import { useFetcher, useLoaderData } from "react-router";
import {
  List,
  Button,
  Input,
  Typography,
  Space,
  Tag,
  Empty,
  theme,
  Popconfirm,
  Card,
  message,
} from "antd";
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  CheckOutlined,
  CloseOutlined,
} from "@ant-design/icons";
import type { Route } from "./+types/customize";
import { getUser } from "../../server/lib/auth.server";
import {
  getUserMemories,
  getUserProfile,
  upsertUserProfile,
  createMemory,
  updateMemory,
  deleteMemory,
} from "../../server/db/queries";
import {
  memoryActionSchema,
  userProfileSchema,
  formToObject,
} from "../../server/validation";

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

interface Memory {
  id: string;
  user_id: string;
  content: string;
  source: "auto" | "manual";
  updated_at: string;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  const [memories, profile] = await Promise.all([
    getUserMemories(DB, user.id),
    getUserProfile(DB, user.id),
  ]);

  return {
    memories,
    profile: {
      agent_name: profile?.agent_name ?? "",
      agent_persona: profile?.agent_persona ?? "",
      user_name: profile?.user_name ?? "",
      user_role: profile?.user_role ?? "",
      user_about: profile?.user_about ?? "",
      user_preferences: profile?.user_preferences ?? "",
    },
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  const form = await request.formData();
  const obj = formToObject(form);

  // Profile save action
  if (obj._action === "saveProfile") {
    const parsed = userProfileSchema.safeParse(obj);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }
    await upsertUserProfile(DB, user.id, parsed.data);
    return { ok: true };
  }

  // Memory actions
  const parsed = memoryActionSchema.safeParse(obj);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const action = parsed.data;
  if (action._action === "create") {
    await createMemory(DB, user.id, action.content);
  } else if (action._action === "update") {
    await updateMemory(DB, action.id, user.id, action.content);
  } else if (action._action === "delete") {
    await deleteMemory(DB, action.id, user.id);
  }

  return { ok: true };
}

function CharCount({ value, max }: { value: string; max: number }) {
  const len = value.length;
  return (
    <Text type={len > max ? "danger" : "secondary"} style={{ fontSize: 12 }}>
      {len}/{max}
    </Text>
  );
}

function ProfileSection({
  profile,
}: {
  profile: {
    agent_name: string;
    agent_persona: string;
    user_name: string;
    user_role: string;
    user_about: string;
    user_preferences: string;
  };
}) {
  const [values, setValues] = useState(profile);
  const fetcher = useFetcher();
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const save = useCallback(
    (updated: typeof values) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        fetcherRef.current.submit(
          { _action: "saveProfile", ...updated },
          { method: "post" },
        );
      }, 800);
    },
    [],
  );

  function update(field: keyof typeof values, val: string) {
    const updated = { ...values, [field]: val };
    setValues(updated);
    save(updated);
  }

  return (
    <>
      <Card
        title="Agent Identity"
        style={{ marginBottom: 16 }}
      >
        <Space orientation="vertical" style={{ width: "100%" }} size={12}>
          <div>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Name</Text>
            <Input
              value={values.agent_name}
              onChange={(e) => update("agent_name", e.target.value)}
              placeholder="e.g. Luna"
              maxLength={50}
              suffix={<CharCount value={values.agent_name} max={50} />}
            />
          </div>
          <div>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Persona / Tone</Text>
            <Text type="secondary" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>
              Describe how the assistant should behave — tone, style, personality
            </Text>
            <TextArea
              value={values.agent_persona}
              onChange={(e) => update("agent_persona", e.target.value)}
              placeholder="e.g. You are friendly, casual, and concise. Use simple language."
              autoSize={{ minRows: 2, maxRows: 6 }}
              maxLength={500}
            />
            <div style={{ textAlign: "right", marginTop: 2 }}>
              <CharCount value={values.agent_persona} max={500} />
            </div>
          </div>
        </Space>
      </Card>

      <Card
        title="About You"
        style={{ marginBottom: 16 }}
      >
        <Space orientation="vertical" style={{ width: "100%" }} size={12}>
          <div style={{ display: "flex", gap: 12 }}>
            <div style={{ flex: 1 }}>
              <Text strong style={{ display: "block", marginBottom: 4 }}>Name</Text>
              <Input
                value={values.user_name}
                onChange={(e) => update("user_name", e.target.value)}
                placeholder="Your name"
                maxLength={50}
                suffix={<CharCount value={values.user_name} max={50} />}
              />
            </div>
            <div style={{ flex: 1 }}>
              <Text strong style={{ display: "block", marginBottom: 4 }}>Role</Text>
              <Input
                value={values.user_role}
                onChange={(e) => update("user_role", e.target.value)}
                placeholder="e.g. Software engineer"
                maxLength={100}
                suffix={<CharCount value={values.user_role} max={100} />}
              />
            </div>
          </div>
          <div>
            <Text strong style={{ display: "block", marginBottom: 4 }}>About me</Text>
            <TextArea
              value={values.user_about}
              onChange={(e) => update("user_about", e.target.value)}
              placeholder="Tell the assistant about yourself..."
              autoSize={{ minRows: 2, maxRows: 4 }}
              maxLength={300}
            />
            <div style={{ textAlign: "right", marginTop: 2 }}>
              <CharCount value={values.user_about} max={300} />
            </div>
          </div>
          <div>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Preferences</Text>
            <TextArea
              value={values.user_preferences}
              onChange={(e) => update("user_preferences", e.target.value)}
              placeholder="e.g. Keep answers concise. Prefer TypeScript examples."
              autoSize={{ minRows: 2, maxRows: 4 }}
              maxLength={300}
            />
            <div style={{ textAlign: "right", marginTop: 2 }}>
              <CharCount value={values.user_preferences} max={300} />
            </div>
          </div>
        </Space>
      </Card>
    </>
  );
}

function MemoryItem({ memory }: { memory: Memory }) {
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(memory.content);
  const fetcher = useFetcher();
  const { token } = theme.useToken();

  const isSubmitting = fetcher.state !== "idle";

  function handleSave() {
    fetcher.submit(
      { _action: "update", id: memory.id, content: editContent },
      { method: "post" },
    );
    setEditing(false);
  }

  function handleDelete() {
    fetcher.submit(
      { _action: "delete", id: memory.id },
      { method: "post" },
    );
  }

  return (
    <List.Item
      style={{ opacity: isSubmitting ? 0.5 : 1, transition: "opacity 0.15s" }}
      actions={
        !editing
          ? [
              <Button
                key="edit"
                type="text"
                size="small"
                icon={<EditOutlined />}
                onClick={() => {
                  setEditContent(memory.content);
                  setEditing(true);
                }}
              />,
              <Popconfirm
                key="delete"
                title="Delete this memory?"
                onConfirm={handleDelete}
                okText="Delete"
                okButtonProps={{ danger: true }}
              >
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                />
              </Popconfirm>,
            ]
          : [
              <Button
                key="save"
                type="text"
                size="small"
                icon={<CheckOutlined />}
                onClick={handleSave}
                style={{ color: token.colorSuccess }}
              />,
              <Button
                key="cancel"
                type="text"
                size="small"
                icon={<CloseOutlined />}
                onClick={() => setEditing(false)}
              />,
            ]
      }
    >
      <List.Item.Meta
        description={
          <Space orientation="vertical" style={{ width: "100%" }} size={4}>
            {editing ? (
              <TextArea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                autoSize={{ minRows: 2, maxRows: 6 }}
                autoFocus
              />
            ) : (
              <Paragraph style={{ margin: 0 }}>{memory.content}</Paragraph>
            )}
            <Space size={8}>
              <Tag color={memory.source === "manual" ? "blue" : "green"}>
                {memory.source}
              </Tag>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {new Date(memory.updated_at).toLocaleDateString()}
              </Text>
            </Space>
          </Space>
        }
      />
    </List.Item>
  );
}

function AddMemoryForm({ onCancel }: { onCancel: () => void }) {
  const [content, setContent] = useState("");
  const fetcher = useFetcher();

  const isSubmitting = fetcher.state !== "idle";

  function handleSubmit() {
    if (!content.trim()) return;
    fetcher.submit(
      { _action: "create", content },
      { method: "post" },
    );
    setContent("");
    onCancel();
  }

  return (
    <Space orientation="vertical" style={{ width: "100%" }} size={8}>
      <TextArea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Enter something to remember..."
        autoSize={{ minRows: 2, maxRows: 6 }}
        autoFocus
      />
      <Space>
        <Button
          type="primary"
          onClick={handleSubmit}
          loading={isSubmitting}
          disabled={!content.trim()}
        >
          Save
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </Space>
    </Space>
  );
}

export default function CustomizePage() {
  const { memories, profile } = useLoaderData<typeof loader>();
  const [adding, setAdding] = useState(false);
  const { token } = theme.useToken();

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "32px 24px" }}>
      <div style={{ marginBottom: 24 }}>
        <Title level={3} style={{ margin: 0 }}>
          Customize
        </Title>
        <Text type="secondary">
          Personalize how the assistant behaves and what it knows about you
        </Text>
      </div>

      <ProfileSection profile={profile} />

      <Card
        title="Memories"
        extra={
          !adding && (
            <Button
              type="primary"
              size="small"
              icon={<PlusOutlined />}
              onClick={() => setAdding(true)}
            >
              Add Memory
            </Button>
          )
        }
      >
        {adding && (
          <div style={{ marginBottom: 16 }}>
            <AddMemoryForm onCancel={() => setAdding(false)} />
          </div>
        )}

        {memories.length === 0 && !adding ? (
          <Empty description="No memories yet. Use the bookmark icon in a conversation to save memories." />
        ) : (
          <List
            dataSource={memories}
            renderItem={(memory) => (
              <MemoryItem key={memory.id} memory={memory} />
            )}
            style={{
              background: token.colorBgContainer,
              borderRadius: token.borderRadiusLG,
            }}
          />
        )}
      </Card>
    </div>
  );
}
