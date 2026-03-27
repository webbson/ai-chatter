import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createUser,
  createAssistantMessageWithCost,
  getUserConversations,
} from "../queries";

// Minimal D1Statement mock
function makeStatement(overrides: Partial<D1PreparedStatement> = {}): D1PreparedStatement {
  const stmt: D1PreparedStatement = {
    bind: vi.fn().mockReturnThis(),
    first: vi.fn().mockResolvedValue(null),
    run: vi.fn().mockResolvedValue({ success: true, results: [], meta: {} }),
    all: vi.fn().mockResolvedValue({ results: [], success: true, meta: {} }),
    raw: vi.fn().mockResolvedValue([]),
    ...overrides,
  } as unknown as D1PreparedStatement;
  return stmt;
}

function makeDb(prepareOverride?: (sql: string) => D1PreparedStatement): D1Database {
  const db: D1Database = {
    prepare: vi.fn().mockImplementation(prepareOverride ?? (() => makeStatement())),
    batch: vi.fn().mockResolvedValue([]),
    exec: vi.fn().mockResolvedValue({ count: 0, duration: 0 }),
    dump: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
  } as unknown as D1Database;
  return db;
}

describe("createUser", () => {
  it("calls db.prepare with INSERT SQL and binds id, email, displayName", async () => {
    const stmt = makeStatement({
      first: vi.fn().mockResolvedValue({ id: "01ARZ3NDEKTSV4RRFFQ69G5FAV" }),
    });
    const db = makeDb(() => stmt);

    const id = await createUser(db, "alice@example.com", "Alice");

    expect(db.prepare).toHaveBeenCalledWith(
      "INSERT INTO users (id, email, display_name) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET email=email RETURNING id",
    );
    // bind called with (generatedId, email, displayName)
    const bindArgs = (stmt.bind as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(bindArgs[0]).toMatch(/^[0-9A-Z]{26}$/); // ulid
    expect(bindArgs[1]).toBe("alice@example.com");
    expect(bindArgs[2]).toBe("Alice");
    expect(stmt.first).toHaveBeenCalled();
    expect(typeof id).toBe("string");
  });
});

describe("createAssistantMessageWithCost", () => {
  it("calls db.batch with two statements for atomicity", async () => {
    const insertStmt = makeStatement();
    const updateStmt = makeStatement();
    let callCount = 0;
    const db = makeDb(() => (callCount++ === 0 ? insertStmt : updateStmt));

    await createAssistantMessageWithCost(db, {
      id: "msg_01",
      conversationId: "conv_01",
      content: "Hello",
      modelId: "gpt-4o",
      inputTokens: 10,
      outputTokens: 20,
      cost: 0.0005,
    });

    expect(db.batch).toHaveBeenCalledOnce();
    const batchArgs: D1PreparedStatement[] = (db.batch as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(batchArgs).toHaveLength(2);
  });

  it("binds correct values to INSERT statement", async () => {
    const insertStmt = makeStatement();
    const updateStmt = makeStatement();
    let callCount = 0;
    const db = makeDb(() => (callCount++ === 0 ? insertStmt : updateStmt));

    await createAssistantMessageWithCost(db, {
      id: "msg_01",
      conversationId: "conv_01",
      content: "Hello",
      imageKeys: null,
      modelId: "gpt-4o",
      inputTokens: 10,
      outputTokens: 20,
      cost: 0.0005,
    });

    const insertBindArgs = (insertStmt.bind as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(insertBindArgs[0]).toBe("msg_01");
    expect(insertBindArgs[1]).toBe("conv_01");
    expect(insertBindArgs[2]).toBe("Hello");
    expect(insertBindArgs[4]).toBe("gpt-4o");
    expect(insertBindArgs[5]).toBe(10);
    expect(insertBindArgs[6]).toBe(20);
    expect(insertBindArgs[7]).toBe(0.0005);
  });

  it("binds cost and conversationId to UPDATE statement", async () => {
    const insertStmt = makeStatement();
    const updateStmt = makeStatement();
    let callCount = 0;
    const db = makeDb(() => (callCount++ === 0 ? insertStmt : updateStmt));

    await createAssistantMessageWithCost(db, {
      id: "msg_02",
      conversationId: "conv_02",
      content: "Hi",
      modelId: "claude-3",
      inputTokens: 5,
      outputTokens: 15,
      cost: 0.001,
    });

    const updateBindArgs = (updateStmt.bind as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(updateBindArgs[0]).toBe(0.001);
    expect(updateBindArgs[1]).toBe("conv_02");
  });
});

describe("getUserConversations", () => {
  it("queries with correct user_id binding and returns results", async () => {
    const fakeConversations = [
      { id: "c1", title: "Chat 1", model_id: "gpt-4o", total_cost: 0.01, updated_at: "2024-01-01" },
    ];
    const stmt = makeStatement({
      all: vi.fn().mockResolvedValue({ results: fakeConversations, success: true, meta: {} }),
    });
    const db = makeDb(() => stmt);

    const results = await getUserConversations(db, "user_01");

    expect(db.prepare).toHaveBeenCalledWith(
      "SELECT id, title, model_id, total_cost, is_favorite, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC",
    );
    const bindArgs = (stmt.bind as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(bindArgs[0]).toBe("user_01");
    expect(results).toEqual(fakeConversations);
  });

  it("returns empty array when no conversations exist", async () => {
    const stmt = makeStatement({
      all: vi.fn().mockResolvedValue({ results: [], success: true, meta: {} }),
    });
    const db = makeDb(() => stmt);

    const results = await getUserConversations(db, "user_empty");
    expect(results).toEqual([]);
  });
});
