/**
 * FingerPie — Pi extension for SilverFinger memory engine.
 *
 * Replaces the Johnny/Claude Code integration with a Pi-native path.
 * SilverFinger daemon provides the backend via Unix socket JSON-RPC.
 */

import { randomUUID } from "crypto";
import { complete, getModel } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { SilverFingerClient } from "./client.js";
import { createSessionContextHook } from "./hooks/session-context.js";
import { createRetrieveHook } from "./hooks/retrieve.js";
import { createObserveHook } from "./hooks/observe.js";
import { createSessionEndHook } from "./hooks/session-end.js";
import { createSearchTool } from "./tools/search.js";
import { createStoreTool } from "./tools/store.js";
import { createMemoryCommand } from "./commands/memory.js";
import { createRememberCommand } from "./commands/remember.js";
import { createStatsCommand } from "./commands/stats.js";

export default async function fingerpie(pi: ExtensionAPI) {
  const sessionId = randomUUID().slice(0, 8);
  const client = new SilverFingerClient();

  // Try to connect; if daemon isn't running, log and continue
  try {
    await client.connect();
    const alive = await client.ping();
    if (!alive) {
      console.error("[fingerpie] SilverFinger daemon not responding");
      return;
    }
  } catch (err) {
    console.error("[fingerpie] Cannot connect to SilverFinger daemon:", err);
    return;
  }

  console.log(`[fingerpie] Connected to SilverFinger (session: ${sessionId})`);

  // Create a generate function using pi-ai's complete() with local Ollama
  const generateFn = async (prompt: string): Promise<string> => {
    try {
      const model = getModel("ollama", "qwen3:1.7b");
      if (!model) return "";

      const response = await complete(
        model,
        {
          messages: [
            {
              role: "user" as const,
              content: [{ type: "text" as const, text: prompt }],
              timestamp: Date.now(),
            },
          ],
        },
        { apiKey: "ollama" }
      );

      return response.content
        .filter((c): c is { type: "text"; text: string } => c.type === "text")
        .map((c) => c.text)
        .join("\n");
    } catch {
      return "";
    }
  };

  // Register hooks
  pi.on("before_agent_start", createSessionContextHook(client, sessionId));
  pi.on("context", createRetrieveHook(client));
  pi.on("tool_execution_end", createObserveHook(client, sessionId));
  pi.on("session_shutdown", createSessionEndHook(client, sessionId, generateFn));

  // Register tools
  pi.registerTool(createSearchTool(client));
  pi.registerTool(createStoreTool(client, sessionId));

  // Register commands
  pi.registerCommand("memory", createMemoryCommand(client));
  pi.registerCommand("remember", createRememberCommand(client, sessionId));
  pi.registerCommand("memory-stats", createStatsCommand(client));
}
