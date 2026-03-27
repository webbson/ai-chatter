import { useState, useEffect } from "react";
import { App, Modal, Input, Button, Space, Typography, Spin } from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";

const { Text } = Typography;

interface SummarizeModalProps {
  open: boolean;
  conversationId: string;
  onClose: () => void;
}

export default function SummarizeModal({ open, conversationId, onClose }: SummarizeModalProps) {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [memories, setMemories] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);

  async function fetchSummary() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/summarize`, {
        method: "POST",
      });
      const data = await res.json() as { memories?: string[]; error?: string };
      if (!res.ok || data.error) {
        setError(data.error ?? "Failed to summarize");
        return;
      }
      setMemories(data.memories ?? []);
      setHasFetched(true);
    } catch {
      setError("Failed to connect");
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    const toSave = memories.filter((m) => m.trim());
    if (toSave.length === 0) return;

    setSaving(true);
    try {
      // Save each memory via the customize route's action
      for (const content of toSave) {
        const form = new FormData();
        form.set("_action", "create");
        form.set("content", content);
        await fetch("/customize", { method: "POST", body: form });
      }
      message.success(`${toSave.length} ${toSave.length === 1 ? "memory" : "memories"} saved`);
      handleClose();
    } catch {
      message.error("Failed to save memories");
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    setMemories([]);
    setError(null);
    setHasFetched(false);
    onClose();
  }

  function updateMemory(index: number, value: string) {
    setMemories((prev) => prev.map((m, i) => (i === index ? value : m)));
  }

  function deleteMemory(index: number) {
    setMemories((prev) => prev.filter((_, i) => i !== index));
  }

  function addMemory() {
    setMemories((prev) => [...prev, ""]);
  }

  // Fetch summary when modal opens
  useEffect(() => {
    if (open && !loading && !hasFetched && !error) {
      fetchSummary();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal
      open={open}
      title="Save as Memories"
      onCancel={handleClose}
      footer={
        hasFetched && !loading
          ? [
              <Button key="cancel" onClick={handleClose}>
                Cancel
              </Button>,
              <Button
                key="save"
                type="primary"
                onClick={handleSave}
                loading={saving}
                disabled={memories.filter((m) => m.trim()).length === 0}
              >
                Save {memories.filter((m) => m.trim()).length} {memories.filter((m) => m.trim()).length === 1 ? "Memory" : "Memories"}
              </Button>,
            ]
          : null
      }
    >
      {loading && (
        <div style={{ textAlign: "center", padding: 32 }}>
          <Spin />
          <div style={{ marginTop: 12 }}>
            <Text type="secondary">Analyzing conversation...</Text>
          </div>
        </div>
      )}

      {error && (
        <div style={{ textAlign: "center", padding: 16 }}>
          <Text type="danger">{error}</Text>
          <div style={{ marginTop: 12 }}>
            <Button onClick={fetchSummary}>Retry</Button>
          </div>
        </div>
      )}

      {hasFetched && !loading && (
        <Space orientation="vertical" style={{ width: "100%" }} size={8}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Review and edit these memories before saving. They'll be available across all conversations.
          </Text>
          {memories.map((memory, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <Input.TextArea
                value={memory}
                onChange={(e) => updateMemory(i, e.target.value)}
                autoSize={{ minRows: 1, maxRows: 3 }}
                style={{ flex: 1 }}
              />
              <Button
                type="text"
                danger
                size="small"
                icon={<DeleteOutlined />}
                onClick={() => deleteMemory(i)}
                style={{ marginTop: 4 }}
              />
            </div>
          ))}
          <Button
            type="dashed"
            size="small"
            icon={<PlusOutlined />}
            onClick={addMemory}
            style={{ width: "100%" }}
          >
            Add another
          </Button>
        </Space>
      )}
    </Modal>
  );
}
