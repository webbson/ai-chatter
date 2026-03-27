import { useState } from "react";
import { useFetcher } from "react-router";
import { Input, Button, Tooltip, Typography, theme } from "antd";
import { BookOutlined } from "@ant-design/icons";
import { ModelPicker } from "./ModelPicker";
import type { ModelRow } from "../../server/lib/models";
import type { ConversationRow } from "../../server/db/queries";

const { Text } = Typography;

function fmtK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(0)}K`;
  return String(n);
}

function ContextIndicator({ used, limit }: { used: number; limit: number }) {
  const pct = Math.min((used / limit) * 100, 100);
  const isWarning = pct > 75;
  const isCritical = pct > 90;
  const color = isCritical ? "#ff4d4f" : isWarning ? "#faad14" : "#52c41a";

  return (
    <div
      title={`${used.toLocaleString()} / ${limit.toLocaleString()} tokens used`}
      style={{ display: "flex", alignItems: "center", gap: 4 }}
    >
      <div
        style={{
          width: 40,
          height: 4,
          borderRadius: 2,
          background: "rgba(255,255,255,0.1)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: "100%",
            background: color,
            borderRadius: 2,
            transition: "width 0.3s",
          }}
        />
      </div>
      <Text type="secondary" style={{ fontSize: 10, whiteSpace: "nowrap" }}>
        {fmtK(used)}/{fmtK(limit)}
      </Text>
    </div>
  );
}

export interface ChatHeaderProps {
  conversation: ConversationRow;
  modelName: string;
  availableModels: ModelRow[];
  streaming: boolean;
  totalTokens: number;
  contextLength: number | null;
  messageCount: number;
  onModelSwitch: (modelId: string) => void;
  onSummarize?: () => void;
}

export default function ChatHeader({
  conversation,
  modelName,
  availableModels,
  streaming,
  totalTokens,
  contextLength,
  messageCount,
  onModelSwitch,
  onSummarize,
}: ChatHeaderProps) {
  const { token } = theme.useToken();
  const renameFetcher = useFetcher();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  return (
    <div
      style={{
        padding: "12px 20px",
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
      }}
    >
      {editingTitle ? (
        <Input
          size="small"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              renameFetcher.submit(
                { _action: "rename", title: titleDraft },
                { method: "post" }
              );
              setEditingTitle(false);
            } else if (e.key === "Escape") {
              setEditingTitle(false);
            }
          }}
          onBlur={() => {
            if (titleDraft.trim() && titleDraft !== conversation.title) {
              renameFetcher.submit(
                { _action: "rename", title: titleDraft },
                { method: "post" }
              );
            }
            setEditingTitle(false);
          }}
          autoFocus
          style={{ maxWidth: 300, fontSize: 15, fontWeight: 600 }}
        />
      ) : (
        <Text
          strong
          style={{ fontSize: 15, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          onDoubleClick={() => {
            setTitleDraft(conversation.title || "");
            setEditingTitle(true);
          }}
          title="Double-click to rename"
        >
          {conversation.title || "Untitled"}
        </Text>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {onSummarize && (
          <Tooltip title="Save as memory">
            <Button
              type="text"
              size="small"
              icon={<BookOutlined />}
              onClick={onSummarize}
              disabled={streaming}
              aria-label="Save as memory"
            />
          </Tooltip>
        )}
        {availableModels.length > 1 ? (
          <ModelPicker
            models={availableModels}
            value={conversation.model_id}
            onChange={onModelSwitch}
            disabled={streaming}
            compact
          />
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>{modelName}</Text>
        )}
        {conversation.total_cost > 0 && (
          <Text type="secondary" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
            ${conversation.total_cost.toFixed(4)}
          </Text>
        )}
        {messageCount >= 50 && (
          <Tooltip title="Only the last 50 messages are sent to the model">
            <Text type="warning" style={{ fontSize: 10 }}>50 msg limit</Text>
          </Tooltip>
        )}
        {contextLength != null && contextLength > 0 && (
          <ContextIndicator used={totalTokens} limit={contextLength} />
        )}
      </div>
    </div>
  );
}
