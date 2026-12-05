/** Wipes demo state (orders, payments, mandates, audit) but keeps service keys and Solana wallets. Stop services first. */
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@ndoba/shared";

const keep = new Set(["keys", "solana.json"]);
let removed = 0;
try {
  for (const f of readdirSync(DATA_DIR)) if (!keep.has(f)) { rmSync(join(DATA_DIR, f), { recursive: true, force: true }); removed++; }
} catch { /* no data dir yet */ }
console.log(`Reset: removed ${removed} data file(s) from ${DATA_DIR} (kept keys and solana.json).`);
