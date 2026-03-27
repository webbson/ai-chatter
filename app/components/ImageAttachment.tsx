import { useRef, useCallback } from "react";
import { Button, theme } from "antd";
import { PaperClipOutlined, CloseOutlined } from "@ant-design/icons";

interface ImageAttachmentProps {
  image: string | null; // data URL
  onImageChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function ImageAttachment({ image, onImageChange, disabled }: ImageAttachmentProps) {
  const { token } = theme.useToken();
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    onImageChange(dataUrl);
    e.target.value = "";
  }

  // Thumbnail-only mode (for the row above the input)
  if (image) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ position: "relative", display: "inline-block" }}>
          <img
            src={image}
            alt="Attached"
            style={{
              height: 48,
              borderRadius: 6,
              border: `1px solid ${token.colorBorderSecondary}`,
            }}
          />
          <Button
            type="text"
            size="small"
            icon={<CloseOutlined />}
            onClick={() => onImageChange(null)}
            aria-label="Remove attached image"
            style={{
              position: "absolute",
              top: -6,
              right: -6,
              background: token.colorBgElevated,
              borderRadius: "50%",
              width: 18,
              height: 18,
              minWidth: 18,
              padding: 0,
              fontSize: 10,
              boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
            }}
          />
        </div>
      </div>
    );
  }

  // Button-only mode (inline with textarea, stretches to fill height)
  return (
    <div style={{ display: "flex", alignItems: "stretch" }}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        style={{ display: "none" }}
      />
      <Button
        icon={<PaperClipOutlined />}
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        title="Attach image"
        aria-label="Attach image"
        style={{ height: "auto", minHeight: 0 }}
      />
    </div>
  );
}

/** Hook to handle paste events for image attachment */
export function useImagePaste(onImageChange: (dataUrl: string) => void) {
  return useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            fileToDataUrl(file).then(onImageChange);
          }
          return;
        }
      }
    },
    [onImageChange]
  );
}
