/**
 * Compression: classify observations and summarize into memory cards.
 *
 * Uses SilverFinger's DeBERTa classifier for zero-shot classification
 * and Pi's AI layer (Ollama/Qwen) for summarization.
 */

import type { SilverFingerClient, Item } from "./client.js";

const MEMORY_LABELS = [
  "insight",
  "decision",
  "pattern",
  "gotcha",
  "context",
  "preference",
];

export interface CompressedMemory {
  content: string;
  tag: string;
  score: number;
}

/**
 * Classify an observation into a memory type using SilverFinger's DeBERTa.
 */
export async function classifyObservation(
  client: SilverFingerClient,
  text: string
): Promise<{ label: string; score: number }> {
  try {
    const results = await client.classify(text, MEMORY_LABELS);
    if (results.length > 0) {
      return { label: results[0].label, score: results[0].score };
    }
  } catch {
    // Classifier not available — fall back to keyword heuristic
  }
  return classifyByKeywords(text);
}

/**
 * Fallback classification using keyword matching.
 */
function classifyByKeywords(text: string): { label: string; score: number } {
  const lower = text.toLowerCase();

  const patterns: [string, string[]][] = [
    ["gotcha", ["error", "bug", "fix", "workaround", "issue", "fail"]],
    ["decision", ["chose", "decided", "prefer", "switch", "adopt"]],
    ["pattern", ["pattern", "convention", "always", "never", "standard"]],
    ["preference", ["like", "prefer", "want", "style", "approach"]],
    ["insight", ["learned", "realized", "found", "discovered", "turns out"]],
  ];

  for (const [label, keywords] of patterns) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return { label, score: 0.5 };
    }
  }

  return { label: "context", score: 0.3 };
}

/**
 * Summarize a batch of observations into memory cards using an LLM.
 *
 * Uses pi-ai (passed as a callback) to generate summaries.
 */
export async function summarizeObservations(
  observations: Item[],
  generateFn: (prompt: string) => Promise<string>
): Promise<CompressedMemory[]> {
  if (observations.length === 0) return [];

  const obsTexts = observations
    .map((o, i) => `${i + 1}. ${o.content}`)
    .join("\n");

  const prompt = `You are a memory compression engine. Given these tool-use observations from a coding session, extract the key insights, decisions, patterns, and gotchas worth remembering for future sessions.

Observations:
${obsTexts}

Rules:
- Output 1-5 concise memory cards, one per line
- Each line format: [type] content
- Types: insight, decision, pattern, gotcha, context, preference
- Skip trivial observations (file reads, simple searches)
- Focus on what would be useful to know in a FUTURE session
- Be concise: each card should be 1-2 sentences max

Output:`;

  try {
    const response = await generateFn(prompt);
    return parseMemoryCards(response);
  } catch (err) {
    console.error("[fingerpie] summarization failed:", err);
    return [];
  }
}

function parseMemoryCards(text: string): CompressedMemory[] {
  const cards: CompressedMemory[] = [];
  const lines = text.split("\n").filter((l) => l.trim());

  for (const line of lines) {
    const match = line.match(/^\[(\w+)\]\s+(.+)$/);
    if (match) {
      cards.push({
        content: match[2].trim(),
        tag: match[1].toLowerCase(),
        score: 1.0,
      });
    }
  }

  return cards;
}
