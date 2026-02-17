# FingerPie

Pi extension that integrates the [SilverFinger](https://github.com/Barrykilby/SilverFinger) memory engine into [Pi](https://github.com/badlogic/pi-mono) coding agent sessions.

SilverFinger provides DuckDB-backed hybrid retrieval (vector + keyword), cross-encoder reranking, zero-shot classification (DeBERTa), spreading activation, clustering, and entity extraction. FingerPie wires all of that into Pi's extension lifecycle so memories persist across sessions automatically.

## Architecture

```
Pi Agent
  └─ FingerPie Extension
       ├─ Hooks
       │    ├─ before_agent_start → inject session context into system prompt
       │    ├─ context            → retrieve relevant memories per turn
       │    ├─ tool_execution_end → observe tool executions
       │    └─ session_shutdown   → compress observations into memory cards
       ├─ Tools
       │    ├─ memory_search → agent-callable retrieval
       │    └─ memory_store  → agent-callable storage
       └─ Commands
            ├─ /memory       → search memories
            ├─ /remember     → store a memory
            └─ /memory-stats → stats dashboard
                    │
                    ▼
          SilverFinger Daemon (Unix socket, JSON-RPC 2.0)
```

## Setup

### Prerequisites

- [Pi coding agent](https://github.com/badlogic/pi-mono) (`npm install -g @mariozechner/pi-coding-agent`)
- [SilverFinger](https://github.com/Barrykilby/SilverFinger) daemon running
- [Ollama](https://ollama.ai) with Qwen 3 models for local LLM summarization

### Install

```bash
pi install /path/to/FingerPie
```

### Configure Ollama models

Create `~/.pi/agent/models.json`:

```json
{
  "providers": {
    "ollama": {
      "baseUrl": "http://localhost:11434/v1",
      "api": "openai-completions",
      "apiKey": "ollama",
      "models": [
        { "id": "qwen3:8b", "name": "Qwen 3 8B (Local)" },
        { "id": "qwen3:1.7b", "name": "Qwen 3 1.7B (Local)" }
      ]
    }
  }
}
```

### Run

```bash
# Start the SilverFinger daemon
silver-finger daemon &

# Launch Pi — FingerPie loads automatically
pi --model ollama/qwen3:8b
```

## Data Model

SilverFinger's generic `Item` model stores everything. FingerPie maps memory concepts to collections:

| Concept | Collection | Tags | Metadata |
|---------|------------|------|----------|
| Memory card | `memories` | `insight`, `decision`, `pattern`, `gotcha`, `context`, `preference` | `importance`, `session_id` |
| Observation | `observations` | `tool_use` | `tool_name`, `session_id`, `compressed` |
| Session summary | `sessions` | `session` | `session_id`, `start_time`, `end_time` |

## How It Works

1. **Session start** — Fetches stats and recent memories, injects into system prompt
2. **Each turn** — Retrieves relevant memories using dual-query search (current prompt for keyword precision, enriched context for vector recall)
3. **Tool use** — Captures tool executions as observations (fire-and-forget)
4. **Session end** — Compresses observations into memory cards using DeBERTa classification + Qwen 3 summarization via Ollama

## Project Structure

```
src/
├── index.ts              # Extension entry point
├── client.ts             # SilverFinger Unix socket JSON-RPC client
├── compression.ts        # DeBERTa classify + Ollama summarize
├── hooks/
│   ├── session-context.ts
│   ├── retrieve.ts
│   ├── observe.ts
│   └── session-end.ts
├── tools/
│   ├── search.ts
│   └── store.ts
└── commands/
    ├── memory.ts
    ├── remember.ts
    └── stats.ts
```

No build step required — Pi loads TypeScript directly via jiti.
