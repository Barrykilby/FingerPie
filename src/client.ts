/**
 * SilverFinger Unix socket JSON-RPC 2.0 client.
 *
 * Connects to the SilverFinger daemon via Unix domain socket and sends
 * newline-delimited JSON-RPC requests.
 */

import { createConnection, Socket } from "net";
import { homedir } from "os";
import { join } from "path";

const SOCKET_PATH = join(
  homedir(),
  ".local",
  "share",
  "silver-finger",
  "silver-finger.sock"
);

// ==================== Types ====================

export interface Item {
  id: string;
  content: string;
  embedding?: number[] | null;
  collection: string;
  metadata: Record<string, unknown>;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface SearchResult {
  item: Item;
  score: number;
  vector_score?: number | null;
  keyword_score?: number | null;
}

export interface InsertResult {
  inserted: boolean;
  item_id?: string | null;
  duplicate_of?: string | null;
  links_created: number;
}

export interface Stats {
  total_items: number;
  items_by_collection: Record<string, number>;
  total_collections: number;
  total_links: number;
  total_clusters: number;
  total_entities: number;
}

export interface Cluster {
  id: string;
  name: string;
  collection?: string | null;
  centroid?: number[] | null;
  item_count: number;
}

export interface Entity {
  id: string;
  name: string;
  entity_type: string;
}

export interface Classification {
  label: string;
  score: number;
}

interface RpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params: unknown;
}

interface RpcResponse {
  jsonrpc: string;
  id?: number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

// ==================== Client ====================

export class SilverFingerClient {
  private socket: Socket | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  private buffer = "";
  private socketPath: string;

  constructor(socketPath?: string) {
    this.socketPath = socketPath ?? SOCKET_PATH;
  }

  async connect(): Promise<void> {
    if (this.socket && !this.socket.destroyed) return;

    return new Promise((resolve, reject) => {
      const sock = createConnection(this.socketPath);

      sock.on("connect", () => {
        this.socket = sock;
        resolve();
      });

      sock.on("error", (err) => {
        if (!this.socket) {
          reject(err);
        }
        // Reject all pending requests
        for (const [, pending] of this.pending) {
          pending.reject(err);
        }
        this.pending.clear();
      });

      sock.on("data", (data) => {
        this.buffer += data.toString();
        this.processBuffer();
      });

      sock.on("close", () => {
        this.socket = null;
        for (const [, pending] of this.pending) {
          pending.reject(new Error("Connection closed"));
        }
        this.pending.clear();
      });
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }

  private processBuffer(): void {
    let newlineIdx: number;
    while ((newlineIdx = this.buffer.indexOf("\n")) !== -1) {
      const line = this.buffer.slice(0, newlineIdx).trim();
      this.buffer = this.buffer.slice(newlineIdx + 1);

      if (!line) continue;

      try {
        const resp: RpcResponse = JSON.parse(line);
        if (resp.id != null) {
          const pending = this.pending.get(resp.id);
          if (pending) {
            this.pending.delete(resp.id);
            if (resp.error) {
              pending.reject(
                new Error(`RPC error ${resp.error.code}: ${resp.error.message}`)
              );
            } else {
              pending.resolve(resp.result);
            }
          }
        }
      } catch {
        // Ignore malformed lines
      }
    }
  }

  private async call(method: string, params: unknown = {}): Promise<unknown> {
    if (!this.socket || this.socket.destroyed) {
      await this.connect();
    }

    const id = this.nextId++;
    const request: RpcRequest = {
      jsonrpc: "2.0",
      id,
      method,
      params,
    };

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });

      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`RPC timeout: ${method}`));
      }, 30_000);

      // Clear timeout on resolve/reject
      const origResolve = resolve;
      const origReject = reject;
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timeout);
          origResolve(v);
        },
        reject: (e) => {
          clearTimeout(timeout);
          origReject(e);
        },
      });

      this.socket!.write(JSON.stringify(request) + "\n");
    });
  }

  // ==================== Health ====================

  async ping(): Promise<boolean> {
    try {
      const result = (await this.call("ping")) as { pong: boolean };
      return result?.pong === true;
    } catch {
      return false;
    }
  }

  // ==================== Search ====================

  async search(
    query: string,
    limit = 10,
    collection?: string
  ): Promise<SearchResult[]> {
    const result = (await this.call("search", {
      query,
      limit,
      collection,
    })) as { results: SearchResult[] };
    return result?.results ?? [];
  }

  async searchWithContext(
    currentQuery: string,
    enrichedQuery: string,
    limit = 10,
    collection?: string
  ): Promise<SearchResult[]> {
    const result = (await this.call("search_with_context", {
      current_query: currentQuery,
      enriched_query: enrichedQuery,
      limit,
      collection,
    })) as { results: SearchResult[] };
    return result?.results ?? [];
  }

  // ==================== Items ====================

  async insertWithDedup(
    content: string,
    collection: string,
    tags: string[] = [],
    metadata: Record<string, unknown> = {},
    dedupThreshold = 0.9,
    linkThreshold = 0.5
  ): Promise<InsertResult> {
    const now = new Date().toISOString();
    const item = {
      id: crypto.randomUUID(),
      content,
      collection,
      tags,
      metadata,
      created_at: now,
      updated_at: now,
    };
    return (await this.call("insert_item_with_dedup", {
      item,
      dedup_threshold: dedupThreshold,
      link_threshold: linkThreshold,
    })) as InsertResult;
  }

  async insertItem(
    content: string,
    collection: string,
    tags: string[] = [],
    metadata: Record<string, unknown> = {}
  ): Promise<void> {
    const now = new Date().toISOString();
    const item = {
      id: crypto.randomUUID(),
      content,
      collection,
      tags,
      metadata,
      created_at: now,
      updated_at: now,
    };
    await this.call("insert_item", { item });
  }

  async getItem(id: string): Promise<Item | null> {
    const result = (await this.call("get_item", { id })) as {
      item: Item | null;
    };
    return result?.item ?? null;
  }

  async listItems(collection?: string, limit = 10): Promise<Item[]> {
    const result = (await this.call("list_items", {
      collection,
      limit,
    })) as { items: Item[] };
    return result?.items ?? [];
  }

  async deleteItem(id: string): Promise<boolean> {
    const result = (await this.call("delete_item", { id })) as {
      deleted: boolean;
    };
    return result?.deleted ?? false;
  }

  // ==================== Stats & Clustering ====================

  async getStats(): Promise<Stats> {
    const result = (await this.call("get_stats")) as { stats: Stats };
    return (
      result?.stats ?? {
        total_items: 0,
        items_by_collection: {},
        total_collections: 0,
        total_links: 0,
        total_clusters: 0,
        total_entities: 0,
      }
    );
  }

  async listClusters(limit = 20): Promise<Cluster[]> {
    const result = (await this.call("list_clusters", { limit })) as {
      clusters: Cluster[];
    };
    return result?.clusters ?? [];
  }

  async listEntities(limit = 20): Promise<Entity[]> {
    const result = (await this.call("list_entities", { limit })) as {
      entities: Entity[];
    };
    return result?.entities ?? [];
  }

  // ==================== Classification ====================

  async classify(
    text: string,
    labels: string[]
  ): Promise<Classification[]> {
    const result = (await this.call("classify", { text, labels })) as {
      classifications: Classification[];
    };
    return result?.classifications ?? [];
  }

  // ==================== Embedding ====================

  async embedText(text: string): Promise<number[]> {
    const result = (await this.call("embed_text", { text })) as {
      embedding: number[];
    };
    return result?.embedding ?? [];
  }
}
