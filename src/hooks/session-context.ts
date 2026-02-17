/**
 * before_agent_start hook: inject session context into system prompt.
 *
 * Fetches stats, recent sessions, and recent memories from SilverFinger
 * and appends them to the system prompt so the agent has context.
 */

import type { SilverFingerClient, Item } from "../client.js";

export function createSessionContextHook(client: SilverFingerClient, sessionId: string) {
  return async (event: { systemPrompt?: string }, _ctx: unknown) => {
    try {
      const [stats, recentSessions, recentMemories] = await Promise.all([
        client.getStats(),
        client.listItems("sessions", 5),
        client.listItems("memories", 10),
      ]);

      const lines: string[] = [
        "",
        "# [fingerpie] memory context",
        "",
        `**Session:** ${sessionId}`,
        "",
      ];

      // Recent sessions
      if (recentSessions.length > 0) {
        lines.push("## Recent Sessions");
        lines.push("| ID | Time | Summary |");
        lines.push("|----|------|---------|");
        for (const session of recentSessions) {
          const sid = session.id.slice(0, 8);
          const time = formatRelativeTime(session.created_at);
          const summary = truncate(session.content, 60);
          lines.push(`| #${sid} | ${time} | ${summary} |`);
        }
        lines.push("");
      }

      // Recent memories
      if (recentMemories.length > 0) {
        lines.push("## Recent Memories");
        for (const mem of recentMemories) {
          const tag = mem.tags[0] ?? "note";
          const content = truncate(mem.content, 80);
          lines.push(`- **[${tag}]** ${content}`);
        }
        lines.push("");
      }

      // Counts
      const memCount = stats.items_by_collection["memories"] ?? 0;
      const obsCount = stats.items_by_collection["observations"] ?? 0;
      lines.push(`*${memCount} memories, ${obsCount} pending observations*`);
      lines.push("");
      lines.push(
        '*Use `memory_search` tool to query, or store with `memory_store`*'
      );

      return {
        systemPrompt: (event.systemPrompt ?? "") + lines.join("\n"),
      };
    } catch (err) {
      // If SilverFinger is down, don't block the agent
      console.error("[fingerpie] session-context hook failed:", err);
      return {};
    }
  };
}

function formatRelativeTime(isoDate: string): string {
  const now = Date.now();
  const then = new Date(isoDate).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60_000);
  const diffHour = Math.floor(diffMs / 3_600_000);
  const diffDay = Math.floor(diffMs / 86_400_000);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  return `${diffDay}d ago`;
}

function truncate(text: string, maxLen: number): string {
  const oneLine = text.replace(/\n/g, " ").trim();
  if (oneLine.length <= maxLen) return oneLine;
  return oneLine.slice(0, maxLen - 3) + "...";
}
