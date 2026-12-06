import Anthropic from "@anthropic-ai/sdk";
import { env, llmProvider } from "./config.ts";

let client: Anthropic | null = null;
/** Shared Claude client; null unless Anthropic is the active provider (callers fall back to deterministic/mock paths). */
export function claude(): Anthropic | null {
  if (llmProvider() !== "claude") return null;
  return (client ??= new Anthropic({ apiKey: env.anthropicKey }));
}

// ---------- DeepSeek (OpenAI-compatible chat completions) ----------

export interface DSToolCall { id: string; type: "function"; function: { name: string; arguments: string } }
export type DSContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "original" | "auto" } };
export type DSMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string | DSContentPart[] }
  /** reasoning_content must be sent back unchanged in every later request of a tool loop, or the API returns 400. */
  | { role: "assistant"; content: string | null; reasoning_content?: string | null; tool_calls?: DSToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export interface DSTool { type: "function"; function: { name: string; description?: string; parameters: unknown } }

export interface DSRequest {
  model: string;
  messages: DSMessage[];
  tools?: DSTool[];
  max_tokens?: number;
  /** "none" turns thinking off. */
  reasoning_effort?: "none" | "low" | "high" | "max";
  thinking?: { type: "enabled" | "disabled" };
  response_format?: { type: "text" | "json_object" };
  temperature?: number;
}
export interface DSResponse {
  id: string;
  model: string;
  choices: { index: number; finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "insufficient_system_resource" | string; message: { role: "assistant"; content: string | null; reasoning_content?: string | null; tool_calls?: DSToolCall[] } }[];
  usage?: { prompt_tokens: number; completion_tokens: number; prompt_cache_hit_tokens?: number };
}

/** true when DeepSeek is the active provider. */
export const hasDeepSeek = () => llmProvider() === "deepseek";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One chat completion. Retries rate limits / server errors with backoff; other errors throw with the API's message. */
export async function deepseekChat(body: DSRequest, { timeoutMs = 180_000, retries = 2 } = {}): Promise<DSResponse> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${env.deepseek.base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${env.deepseek.key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e: any) {
      if (attempt < retries) { await sleep(1000 * 2 ** attempt); continue; }
      throw new Error(`DeepSeek unreachable: ${e.message}`);
    }
    if (res.ok) return (await res.json()) as DSResponse;
    const text = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < retries) { await sleep(1500 * 2 ** attempt); continue; }
    let msg = text;
    try { msg = JSON.parse(text).error?.message ?? text; } catch { /* keep raw */ }
    throw new Error(`DeepSeek ${res.status}: ${msg.slice(0, 300)}`);
  }
}

/** Extracts the first JSON object from a model text reply. */
export function parseJsonReply<T>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}
