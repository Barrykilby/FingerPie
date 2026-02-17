/**
 * /memory command: search and display memories.
 */

import type { SilverFingerClient } from "../client.js";

export function createMemoryCommand(client: SilverFingerClient) {
  return {
    description: "Search memories — usage: /memory <query>",

    handler: async (args: string, ctx: { ui: { notify: (msg: string, type?: string) => void } }) => {
      const query = args.trim();
      if (!query) {
        ctx.ui.notify("Usage: /memory <search query>", "warning");
        return;
      }

      try {
        const results = await client.searchWithContext(query, query, 10);

        if (results.length === 0) {
          ctx.ui.notify("No memories found.", "info");
          return;
        }

        const lines = results.map((r) => {
          const tag = r.item.tags[0] ?? "note";
          const score = r.score.toFixed(2);
          return `[${tag}] (${score}) ${r.item.content.slice(0, 120)}`;
        });

        ctx.ui.notify(
          `Found ${results.length} memories:\n${lines.join("\n")}`,
          "info"
        );
      } catch (err) {
        ctx.ui.notify(
          `Search failed: ${err instanceof Error ? err.message : String(err)}`,
          "error"
        );
      }
    },
  };
}
