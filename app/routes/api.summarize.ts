import type { Route } from "./+types/api.summarize";
import { getUser } from "../../server/lib/auth.server";
import {
  getConversation,
  getConversationHistory,
  getSetting,
  insertUsageLog,
} from "../../server/db/queries";
import { calculateCost } from "../../server/lib/models";

const SUMMARIZE_PROMPT = `You are analyzing a conversation between a user and an AI assistant. Extract 2-4 useful memories that would help the assistant in future conversations.

Focus on:
- Conclusions reached, decisions made, or solutions found
- The user's preferences, opinions, or expertise revealed through the conversation
- Important context about the user's situation, projects, or goals
- Technical choices or approaches the user favors

Do NOT:
- Summarize what the user said or asked ("The user asked about X")
- Describe the conversation flow
- Include trivial or obvious facts

Write each memory as a standalone fact, one per line. Be concise and specific. No bullet points or numbering.`;

export async function action({ request, params, context }: Route.ActionArgs) {
  const { DB, ADMIN_EMAILS, OPENROUTER_API_KEY } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);
  const conversationId = params.conversationId;

  if (!conversationId) {
    return Response.json({ error: "Missing conversation ID" }, { status: 400 });
  }

  const conversation = await getConversation(DB, conversationId, user.id);
  if (!conversation) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  // Get the summary model from admin settings
  const summaryModel = await getSetting(DB, "memory_summary_model");
  if (!summaryModel) {
    return Response.json(
      { error: "No summary model configured. Ask an admin to set one in Settings." },
      { status: 422 },
    );
  }

  // Load conversation history
  const history = await getConversationHistory(DB, conversationId, 50);
  if (history.length === 0) {
    return Response.json({ error: "Conversation has no messages" }, { status: 422 });
  }

  // Build messages for the summary model
  const conversationText = history
    .map((m) => `${m.role}: ${m.content}`)
    .join("\n");

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: summaryModel,
      messages: [
        { role: "system", content: SUMMARIZE_PROMPT },
        { role: "user", content: conversationText },
      ],
      stream: false,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    return Response.json(
      { error: `Summary model error: ${response.status}` },
      { status: 502 },
    );
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_cost?: number; cost?: number };
  };

  // Track usage in usage_log
  const inputTokens = json.usage?.prompt_tokens ?? 0;
  const outputTokens = json.usage?.completion_tokens ?? 0;
  const cost = json.usage?.total_cost ?? json.usage?.cost ?? calculateCost(summaryModel, inputTokens, outputTokens);

  if (inputTokens > 0 || outputTokens > 0) {
    await insertUsageLog(DB, user.id, summaryModel, inputTokens, outputTokens, cost);
  }

  const content = json.choices?.[0]?.message?.content ?? "";
  const memories = content
    .split("\n")
    .map((line) => line.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter((line) => line.length > 0);

  return Response.json({ memories });
}
