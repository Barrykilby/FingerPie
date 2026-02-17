/**
 * session_shutdown hook: compress observations into memory cards.
 *
 * On session end, fetches uncompressed observations for this session,
 * classifies and summarizes them into memory cards, and stores a
 * session summary.
 */

import type { SilverFingerClient } from "../client.js";
import { classifyObservation, summarizeObservations } from "../compression.js";

const COMPRESSION_THRESHOLD = 5;

export function createSessionEndHook(
  client: SilverFingerClient,
  sessionId: string,
  generateFn: (prompt: string) => Promise<string>
) {
  return async (_event: unknown, _ctx: unknown) => {
    try {
      // Fetch observations for this session
      const allObs = await client.listItems("observations", 100);
      const sessionObs = allObs.filter(
        (o) => (o.metadata as Record<string, unknown>).session_id === sessionId &&
          (o.metadata as Record<string, unknown>).compressed !== true
      );

      if (sessionObs.length >= COMPRESSION_THRESHOLD) {
        // Summarize observations into memory cards
        const memories = await summarizeObservations(sessionObs, generateFn);

        // Classify and store each memory card
        for (const mem of memories) {
          // Use DeBERTa classification if available, otherwise use the tag from summarization
          let tag = mem.tag;
          try {
            const classification = await classifyObservation(
              client,
              mem.content
            );
            if (classification.score > 0.6) {
              tag = classification.label;
            }
          } catch {
            // Use summarizer's tag
          }

          await client.insertWithDedup(mem.content, "memories", [tag], {
            session_id: sessionId,
            source: "compression",
            importance: mem.score,
          });
        }

        // Mark observations as compressed
        for (const obs of sessionObs) {
          try {
            // Delete compressed observations to avoid reprocessing
            await client.deleteItem(obs.id);
          } catch {
            // Non-critical
          }
        }
      }

      // Store session summary
      const sessionSummary = sessionObs.length > 0
        ? `Session with ${sessionObs.length} tool observations`
        : "Session with no tool observations";

      await client.insertItem(sessionSummary, "sessions", ["session"], {
        session_id: sessionId,
        start_time: sessionObs[0]?.created_at ?? new Date().toISOString(),
        end_time: new Date().toISOString(),
        observation_count: sessionObs.length,
      });
    } catch (err) {
      console.error("[fingerpie] session-end hook failed:", err);
    }
  };
}
