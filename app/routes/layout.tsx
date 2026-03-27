import { useState } from "react";
import { Outlet, useLoaderData, useLocation, useNavigate, useFetcher, Link } from "react-router";
import { Layout, Button, Typography, theme, Tooltip } from "antd";
import {
  PlusOutlined,
  UserOutlined,
  DashboardOutlined,
  SettingOutlined,
  TeamOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  DeleteOutlined,
  StarOutlined,
  StarFilled,
  DownOutlined,
  RightOutlined,
} from "@ant-design/icons";
import type { Route } from "./+types/layout";
import { getUser } from "../../server/lib/auth.server";
import { getUserConversations } from "../../server/db/queries";

const { Sider, Content } = Layout;
const { Text } = Typography;

interface Conversation {
  id: string;
  title: string | null;
  model_id: string;
  total_cost: number;
  is_favorite: number;
  updated_at: string;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { DB, ADMIN_EMAILS } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  const conversations = await getUserConversations(DB, user.id);

  return {
    user,
    conversations,
    isAdmin: user.isAdmin,
  };
}

function ConversationItem({
  conversation,
  isActive,
}: {
  conversation: Conversation;
  isActive: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const fetcher = useFetcher();
  const favFetcher = useFetcher();

  function handleDelete(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    fetcher.submit(
      { _action: "delete" },
      { method: "post", action: `/chat/${conversation.id}` }
    );
  }

  function handleToggleFavorite(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    favFetcher.submit(
      { _action: "toggleFavorite" },
      { method: "post", action: `/chat/${conversation.id}` }
    );
  }

  const isDeleting = fetcher.state !== "idle";
  const isFavorite = conversation.is_favorite === 1;

  return (
    <Link
      to={`/chat/${conversation.id}`}
      style={{ textDecoration: "none" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 12px",
          borderRadius: 6,
          cursor: "pointer",
          background: isActive ? "rgba(22, 119, 255, 0.15)" : hovered ? "rgba(255,255,255,0.06)" : "transparent",
          opacity: isDeleting ? 0.5 : 1,
          transition: "background 0.15s",
        }}
      >
        <Text
          ellipsis
          style={{
            color: isActive ? "#1677ff" : "rgba(255,255,255,0.75)",
            fontSize: 13,
            flex: 1,
            minWidth: 0,
          }}
        >
          {conversation.title || "Untitled"}
        </Text>
        {hovered && !isDeleting && (
          <div style={{ display: "flex", flexShrink: 0, marginLeft: 4 }}>
            <Tooltip title={isFavorite ? "Unfavorite" : "Favorite"}>
              <Button
                type="text"
                size="small"
                icon={isFavorite ? <StarFilled /> : <StarOutlined />}
                onClick={handleToggleFavorite}
                aria-label={isFavorite ? "Unfavorite" : "Favorite"}
                style={{ color: isFavorite ? "#faad14" : "rgba(255,255,255,0.45)" }}
              />
            </Tooltip>
            <Tooltip title="Delete">
              <Button
                type="text"
                size="small"
                icon={<DeleteOutlined />}
                onClick={handleDelete}
                aria-label="Delete conversation"
                style={{ color: "rgba(255,255,255,0.45)" }}
              />
            </Tooltip>
          </div>
        )}
      </div>
    </Link>
  );
}

function SectionHeader({
  label,
  collapsed,
  onToggle,
  count,
}: {
  label: string;
  collapsed: boolean;
  onToggle: () => void;
  count: number;
}) {
  return (
    <div
      onClick={onToggle}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "4px 12px",
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      {collapsed ? (
        <RightOutlined style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }} />
      ) : (
        <DownOutlined style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }} />
      )}
      <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 0.5 }}>
        {label}
      </Text>
      <Text style={{ fontSize: 10, color: "rgba(255,255,255,0.25)" }}>
        ({count})
      </Text>
    </div>
  );
}

