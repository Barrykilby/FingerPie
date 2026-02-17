/**
 * memory_store tool: explicit memory storage the agent can call.
 */

import { Type } from "@mariozechner/pi-ai";
import type { SilverFingerClient } from "../client.js";

export function createStoreTool(
  client: SilverFingerClient,
  sessionId: string
) {
  return {
    name: "memory_store",
    label: "Memory Store",
    description:
      "Store a new memory for future sessions. Use this to save insights, decisions, patterns, gotchas, or user preferences that should persist across sessions.",
    parameters: Type.Object({
      content: Type.String({ description: "The memory content to store" }),
      tags: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "Memory type tags: insight, decision, pattern, gotcha, context, preference",
        })
      ),
    }),

    async execute(
      _toolCallId: string,
      params: { content: string; tags?: string[] },
      _signal: AbortSignal | undefined,
      _onUpdate: unknown,
      _ctx: unknown
    ) {
      try {
        const tags = params.tags ?? ["note"];
        const result = await client.insertWithDedup(
          params.content,
          "memories",
          tags,
          {
            session_id: sessionId,
            source: "agent",
          }
        );

        if (result.duplicate_of) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Memory already exists (duplicate of ${result.duplicate_of}).`,
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: `Memory stored (id: ${result.item_id}, links: ${result.links_created}).`,
            },
          ],
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Memory store failed: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
          isError: true,
        };
      }
    },
  };
}
