/**
 * context hook: inject relevant memories into each LLM turn.
 *
 * Before each LLM call, extracts the user's latest message, builds an
 * enriched query from recent messages, and retrieves relevant memories
 * from SilverFinger to inject as context.
 */

import type { SilverFingerClient, SearchResult } from "../client.js";

interface Message {
  role: string;
  content: string | Array<{ type: string; text?: string }>;
}

export function createRetrieveHook(client: SilverFingerClient) {
  return async (event: { messages?: Message[] }, _ctx: unknown) => {
    try {
      const messages = event.messages;
      if (!messages || messages.length === 0) return {};

      // Extract latest user message
      const userMessages = messages.filter((m) => m.role === "user");
      if (userMessages.length === 0) return {};

      const currentPrompt = extractText(userMessages[userMessages.length - 1]);
      if (!currentPrompt || currentPrompt.length < 10) return {};

      // Build enriched query from last 3-5 user messages for broader recall
      const recentUserMessages = userMessages.slice(-5);
      const enrichedQuery = recentUserMessages
        .map(extractText)
        .filter(Boolean)
        .join(" ");

      const results = await client.searchWithContext(
        currentPrompt,
        enrichedQuery,
        5
      );

      if (results.length === 0) return {};

      // Build context block
      const contextBlock = formatMemoryContext(results);

      // Inject as a system-reminder style message
      const injectedMessage: Message = {
        role: "user",
        content: [
          {
            type: "text",
            text: `<system-reminder>\n${contextBlock}\n</system-reminder>`,
          },
        ],
      };

      // Insert before the last user message
      const newMessages = [...messages];
      const lastUserIdx = newMessages.length - 1;
      newMessages.splice(lastUserIdx, 0, injectedMessage);

      return { messages: newMessages };
    } catch (err) {
      console.error("[fingerpie] retrieve hook failed:", err);
      return {};
    }
  };
}

function extractText(message: Message): string {
  if (typeof message.content === "string") return message.content;
  if (Array.isArray(message.content)) {
    return message.content
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text!)
      .join(" ");
  }
  return "";
}

function formatMemoryContext(results: SearchResult[]): string {
  const lines = ["[fingerpie] Relevant memories:"];
  for (const r of results) {
    const tag = r.item.tags[0] ?? "note";
    const score = r.score.toFixed(2);
    const content = r.item.content.replace(/\n/g, " ").trim();
    const truncated =
      content.length > 200 ? content.slice(0, 197) + "..." : content;
    lines.push(`- **[${tag}]** (${score}) ${truncated}`);
  }
  return lines.join("\n");
}
