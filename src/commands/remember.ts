/**
 * /remember command: store a memory card with classification.
 */

import type { SilverFingerClient } from "../client.js";
import { classifyObservation } from "../compression.js";

export function createRememberCommand(
  client: SilverFingerClient,
  sessionId: string
) {
  return {
    description: "Store a memory — usage: /remember <text>",

    handler: async (args: string, ctx: { ui: { notify: (msg: string, type?: string) => void } }) => {
      const text = args.trim();
      if (!text) {
        ctx.ui.notify("Usage: /remember <memory text>", "warning");
        return;
      }

      try {
        // Classify the memory
        const classification = await classifyObservation(client, text);
        const tag = classification.label;

        const result = await client.insertWithDedup(
          text,
          "memories",
          [tag],
          {
            session_id: sessionId,
            source: "user",
            importance: classification.score,
          }
        );

        if (result.duplicate_of) {
          ctx.ui.notify(
            `Already exists (duplicate of ${result.duplicate_of?.slice(0, 8)}).`,
            "info"
          );
        } else {
          ctx.ui.notify(
            `Stored as [${tag}] (id: ${result.item_id?.slice(0, 8)}, links: ${result.links_created}).`,
            "info"
          );
        }
      } catch (err) {
        ctx.ui.notify(
          `Store failed: ${err instanceof Error ? err.message : String(err)}`,
          "error"
        );
      }
    },
  };
}
