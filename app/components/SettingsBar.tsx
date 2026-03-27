import { useState, useRef, useEffect, useCallback } from "react";
import { Select, Slider, Switch, Typography, Input, theme } from "antd";
import { SearchOutlined, UserOutlined } from "@ant-design/icons";
import { useFetcher } from "react-router";
import type { ConversationSettings } from "../../server/validation";

const { Text } = Typography;

interface Preset {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

interface SettingsBarProps {
  conversationId: string;
  settings: ConversationSettings;
  supportedParameters: string[];
  isImage: boolean;
  // Style props (for image models — absorbed from StylePanel)
  stylePreset?: string | null;
  styleCustom?: string | null;
  presets?: Preset[];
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

export function SettingsBar({
  conversationId,
  settings,
  supportedParameters,
  isImage,
  stylePreset,
  styleCustom,
  presets = [],
}: SettingsBarProps) {
  const { token } = theme.useToken();
  const settingsFetcher = useFetcher();
  const styleFetcher = useFetcher();

  // Settings state
  const [temperature, setTemperature] = useState(settings.temperature ?? 1.0);
  const [aspectRatio, setAspectRatio] = useState<string>(settings.aspect_ratio ?? "1:1");
  const [imageSize, setImageSize] = useState<string>(settings.image_size ?? "1K");
  const [webSearch, setWebSearch] = useState(settings.web_search ?? false);
  const [customizations, setCustomizations] = useState(settings.customizations !== false);

  // Style state (for image models)
  const [preset, setPreset] = useState(stylePreset ?? "none");
  const [custom, setCustom] = useState(styleCustom ?? "");
  const savedPreset = useRef(stylePreset ?? "none");
  const savedCustom = useRef(styleCustom ?? "");

  // Debounce refs
  const tempDebounce = useRef<ReturnType<typeof setTimeout>>(undefined);
  const customDebounce = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Cleanup debounce timers on unmount
  useEffect(() => {
    return () => {
      clearTimeout(tempDebounce.current);
      clearTimeout(customDebounce.current);
    };
  }, []);

  const hasTemperature = !isImage && supportedParameters.includes("temperature");
  const hasWebSearch = !isImage;

  function saveSettings(patch: Record<string, unknown>) {
    const merged = {
      ...(hasTemperature && { temperature }),
      ...(isImage && { aspect_ratio: aspectRatio, image_size: imageSize }),
      ...(hasWebSearch && { web_search: webSearch }),
      customizations,
      ...patch,
    };
    settingsFetcher.submit(
      { _action: "updateSettings", settings: JSON.stringify(merged) },
      { method: "post", action: `/chat/${conversationId}` },
    );
  }

  function saveStyle(p: string, c: string) {
    if (p === savedPreset.current && c === savedCustom.current) return;
    savedPreset.current = p;
    savedCustom.current = c;
    styleFetcher.submit(
      { _action: "updateStyle", style_preset: p, style_custom: c },
      { method: "post", action: `/chat/${conversationId}` },
    );
  }

  function handleTemperatureChange(value: number) {
    setTemperature(value);
    clearTimeout(tempDebounce.current);
    tempDebounce.current = setTimeout(() => saveSettings({ temperature: value }), 400);
  }

  function handleAspectRatioChange(value: string) {
    setAspectRatio(value);
    saveSettings({ aspect_ratio: value as ConversationSettings["aspect_ratio"] });
  }

  function handleImageSizeChange(value: string) {
    setImageSize(value);
    saveSettings({ image_size: value as ConversationSettings["image_size"] });
  }

  function handleWebSearchChange(checked: boolean) {
    setWebSearch(checked);
    saveSettings({ web_search: checked });
  }

  function handleCustomizationsChange(checked: boolean) {
    setCustomizations(checked);
    saveSettings({ customizations: checked });
  }

  // Style handlers (image only)
  useEffect(() => {
    if (isImage) saveStyle(preset, custom);
  }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleCustomChange(value: string) {
    setCustom(value);
    clearTimeout(customDebounce.current);
    customDebounce.current = setTimeout(() => saveStyle(preset, value), 600);
  }

  const showImageSettings = isImage;
  const showTextSettings = hasTemperature || hasWebSearch;

  return (
    <div
      style={{
        padding: "8px 16px",
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
        display: "flex",
        alignItems: "center",
        gap: 14,
        flexWrap: "wrap",
        flexShrink: 0,
      }}
    >
      {/* Image settings */}
      {showImageSettings && (
        <>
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
            style={{ width: 140 }}
            size="small"
          />
          {preset === "custom" && (
            <Input
              value={custom}
              onChange={(e) => handleCustomChange(e.target.value)}
              placeholder="Describe the style..."
              style={{ width: 200 }}
              size="small"
              allowClear
            />
          )}

          <Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
            Ratio:
          </Text>
          <Select
            value={aspectRatio}
            onChange={handleAspectRatioChange}
            options={ASPECT_RATIOS}
            style={{ width: 80 }}
            size="small"
          />

          <Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
            Size:
          </Text>
          <Select
            value={imageSize}
            onChange={handleImageSizeChange}
            options={IMAGE_SIZES}
            style={{ width: 75 }}
            size="small"
          />
        </>
      )}

      {/* Text model settings */}
      {hasTemperature && (
        <>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Temp:
          </Text>
          <Slider
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={handleTemperatureChange}
            style={{ width: 100, margin: 0 }}
            tooltip={{ formatter: (v) => v?.toFixed(1) }}
          />
          <Text style={{ fontSize: 12, minWidth: 24, textAlign: "center" }}>
            {temperature.toFixed(1)}
          </Text>
        </>
      )}

      {hasWebSearch && (
        <>
          <Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
            <SearchOutlined style={{ marginRight: 4 }} />
            Web:
          </Text>
          <Switch
            size="small"
            checked={webSearch}
            onChange={handleWebSearchChange}
          />
        </>
      )}

      <Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
        <UserOutlined style={{ marginRight: 4 }} />
        Customize:
      </Text>
      <Switch
        size="small"
        checked={customizations}
        onChange={handleCustomizationsChange}
      />
    </div>
  );
}
