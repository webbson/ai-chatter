import { useState, useEffect, useRef } from "react";
import { Input, Select, Typography, theme } from "antd";
import { useFetcher } from "react-router";

const { Text } = Typography;

interface Preset {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

interface StylePanelProps {
  conversationId: string;
  stylePreset: string | null;
  styleCustom: string | null;
  presets: Preset[];
}

export function StylePanel({
  conversationId,
  stylePreset,
  styleCustom,
  presets,
}: StylePanelProps) {
  const { token } = theme.useToken();
  const fetcher = useFetcher();
  const [preset, setPreset] = useState(stylePreset ?? "none");
  const [custom, setCustom] = useState(styleCustom ?? "");
  const savedPreset = useRef(stylePreset ?? "none");
  const savedCustom = useRef(styleCustom ?? "");
  const customDebounce = useRef<ReturnType<typeof setTimeout>>(undefined);

  function save(p: string, c: string) {
    if (p === savedPreset.current && c === savedCustom.current) return;
    savedPreset.current = p;
    savedCustom.current = c;
    fetcher.submit(
      {
        _action: "updateStyle",
        style_preset: p,
        style_custom: c,
      },
      { method: "post", action: `/chat/${conversationId}` }
    );
  }

  // Auto-save when preset changes
  useEffect(() => {
    save(preset, custom);
  }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced auto-save when custom text changes
  function handleCustomChange(value: string) {
    setCustom(value);
    clearTimeout(customDebounce.current);
    customDebounce.current = setTimeout(() => save(preset, value), 600);
  }

  return (
    <div
      style={{
        padding: "8px 16px",
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
        display: "flex",
        alignItems: "center",
        gap: 10,
        flexWrap: "wrap",
        flexShrink: 0,
      }}
    >
      <Text type="secondary" style={{ fontSize: 12 }}>
        Style:
      </Text>
      <Select
        value={preset}
        onChange={setPreset}
        options={[
          { value: "none", label: "None" },
          ...presets.map((p) => ({ value: p.id ?? p.name, label: p.name })),
          { value: "custom", label: "Custom" },
        ]}
        style={{ width: 160 }}
        size="small"
      />
      {preset === "custom" && (
        <Input
          value={custom}
          onChange={(e) => handleCustomChange(e.target.value)}
          placeholder="Describe the style..."
          style={{ width: 220 }}
          size="small"
          allowClear
          autoFocus
        />
      )}
    </div>
  );
}
