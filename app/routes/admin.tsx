import { useLoaderData } from "react-router";
import {
  Row,
  Col,
  Card,
  Statistic,
  Table,
  Typography,
  theme,
} from "antd";
import {
  DollarOutlined,
  UserOutlined,
  MessageOutlined,
  PictureOutlined,
} from "@ant-design/icons";
import type { Route } from "./+types/admin";
import { getUser } from "../../server/lib/auth.server";
import {
  getDashboardStats,
  getUserBreakdown,
  getModelBreakdown,
  getDailySpend,
  type UserBreakdown,
  type ModelBreakdown,
  type DailySpend,
} from "../../server/db/queries";

const { Title } = Typography;

export async function loader({ request, context }: Route.LoaderArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  if (!user.isAdmin) {
    throw new Response("Forbidden", { status: 403 });
  }

  const [stats, userBreakdown, modelBreakdown, dailySpend] = await Promise.all([
    getDashboardStats(DB),
    getUserBreakdown(DB),
    getModelBreakdown(DB),
    getDailySpend(DB),
  ]);

  return {
    ...stats,
    userBreakdown,
    modelBreakdown,
    dailySpend,
  };
}

const userColumns = [
  { title: "Email", dataIndex: "email", key: "email" },
  {
    title: "Conversations",
    dataIndex: "conversation_count",
    key: "conversation_count",
  },
  { title: "Messages", dataIndex: "message_count", key: "message_count" },
  {
    title: "Cost",
    dataIndex: "total_cost",
    key: "total_cost",
    render: (v: number) => `$${v.toFixed(4)}`,
  },
];

const modelColumns = [
  { title: "Model", dataIndex: "model_id", key: "model_id" },
  { title: "Messages", dataIndex: "message_count", key: "message_count" },
  {
    title: "Cost",
    dataIndex: "total_cost",
    key: "total_cost",
    render: (v: number) => `$${v.toFixed(4)}`,
  },
];

export default function AdminDashboard() {
  const {
    totalSpend,
    userCount,
    messageCount,
    imageCount,
    userBreakdown,
    modelBreakdown,
    dailySpend,
  } = useLoaderData<typeof loader>();

  const { token } = theme.useToken();

  const maxDaily = Math.max(...dailySpend.map((d) => d.total), 0.0001);

  return (
    <div style={{ padding: "32px 24px", maxWidth: 1100, margin: "0 auto" }}>
      <Title level={3} style={{ marginBottom: 24 }}>
        Admin Dashboard
      </Title>

      <Row gutter={[16, 16]} style={{ marginBottom: 32 }}>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="Total Spend"
              value={totalSpend}
              precision={4}
              prefix={<DollarOutlined />}
              styles={{ content: { color: token.colorSuccess } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic title="Users" value={userCount} prefix={<UserOutlined />} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="Messages"
              value={messageCount}
              prefix={<MessageOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="Images"
              value={imageCount}
              prefix={<PictureOutlined />}
            />
          </Card>
        </Col>
      </Row>

      {dailySpend.length > 0 && (
        <Card title="Daily Spend (Last 30 Days)" style={{ marginBottom: 24 }}>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 4,
              height: 120,
              overflowX: "auto",
            }}
          >
            {dailySpend.map((d) => (
              <div
                key={d.day}
                title={`${d.day}: $${d.total.toFixed(4)}`}
                style={{
                  flex: "0 0 auto",
                  width: 20,
                  height: `${Math.round((d.total / maxDaily) * 100)}%`,
                  minHeight: 2,
                  background: token.colorPrimary,
                  borderRadius: 2,
                  opacity: 0.8,
                }}
              />
            ))}
          </div>
        </Card>
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} md={14}>
          <Card title="Per-User Breakdown">
            <Table
              dataSource={userBreakdown}
              columns={userColumns}
              rowKey="user_id"
              size="small"
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
            />
          </Card>
        </Col>
        <Col xs={24} md={10}>
          <Card title="Per-Model Breakdown">
            <Table
              dataSource={modelBreakdown}
              columns={modelColumns}
              rowKey="model_id"
              size="small"
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
