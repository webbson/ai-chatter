import { describe, it, expect } from "vitest";
import {
  createConversationSchema,
  memoryActionSchema,
  validateImageDataUrl,
  formToObject,
  MAX_IMAGE_SIZE,
} from "../validation";

// ─── createConversationSchema ──────────────────────────────────────────────────

describe("createConversationSchema", () => {
  it("accepts valid input with defaults applied", () => {
    const result = createConversationSchema.safeParse({
      modelId: "gpt-4o",
      content: "Hello world",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.stylePreset).toBe("none");
    expect(result.data.styleCustom).toBe("");
    expect(result.data.imageDataUrl).toBe("");
  });

  it("accepts full valid input", () => {
    const result = createConversationSchema.safeParse({
      modelId: "claude-3",
      content: "Write a poem",
      stylePreset: "formal",
      styleCustom: "  trimmed  ",
      imageDataUrl: "data:image/png;base64,abc",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.styleCustom).toBe("trimmed");
  });

  it("rejects missing modelId", () => {
    const result = createConversationSchema.safeParse({ content: "Hello" });
    expect(result.success).toBe(false);
  });

  it("rejects missing content", () => {
    const result = createConversationSchema.safeParse({ modelId: "gpt-4o" });
    expect(result.success).toBe(false);
  });

  it("rejects empty content string", () => {
    const result = createConversationSchema.safeParse({ modelId: "gpt-4o", content: "" });
    expect(result.success).toBe(false);
  });

  it("rejects empty modelId string", () => {
    const result = createConversationSchema.safeParse({ modelId: "", content: "Hi" });
    expect(result.success).toBe(false);
  });
});

// ─── memoryActionSchema ────────────────────────────────────────────────────────

describe("memoryActionSchema", () => {
  it("accepts create action with content", () => {
    const result = memoryActionSchema.safeParse({
      _action: "create",
      content: "Remember this",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data._action).toBe("create");
  });

  it("rejects create action with empty content", () => {
    const result = memoryActionSchema.safeParse({ _action: "create", content: "" });
    expect(result.success).toBe(false);
  });

  it("accepts update action with id and content", () => {
    const result = memoryActionSchema.safeParse({
      _action: "update",
      id: "mem_01",
      content: "Updated memory",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data._action).toBe("update");
  });

  it("rejects update action missing id", () => {
    const result = memoryActionSchema.safeParse({ _action: "update", content: "Updated" });
    expect(result.success).toBe(false);
  });

  it("rejects update action with empty id", () => {
    const result = memoryActionSchema.safeParse({ _action: "update", id: "", content: "Updated" });
    expect(result.success).toBe(false);
  });

  it("accepts delete action with id", () => {
    const result = memoryActionSchema.safeParse({ _action: "delete", id: "mem_01" });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data._action).toBe("delete");
  });

  it("rejects delete action missing id", () => {
    const result = memoryActionSchema.safeParse({ _action: "delete" });
    expect(result.success).toBe(false);
  });

  it("rejects unknown action discriminant", () => {
    const result = memoryActionSchema.safeParse({ _action: "unknown", content: "x" });
    expect(result.success).toBe(false);
  });
});

// ─── validateImageDataUrl ──────────────────────────────────────────────────────

// Minimal valid base64 for a tiny image (< 10MB)
const VALID_PNG_BASE64 = "iVBORw0KGgo="; // small enough

describe("validateImageDataUrl", () => {
  it("returns parsed result for valid png data URL", () => {
    const result = validateImageDataUrl(`data:image/png;base64,${VALID_PNG_BASE64}`);
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.mimeType).toBe("image/png");
    expect(result.base64).toBe(VALID_PNG_BASE64);
    expect(result.ext).toBe("png");
  });

  it("returns parsed result for valid jpeg data URL", () => {
    const result = validateImageDataUrl(`data:image/jpeg;base64,${VALID_PNG_BASE64}`);
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.mimeType).toBe("image/jpeg");
    expect(result.ext).toBe("jpeg");
  });

  it("returns error for invalid mime type", () => {
    const result = validateImageDataUrl(`data:image/bmp;base64,${VALID_PNG_BASE64}`);
    expect("error" in result).toBe(true);
    if (!("error" in result)) return;
    expect(result.error).toMatch(/Unsupported image type/);
  });

  it("returns error for non-image mime type", () => {
    const result = validateImageDataUrl(`data:text/plain;base64,${VALID_PNG_BASE64}`);
    expect("error" in result).toBe(true);
  });

  it("returns error for malformed data URL (no base64 prefix)", () => {
    const result = validateImageDataUrl("not-a-data-url");
    expect("error" in result).toBe(true);
    if (!("error" in result)) return;
    expect(result.error).toMatch(/Invalid image data URL format/);
  });

  it("returns error for malformed data URL (missing comma)", () => {
    const result = validateImageDataUrl("data:image/png;base64");
    expect("error" in result).toBe(true);
  });

  it("returns error for oversized image", () => {
    // Each base64 char encodes 6 bits, so ~0.75 bytes decoded.
    // MAX_IMAGE_SIZE is 10MB = 10485760 bytes. Need base64 length > 10485760 * 4/3 ≈ 13981014
    const oversizedBase64 = "A".repeat(Math.ceil((MAX_IMAGE_SIZE + 1) * (4 / 3)) + 10);
    const result = validateImageDataUrl(`data:image/png;base64,${oversizedBase64}`);
    expect("error" in result).toBe(true);
    if (!("error" in result)) return;
    expect(result.error).toMatch(/too large/);
  });
});

// ─── formToObject ──────────────────────────────────────────────────────────────

describe("formToObject", () => {
  it("converts FormData entries to a plain object", () => {
    const form = new FormData();
    form.append("modelId", "gpt-4o");
    form.append("content", "Hello");
    const result = formToObject(form);
    expect(result).toEqual({ modelId: "gpt-4o", content: "Hello" });
  });

  it("returns empty object for empty FormData", () => {
    const form = new FormData();
    expect(formToObject(form)).toEqual({});
  });

  it("last value wins for duplicate keys", () => {
    const form = new FormData();
    form.append("key", "first");
    form.append("key", "second");
    const result = formToObject(form);
    // FormData.entries() yields both; last write wins in the loop
    expect(result["key"]).toBe("second");
  });

  it("omits File entries (only strings included)", () => {
    const form = new FormData();
    form.append("name", "Alice");
    form.append("file", new Blob(["data"]), "test.png");
    const result = formToObject(form);
    expect(result).toEqual({ name: "Alice" });
    expect("file" in result).toBe(false);
  });
});
