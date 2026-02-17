/**
 * /memory-stats command: display memory engine dashboard.
 */

import type { SilverFingerClient } from "../client.js";

export function createStatsCommand(client: SilverFingerClient) {
  return {
    description: "Show memory engine statistics",

    handler: async (_args: string, ctx: { ui: { notify: (msg: string, type?: string) => void } }) => {
      try {
        const [stats, clusters, entities] = await Promise.all([
          client.getStats(),
          client.listClusters(10),
          client.listEntities(10),
        ]);

        const lines = [
          "=== SilverFinger Memory Stats ===",
          "",
          `Total items: ${stats.total_items}`,
          `Collections: ${stats.total_collections}`,
          `Links: ${stats.total_links}`,
          `Clusters: ${stats.total_clusters}`,
          `Entities: ${stats.total_entities}`,
          "",
          "Items by collection:",
        ];

        for (const [name, count] of Object.entries(stats.items_by_collection)) {
          lines.push(`  ${name}: ${count}`);
        }

        if (clusters.length > 0) {
          lines.push("");
          lines.push("Top clusters:");
          for (const c of clusters) {
            lines.push(`  ${c.name} (${c.item_count} items)`);
          }
        }

        if (entities.length > 0) {
          lines.push("");
          lines.push("Top entities:");
          for (const e of entities) {
            lines.push(`  ${e.name} (${e.entity_type})`);
          }
        }

        ctx.ui.notify(lines.join("\n"), "info");
      } catch (err) {
        ctx.ui.notify(
          `Stats failed: ${err instanceof Error ? err.message : String(err)}`,
          "error"
        );
      }
    },
  };
}
