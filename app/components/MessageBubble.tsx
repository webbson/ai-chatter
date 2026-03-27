import { useState, useRef } from "react";
import { App, Button, Typography, theme, Spin, Modal } from "antd";
import { DownloadOutlined, CopyOutlined, CheckOutlined, FileImageOutlined, ZoomInOutlined } from "@ant-design/icons";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";

const { Text } = Typography;

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  image_url?: string | null;
  model_id?: string | null;
  model_name?: string | null;
  cost?: number | null;
  created_at?: string;
}

interface MessageBubbleProps {
  message: Message;
  showModel?: boolean;
  onUseImageAsReference?: (dataUrl: string) => void;
}

function CodeBlock(props: React.ComponentPropsWithoutRef<"pre">) {
  const [copied, setCopied] = useState(false);
  const preRef = useRef<HTMLPreElement>(null);

  function handleCopy() {
    const code = preRef.current?.textContent ?? "";
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div style={{ position: "relative" }}>
      <pre ref={preRef} {...props} />
      <Button
        type="text"
        size="small"
        icon={copied ? <CheckOutlined /> : <CopyOutlined />}
        onClick={handleCopy}
        aria-label="Copy code"
        style={{
          position: "absolute",
          top: 6,
          right: 6,
          color: copied ? "#52c41a" : "rgba(255,255,255,0.5)",
          fontSize: 12,
          background: "rgba(0,0,0,0.3)",
          borderRadius: 4,
        }}
      />
    </div>
  );
}

export function MessageBubble({ message, showModel, onUseImageAsReference }: MessageBubbleProps) {
  const { token } = theme.useToken();
  const isUser = message.role === "user";

  const bubbleStyle: React.CSSProperties = {
    maxWidth: "75%",
    padding: "10px 14px",
    borderRadius: isUser ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
    background: isUser ? token.colorPrimary : token.colorBgElevated,
    alignSelf: isUser ? "flex-end" : "flex-start",
    wordBreak: "break-word",
    overflow: "hidden",
  };

  return (
    <article
      role="article"
      aria-label={isUser ? "Your message" : "Assistant message"}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: isUser ? "flex-end" : "flex-start",
        marginBottom: 12,
      }}
    >
      <div style={bubbleStyle}>
        {message.image_url && (
          <ImageWithDownload src={message.image_url} onUseAsReference={!isUser ? onUseImageAsReference : undefined} />
        )}
        {message.content && (!message.image_url || isUser) && (
          <div className="markdown-body" style={{ color: isUser ? "#fff" : token.colorText, marginTop: message.image_url ? 8 : 0 }}>
            <ReactMarkdown
              rehypePlugins={[rehypeHighlight as never]}
              components={{ pre: CodeBlock }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        )}
      </div>
      {!isUser && (message.cost != null && message.cost > 0 || (showModel && message.model_name)) && (
        <Text
          type="secondary"
          style={{ fontSize: 11, marginTop: 2, paddingLeft: 4 }}
        >
          {showModel && message.model_name ? message.model_name : ""}
          {showModel && message.model_name && message.cost != null && message.cost > 0 ? " · " : ""}
          {message.cost != null && message.cost > 0 ? `$${message.cost.toFixed(5)}` : ""}
        </Text>
      )}
    </article>
  );
}

function ImageWithDownload({ src, onUseAsReference }: { src: string; onUseAsReference?: (dataUrl: string) => void }) {
  const { message: messageApi } = App.useApp();
  const [hovered, setHovered] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [referenceLoading, setReferenceLoading] = useState(false);

  function handleDownload() {
    const a = document.createElement("a");
    a.href = src;
    a.download = src.split("/").pop() ?? "image.png";
    a.click();
  }

  async function handleUseAsReference() {
    setReferenceLoading(true);
    try {
      const res = await fetch(src);
      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      onUseAsReference?.(dataUrl);
      setModalOpen(false);
    } catch {
      messageApi.error("Failed to load image");
    } finally {
      setReferenceLoading(false);
    }
  }

  return (
    <>
      <div
        style={{ position: "relative", display: "inline-block", cursor: "pointer" }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => setModalOpen(true)}
      >
        <img
          src={src}
          alt="Generated"
          style={{ maxWidth: 300, borderRadius: 8, display: "block" }}
        />
        {hovered && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: 8,
              background: "rgba(0,0,0,0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ZoomInOutlined style={{ fontSize: 32, color: "#fff" }} />
          </div>
        )}
      </div>
      <Modal
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        footer={
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            {onUseAsReference && (
              <Button
                icon={<FileImageOutlined />}
                onClick={handleUseAsReference}
                loading={referenceLoading}
              >
                Use as reference
              </Button>
            )}
            <Button
              icon={<DownloadOutlined />}
              onClick={handleDownload}
            >
              Download
            </Button>
          </div>
        }
        width="auto"
        centered
        styles={{ body: { padding: 0, lineHeight: 0, textAlign: "center" } }}
      >
        <img
          src={src}
          alt="Generated"
          style={{ maxWidth: "80vw", maxHeight: "80vh", borderRadius: 8 }}
        />
      </Modal>
    </>
  );
}

interface StreamingBubbleProps {
  text: string;
  imageUrl?: string;
}

export function StreamingBubble({ text, imageUrl }: StreamingBubbleProps) {
  const { token } = theme.useToken();

  return (
    <div aria-live="polite" aria-label="Assistant is responding" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", marginBottom: 12 }}>
      <div
        style={{
          maxWidth: "75%",
          padding: "10px 14px",
          borderRadius: "16px 16px 16px 4px",
          background: token.colorBgElevated,
          color: token.colorText,
          wordBreak: "break-word",
        }}
      >
        {imageUrl ? (
          <img src={imageUrl} alt="Generating..." style={{ maxWidth: 300, borderRadius: 8 }} />
        ) : text ? (
          <div className="markdown-body">
            <ReactMarkdown rehypePlugins={[rehypeHighlight as never]} components={{ pre: CodeBlock }}>{text}</ReactMarkdown>
          </div>
        ) : (
          <Spin size="small" />
        )}
      </div>
    </div>
  );
}
