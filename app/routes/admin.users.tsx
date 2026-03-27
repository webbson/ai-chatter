import { useState } from "react";
import { useLoaderData, useFetcher } from "react-router";
import {
  App,
  Card,
  Table,
  Button,
  Modal,
  Checkbox,
  Typography,
  Tag,
  Space,
  Empty,
  Input,
  Popconfirm,
  Switch,
} from "antd";
import { EditOutlined, DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import type { Route } from "./+types/admin.users";
import { getUser } from "../../server/lib/auth.server";
import { getTier, type ModelRow } from "../../server/lib/models";
import { TIER_COLORS, fmtPrice } from "../components/ModelBrowser";
import {
  getAllUsers,
  getEnabledModels,
  getUserModelRestrictions,
  type UserRow,
} from "../../server/db/queries";
import { adminUserActionSchema, formToObject } from "../../server/validation";

const { Title, Text } = Typography;

interface UserWithRestrictions extends UserRow {
  restrictions: string[];
  is_kids_account: number;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  if (!user.isAdmin) {
    throw new Response("Forbidden", { status: 403 });
  }

  const [users, chatModels, imageModels] = await Promise.all([
    getAllUsers(DB),
    getEnabledModels(DB, "text"),
    getEnabledModels(DB, "image"),
  ]);

  // Fetch restrictions for all users
  const usersWithRestrictions: UserWithRestrictions[] = await Promise.all(
    users.map(async (u) => ({
      ...u,
      restrictions: await getUserModelRestrictions(DB, u.id),
    })),
  );

  return {
    users: usersWithRestrictions,
    chatModels,
    imageModels,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  if (!user.isAdmin) {
    throw new Response("Forbidden", { status: 403 });
  }

  const form = await request.formData();
  const parsed = adminUserActionSchema.safeParse(formToObject(form));

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const { createUser, deleteUser, setUserModelRestrictions, setKidsAccount } = await import(
    "../../server/db/queries"
  );

  switch (parsed.data._action) {
    case "addUser": {
      await createUser(DB, parsed.data.email, parsed.data.email.split("@")[0]);
      return { ok: true };
    }
    case "deleteUser": {
      if (parsed.data.userId === user.id) {
        return { ok: false, error: "Cannot delete yourself" };
      }
      await deleteUser(DB, parsed.data.userId, context.cloudflare.env.IMAGES as R2Bucket);
      return { ok: true };
    }
    case "setRestrictions": {
      await setUserModelRestrictions(DB, parsed.data.userId, parsed.data.modelIds);
      return { ok: true };
    }
    case "toggleKidsAccount": {
      await setKidsAccount(DB, parsed.data.userId, parsed.data.isKidsAccount);
      return { ok: true };
    }
  }
}

export default function AdminUsers() {
  const { users, chatModels, imageModels } = useLoaderData<typeof loader>();
  const { message } = App.useApp();
  const fetcher = useFetcher();
  const [editingUser, setEditingUser] = useState<UserWithRestrictions | null>(null);
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [newEmail, setNewEmail] = useState("");

  const allModels = [...chatModels, ...imageModels];

  function openEdit(user: UserWithRestrictions) {
    setEditingUser(user);
    setSelectedModels(user.restrictions);
  }

  function handleSave() {
    if (!editingUser) return;
    fetcher.submit(
      {
        _action: "setRestrictions",
        userId: editingUser.id,
        modelIds: JSON.stringify(selectedModels),
      },
      { method: "post" },
    );
    message.success("Model restrictions updated");
    setEditingUser(null);
  }

  function handleClear() {
    if (!editingUser) return;
    fetcher.submit(
      {
        _action: "setRestrictions",
        userId: editingUser.id,
        modelIds: "[]",
      },
      { method: "post" },
    );
    message.success("Restrictions removed — user has full access");
    setEditingUser(null);
  }

  function handleAddUser() {
    const trimmed = newEmail.trim();
    if (!trimmed) return;
    fetcher.submit(
      { _action: "addUser", email: trimmed },
      { method: "post" },
    );
    message.success(`User ${trimmed} added`);
    setNewEmail("");
  }

  function handleDeleteUser(user: UserWithRestrictions) {
    fetcher.submit(
      { _action: "deleteUser", userId: user.id },
      { method: "post" },
    );
    message.success(`User ${user.email} deleted`);
  }

  function handleToggleKids(userId: string, checked: boolean) {
    fetcher.submit(
      {
        _action: "toggleKidsAccount",
        userId,
        isKidsAccount: checked ? "1" : "",
      },
      { method: "post" },
    );
    message.success(checked ? "Kids account enabled" : "Kids account disabled");
  }

  const columns = [
    {
      title: "Email",
      dataIndex: "email",
      key: "email",
    },
    {
      title: "Name",
      dataIndex: "display_name",
      key: "display_name",
      render: (v: string | null) => v || <Text type="secondary">—</Text>,
    },
    {
      title: "Kids Account",
      key: "is_kids_account",
      render: (_: unknown, record: UserWithRestrictions) => (
        <Switch
          size="small"
          checked={record.is_kids_account === 1}
          onChange={(checked) => handleToggleKids(record.id, checked)}
        />
      ),
    },
    {
      title: "Model Access",
      key: "restrictions",
      render: (_: unknown, record: UserWithRestrictions) => {
        if (record.restrictions.length === 0) {
          return <Tag color="green">All models</Tag>;
        }
        return (
          <Tag color="orange">
            {record.restrictions.length} of {allModels.length} models
          </Tag>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      render: (_: unknown, record: UserWithRestrictions) => (
        <Space>
          <Button
            type="text"
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEdit(record)}
          >
            Edit Models
          </Button>
          <Popconfirm
            title="Delete user?"
            description={`This will remove ${record.email} and all their conversations, memories, and settings.`}
            onConfirm={() => handleDeleteUser(record)}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined />}
            >
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: "32px 24px", maxWidth: 900, margin: "0 auto" }}>
      <Title level={3} style={{ marginBottom: 24 }}>
        Users
      </Title>

      <Card style={{ marginBottom: 24 }}>
        <Text strong style={{ display: "block", marginBottom: 12 }}>
          Add User
        </Text>
        <Space>
          <Input
            placeholder="email@example.com"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            onPressEnter={handleAddUser}
            style={{ width: 300 }}
          />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={handleAddUser}
            disabled={!newEmail.trim()}
          >
            Add
          </Button>
        </Space>
        <br />
        <Text type="secondary" style={{ display: "block", marginTop: 8 }}>
          Pre-create a user so they can log in via Zero Trust. Users are also
          created automatically on first login.
        </Text>
      </Card>

      <Card>
        <Text type="secondary" style={{ display: "block", marginBottom: 16 }}>
          Restrict which models specific users can access. Users with no
          restrictions have access to all globally enabled models.
        </Text>
        <Table
          dataSource={users}
          columns={columns}
          rowKey="id"
          pagination={false}
          size="small"
        />
      </Card>

      <Modal
        title={`Edit Model Access — ${editingUser?.email ?? ""}`}
        open={editingUser !== null}
        onCancel={() => setEditingUser(null)}
        footer={[
          <Button key="clear" danger onClick={handleClear}>
            Remove All Restrictions
          </Button>,
          <Button key="cancel" onClick={() => setEditingUser(null)}>
            Cancel
          </Button>,
          <Button key="save" type="primary" onClick={handleSave}>
            Save Restrictions
          </Button>,
        ]}
        width={600}
      >
        <Text type="secondary" style={{ display: "block", marginBottom: 16 }}>
          Select the models this user is allowed to use. If no models are
          selected, the user has access to all globally enabled models.
        </Text>

        {chatModels.length > 0 && (
          <ModelCheckboxGroup
            title="Chat Models"
            models={chatModels}
            selected={selectedModels}
            onChange={setSelectedModels}
          />
        )}

        {imageModels.length > 0 && (
          <ModelCheckboxGroup
            title="Image Models"
            models={imageModels}
            selected={selectedModels}
            onChange={setSelectedModels}
          />
        )}

        {allModels.length === 0 && (
          <Empty description="No models enabled globally" />
        )}
      </Modal>
    </div>
  );
}

function ModelCheckboxGroup({
  title,
  models,
  selected,
  onChange,
}: {
  title: string;
  models: ModelRow[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  function toggle(modelId: string, checked: boolean) {
    if (checked) {
      onChange([...selected, modelId]);
    } else {
      onChange(selected.filter((id) => id !== modelId));
    }
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <Text strong style={{ display: "block", marginBottom: 8 }}>
        {title}
      </Text>
      <Space orientation="vertical" size={4} style={{ width: "100%" }}>
        {models.map((model) => {
          const tier = getTier(model.output_price_per_million);
          return (
            <Checkbox
              key={model.id}
              checked={selected.includes(model.id)}
              onChange={(e) => toggle(model.id, e.target.checked)}
            >
              {model.name}{" "}
              <Tag
                color={TIER_COLORS[tier]}
                style={{ fontSize: 10 }}
              >
                {tier}
              </Tag>
              <Text type="secondary" style={{ fontSize: 11 }}>
                ${fmtPrice(model.output_price_per_million)}/M out
              </Text>
            </Checkbox>
          );
        })}
      </Space>
    </div>
  );
}
