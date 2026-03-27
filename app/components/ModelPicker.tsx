import { Select, Typography } from "antd";
import type { ModelRow } from "../../server/lib/models";
import { getTier } from "../../server/lib/models";

const { Text } = Typography;

const TIER_LABEL: Record<string, string> = {
  budget: "Budget",
  mid: "Mid",
  premium: "Premium",
};

const TIER_ORDER: Record<string, number> = { budget: 0, mid: 1, premium: 2 };

function fmtPrice(price: number): string {
  if (price === 0) return "0";
  if (price < 0.01) return price.toFixed(4);
  if (price < 1) return price.toFixed(2);
  return price.toFixed(price % 1 === 0 ? 0 : 2);
}

interface ModelPickerProps {
  models: ModelRow[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function ModelPicker({ models, value, onChange, disabled, compact }: ModelPickerProps) {
  const grouped = models.reduce<Record<string, ModelRow[]>>((acc, m) => {
    const tier = getTier(m.output_price_per_million);
    if (!acc[tier]) acc[tier] = [];
    acc[tier].push(m);
    return acc;
  }, {});

  const options = Object.entries(grouped)
    .sort(([a], [b]) => (TIER_ORDER[a] ?? 0) - (TIER_ORDER[b] ?? 0))
    .map(([tier, items]) => ({
      label: TIER_LABEL[tier] ?? tier,
      options: items.map((m) => ({
        value: m.id,
        label: (
          <span>
            {m.name}{" "}
            <Text type="secondary" style={{ fontSize: 11 }}>
              ${fmtPrice(m.output_price_per_million)}/M out
            </Text>
          </span>
        ),
      })),
    }));

  return (
    <Select
      value={value}
      onChange={onChange}
      options={options}
      disabled={disabled}
      aria-label="Select model"
      style={{ minWidth: compact ? 160 : 200, width: "100%" }}
      popupMatchSelectWidth={false}
      size={compact ? "small" : undefined}
      variant={compact ? "borderless" : undefined}
    />
  );
}
