import Anthropic from "@anthropic-ai/sdk";
import { env, hasLLM } from "./config.ts";

let client: Anthropic | null = null;
/** Shared Claude client; null when no ANTHROPIC_API_KEY (callers fall back to deterministic/mock paths). */
export function claude(): Anthropic | null {
  if (!hasLLM()) return null;
  return (client ??= new Anthropic({ apiKey: env.anthropicKey }));
}

/** Extracts the first JSON object from a model text reply. */
export function parseJsonReply<T>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}
