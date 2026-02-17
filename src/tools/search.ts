/**
 * memory_search tool: explicit memory retrieval the agent can call.
 */

import { Type } from "@mariozechner/pi-ai";
import type { SilverFingerClient } from "../client.js";

export function createSearchTool(client: SilverFingerClient) {
  return {
    name: "memory_search",
    label: "Memory Search",
    description:
      "Search the memory engine for relevant memories, past decisions, patterns, and insights. Use this when you need to recall something from previous sessions.",
    parameters: Type.Object({
      query: Type.String({ description: "The search query" }),
      limit: Type.Optional(
        Type.Number({ description: "Maximum number of results (default: 10)" })
      ),
      collection: Type.Optional(
        Type.String({
          description:
            "Optional collection to search in (memories, sessions, observations)",
        })
      ),
    }),

    async execute(
      _toolCallId: string,
      params: { query: string; limit?: number; collection?: string },
      _signal: AbortSignal | undefined,
      _onUpdate: unknown,
      _ctx: unknown
    ) {
      try {
        const results = await client.searchWithContext(
          params.query,
          params.query,
          params.limit ?? 10,
          params.collection
        );

        if (results.length === 0) {
          return {
            content: [
              { type: "text" as const, text: "No memories found for that query." },
            ],
          };
        }

        const lines = results.map((r) => {
          const tag = r.item.tags[0] ?? "note";
          const score = r.score.toFixed(2);
          const collection = r.item.collection;
          return `[${tag}] (score: ${score}, collection: ${collection})\n${r.item.content}`;
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Found ${results.length} memories:\n\n${lines.join("\n\n---\n\n")}`,
            },
          ],
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Memory search failed: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
          isError: true,
        };
      }
    },
  };
}
