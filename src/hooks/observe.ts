/**
 * tool_result hook: capture tool executions as observations.
 *
 * After each tool execution, stores a summary of the tool call
 * as an observation in SilverFinger for later compression.
 */

import type { SilverFingerClient } from "../client.js";

interface ToolResultEvent {
  toolName?: string;
  content?: Array<{ type: string; text?: string }>;
  input?: unknown;
}

export function createObserveHook(
  client: SilverFingerClient,
  sessionId: string
) {
  return async (event: ToolResultEvent, _ctx: unknown) => {
    try {
      const toolName = event.toolName ?? "unknown";

      // Skip noisy tools that don't produce useful observations
      const skipTools = new Set([
        "memory_search",
        "memory_store",
        "Read",
        "Glob",
        "Grep",
      ]);
      if (skipTools.has(toolName)) return {};

      // Summarize the input
      const inputSummary = summarizeInput(event.input);

      // Summarize the result
      const resultSummary = summarizeResult(event.content);

      const content = `Tool: ${toolName}\nInput: ${inputSummary}\nResult: ${resultSummary}`;

      // Fire-and-forget — don't block the agent loop
      client
        .insertWithDedup(content, "observations", ["tool_use"], {
          tool_name: toolName,
          session_id: sessionId,
          timestamp: new Date().toISOString(),
          compressed: false,
        })
        .catch((err) => {
          console.error("[fingerpie] observe insert failed:", err);
        });

      return {};
    } catch (err) {
      console.error("[fingerpie] observe hook failed:", err);
      return {};
    }
  };
}

function summarizeInput(input: unknown): string {
  if (!input) return "(none)";
  const text =
    typeof input === "string" ? input : JSON.stringify(input);
  return text.length > 300 ? text.slice(0, 297) + "..." : text;
}

function summarizeResult(
  content?: Array<{ type: string; text?: string }>
): string {
  if (!content || content.length === 0) return "(no output)";
  const texts = content
    .filter((c) => c.type === "text" && c.text)
    .map((c) => c.text!)
    .join(" ");
  return texts.length > 300 ? texts.slice(0, 297) + "..." : texts;
}
