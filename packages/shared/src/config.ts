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
export const hasLLM = () => Boolean(env.anthropicKey);
