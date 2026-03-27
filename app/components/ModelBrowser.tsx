import { useState } from "react";
import {
  Modal,
  List,
  Button,
  Input,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import { SearchOutlined } from "@ant-design/icons";
import { getTier, type ModelRow } from "../../server/lib/models";

const { Text } = Typography;

export const TIER_COLORS: Record<string, string> = {
  budget: "green",
  mid: "blue",
  premium: "purple",
};

export function fmtPrice(price: number): string {
  if (price === 0) return "0";
  if (price < 0.01) return price.toFixed(4);
  if (price < 1) return price.toFixed(2);
  return price.toFixed(price % 1 === 0 ? 0 : 2);
}

export function fmtCtx(contextLength: number | null): string {
  if (!contextLength) return "";
  if (contextLength >= 1_000_000) return `${(contextLength / 1_000_000).toFixed(1)}M ctx`;
  return `${(contextLength / 1000).toFixed(0)}K ctx`;
}

type SortKey = "price" | "name" | "context";

export interface ModelBrowserModalProps {
  open: boolean;
  type: "text" | "image";
  allModels: ModelRow[];
  enabled: string[];
  onAdd: (id: string) => void;
  onClose: () => void;
}

export default function ModelBrowserModal({
  open,
  type,
  allModels,
  enabled,
  onAdd,
  onClose,
}: ModelBrowserModalProps) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("price");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [hideEnabled, setHideEnabled] = useState(false);

  const filtered = allModels
    .filter((m) => m.modality === type)
    .filter((m) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q);
    })
    .filter((m) => {
      if (tierFilter === "all") return true;
      return getTier(m.output_price_per_million) === tierFilter;
    })
    .filter((m) => !hideEnabled || !enabled.includes(m.id))
    .sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "context") return (b.context_length ?? 0) - (a.context_length ?? 0);
      return a.output_price_per_million - b.output_price_per_million;
    });

  return (
    <Modal
      title={`Add ${type === "image" ? "Image" : "Chat"} Models`}
      open={open}
      onCancel={() => {
        setSearch("");
        setSortBy("price");
        setTierFilter("all");
        setHideEnabled(false);
        onClose();
      }}
      footer={null}
      width={640}
    >
      <Space orientation="vertical" style={{ width: "100%" }} size={8}>
        <Input
          placeholder="Search by name or provider..."
          prefix={<SearchOutlined />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
        />
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Select
            value={tierFilter}
            onChange={setTierFilter}
            size="small"
            style={{ width: 100 }}
            options={[
              { value: "all", label: "All tiers" },
              { value: "budget", label: "Budget" },
              { value: "mid", label: "Mid" },
              { value: "premium", label: "Premium" },
            ]}
          />
          <Select
            value={sortBy}
            onChange={setSortBy}
            size="small"
            style={{ width: 120 }}
            options={[
              { value: "price", label: "Sort: Price" },
              { value: "name", label: "Sort: Name" },
              { value: "context", label: "Sort: Context" },
            ]}
          />
          <Button
            size="small"
            type={hideEnabled ? "primary" : "default"}
            onClick={() => setHideEnabled((p) => !p)}
          >
            {hideEnabled ? "Showing new only" : "Hide added"}
          </Button>
          <Text type="secondary" style={{ fontSize: 12, marginLeft: "auto" }}>
            {filtered.length} models
          </Text>
        </div>
      </Space>
      <div style={{ maxHeight: 400, overflowY: "auto", marginTop: 8 }}>
        <List
          size="small"
          dataSource={filtered}
          locale={{ emptyText: "No models found" }}
          renderItem={(model) => {
            const isEnabled = enabled.includes(model.id);
            const tier = getTier(model.output_price_per_million);
            return (
              <List.Item
                actions={[
                  <Button
                    key="add"
                    type={isEnabled ? "default" : "primary"}
                    size="small"
                    disabled={isEnabled}
                    onClick={() => onAdd(model.id)}
                  >
                    {isEnabled ? "Added" : "Add"}
                  </Button>,
                ]}
              >
                <List.Item.Meta
                  title={
                    <span>
                      {model.name}{" "}
                      <Tag color={TIER_COLORS[tier]} style={{ fontSize: 10 }}>
                        {tier}
                      </Tag>
                    </span>
                  }
                  description={
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {model.id} · ${fmtPrice(model.input_price_per_million)}/M in · ${fmtPrice(model.output_price_per_million)}/M out
                      {model.context_length ? ` · ${fmtCtx(model.context_length)}` : ""}
                    </Text>
                  }
                />
              </List.Item>
            );
          }}
        />
      </div>
    </Modal>
  );
}