export default function AppLayout() {
  const { user, conversations, isAdmin } = useLoaderData<typeof loader>();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [favoritesCollapsed, setFavoritesCollapsed] = useState(false);
  const [recentCollapsed, setRecentCollapsed] = useState(false);
  const { token } = theme.useToken();

  const favorites = conversations.filter((c) => c.is_favorite === 1);
  const recent = conversations.filter((c) => c.is_favorite !== 1);

  const siderStyle: React.CSSProperties = {
    background: token.colorBgContainer,
    borderRight: `1px solid ${token.colorBorderSecondary}`,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  };

  const navLinks: Array<{ path: string; icon: React.ReactNode; label: string; adminOnly?: boolean }> = [
    { path: "/customize", icon: <UserOutlined />, label: "Customize" },
    { path: "/admin", icon: <DashboardOutlined />, label: "Dashboard", adminOnly: true },
    { path: "/admin/settings", icon: <SettingOutlined />, label: "Settings", adminOnly: true },
    { path: "/admin/users", icon: <TeamOutlined />, label: "Users", adminOnly: true },
  ];

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        breakpoint="md"
        onBreakpoint={(broken) => setCollapsed(broken)}
        trigger={null}
        width={240}
        collapsedWidth={56}
        style={siderStyle}
      >
        <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "12px 8px" }}>
          {/* Toggle + New Chat */}
          <div style={{ display: "flex", flexDirection: collapsed ? "column" : "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              style={{ color: "rgba(255,255,255,0.65)" }}
            />
            {!collapsed && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => navigate("/chat")}
                style={{ flex: 1 }}
              >
                New Chat
              </Button>
            )}
            {collapsed && (
              <Tooltip title="New Chat" placement="right">
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => navigate("/chat")}
                />
              </Tooltip>
            )}
          </div>

          {/* Conversation list */}
          {!collapsed && (
            <div style={{ flex: 1, overflowY: "auto", marginBottom: 8 }}>
              {favorites.length > 0 && (
                <>
                  <SectionHeader
                    label="Favorites"
                    collapsed={favoritesCollapsed}
                    onToggle={() => setFavoritesCollapsed(!favoritesCollapsed)}
                    count={favorites.length}
                  />
                  {!favoritesCollapsed && favorites.map((conv) => (
                    <ConversationItem
                      key={conv.id}
                      conversation={conv}
                      isActive={location.pathname === `/chat/${conv.id}`}
                    />
                  ))}
                </>
              )}
              <SectionHeader
                label="Recent"
                collapsed={recentCollapsed}
                onToggle={() => setRecentCollapsed(!recentCollapsed)}
                count={recent.length}
              />
              {!recentCollapsed && recent.map((conv) => (
                <ConversationItem
                  key={conv.id}
                  conversation={conv}
                  isActive={location.pathname === `/chat/${conv.id}`}
                />
              ))}
            </div>
          )}

          {/* Nav links */}
          <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, paddingTop: 8 }}>
            {navLinks
              .filter((link) => !link.adminOnly || isAdmin)
              .map((link) => (
                <Tooltip key={link.path} title={collapsed ? link.label : undefined} placement="right">
                  <Link to={link.path} style={{ textDecoration: "none" }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: collapsed ? "10px 14px" : "8px 12px",
                        borderRadius: 6,
                        cursor: "pointer",
                        background:
                          location.pathname === link.path
                            ? "rgba(22, 119, 255, 0.15)"
                            : "transparent",
                        color:
                          location.pathname === link.path
                            ? "#1677ff"
                            : "rgba(255,255,255,0.65)",
                        fontSize: 14,
                        transition: "background 0.15s",
                      }}
                    >
                      {link.icon}
                      {!collapsed && <span>{link.label}</span>}
                    </div>
                  </Link>
                </Tooltip>
              ))}
          </div>

          {/* User email */}
          {!collapsed && (
            <div
              style={{
                borderTop: `1px solid ${token.colorBorderSecondary}`,
                paddingTop: 10,
                marginTop: 4,
              }}
            >
              <Text
                ellipsis
                style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, display: "block" }}
              >
                {user.email}
              </Text>
            </div>
          )}
        </div>
      </Sider>

      <Content style={{ overflow: "auto" }}>
        <Outlet />
      </Content>
    </Layout>
  );
}
