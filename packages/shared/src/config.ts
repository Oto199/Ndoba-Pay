import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "../../..");
export const DATA_DIR = path.join(ROOT, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
dotenv.config({ path: path.join(ROOT, ".env"), quiet: true } as any);

const url = (port: number) => `http://localhost:${port}`;
export const PORTS = { agent: 4000, firewall: 4100, payments: 4200, postpurchase: 4300, merchants: 4400, web: 5173 };
export const URLS = {
  agent: process.env.AGENT_URL || url(PORTS.agent),
  firewall: process.env.FIREWALL_URL || url(PORTS.firewall),
  payments: process.env.PAYMENTS_URL || url(PORTS.payments),
  postpurchase: process.env.POSTPURCHASE_URL || url(PORTS.postpurchase),
  merchants: process.env.MERCHANTS_URL || url(PORTS.merchants),
};

export const env = {
  /** DeepSeek (our LLM): OpenAI-compatible chat completions with tool calling. Takes priority over Anthropic. */
  deepseek: {
    key: process.env.DEEPSEEK_API_KEY || "",
    base: (process.env.DEEPSEEK_API_BASE || "https://api.deepseek.com").replace(/\/+$/, ""),
    agentModel: process.env.DEEPSEEK_AGENT_MODEL || "deepseek-flash",
    fastModel: process.env.DEEPSEEK_FAST_MODEL || "deepseek-flash",
    /** Must accept image input (deepseek-flash does; deepseek-v4-pro does not). */
    visionModel: process.env.DEEPSEEK_VISION_MODEL || "deepseek-flash",
    /** reasoning_effort for the agent loop: none | low | high | max */
    agentEffort: process.env.DEEPSEEK_AGENT_EFFORT || "high",
  },
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  agentModel: process.env.NDOBA_AGENT_MODEL || "claude-opus-5-5",
  fastModel: process.env.NDOBA_FAST_MODEL || "claude-haiku-5-5",
  tbc: {
    base: process.env.TBC_API_BASE || "https://api.tbcbank.ge",
    apiKey: process.env.TBC_API_KEY || "",
    clientId: process.env.TBC_CLIENT_ID || "",
    clientSecret: process.env.TBC_CLIENT_SECRET || "",
  },
  solanaRpc: process.env.SOLANA_RPC || "https://api.devnet.solana.com",
  /** Mock FX used for mandate budget accounting of foreign (USD-priced) purchases. */
  usdToGel: Number(process.env.NDOBA_USD_GEL || 2.7),
};
export type LLMProvider = "deepseek" | "claude";
/** Which LLM is configured: DeepSeek first, then Anthropic; null means DEV MODE / mock fallbacks. */
export const llmProvider = (): LLMProvider | null => (env.deepseek.key ? "deepseek" : env.anthropicKey ? "claude" : null);
export const hasLLM = () => llmProvider() !== null;
/** Model name the agent loop runs on, for display. */
export const agentModelName = () => (llmProvider() === "deepseek" ? env.deepseek.agentModel : llmProvider() === "claude" ? env.agentModel : null);
