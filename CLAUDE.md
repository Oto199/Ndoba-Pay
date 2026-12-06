# CLAUDE.md — working on Ndoba Pay

Guide for contributors and AI coding assistants. Read `README.md` first: it covers the architecture, the purchase protocol, the security model and what is real vs mock. `docs/build-log/` holds the original plan and the build log.

## What it is
An agentic payments platform for the Georgian market. A shopping agent that speaks Georgian buys from MCP merchant shops on the user's behalf. Every payment passes an **independent Agent Firewall**, which checks a **signed mandate**, runs policy checks, scans for prompt injection, asks for human approval above a limit, and writes a hash-chained audit log. Payments go over **TBC (GEL, mock rail with the real interface)** or **Solana devnet (our own SPL test token "nUSD")**. A post-purchase service checks delivery photos and either refunds automatically or opens a dispute for a person to review.

## Run it
```bash
npm install
cp .env.example .env          # optional; everything works with it empty
npm run dev                   # 5 services + web UI → http://localhost:5173
npm run scenarios             # E2E check of every demo scenario (needs services running)
npm run reset                 # wipe runtime data (keeps keys); stop services first
npm run typecheck
```
Demo in the UI:
1. On **მანდატები**, sign a mandate (this happens in the browser with a device key).
2. On **აგენტი**, click a scenario card.

URLs use `#page` hashes (`#agent`, `#mandates`, `#approvals`, `#firewall`, `#orders`, `#cases`, `#shops`).

## Layout
| Path | Port | What |
|---|---|---|
| `services/agent` | 4000 | Shopping agent: tool loop, MCP clients, SSE trace. Brains: `brain-deepseek.ts` (default LLM), `brain-claude.ts` (secondary), `brain-dev.ts` (offline DEV MODE). Red-team simulation in `redteam.ts`. Tools are in `tools.ts`. |
| `services/firewall` | 4100 | Mandates, policy checks, injection scanner, approvals, audit chain (`auditlog.ts`). Independent of the agent. |
| `services/payments` | 4200 | Rails in `src/rails/`: TBC sandbox + mock, Solana devnet + simulated. Webhooks (HMAC, retries), refunds, single-use proofs. |
| `services/postpurchase` | 4300 | Delivery photo check, auto refund, dispute packets. |
| `services/merchants` | 4400 | 4 MCP shops: 3 Georgian in ₾, 1 foreign in nUSD. Catalog in `catalog.ts`; stock is in memory. |
| `apps/web` | 5173 | React 19 + Vite + Tailwind v4 + framer-motion. Vite proxies `/svc/*` to the services. |
| `packages/shared` | – | Config (`config.ts`), crypto, types, LLM clients (`llm.ts`). |
| `scripts/` | – | `scenarios.ts` (E2E), `reset.ts`, `setup-solana.ts`. |

Runtime state lives in `data/`, which is gitignored. Signing keys and Solana wallets are generated there on first run, so every clone gets its own.

## Rules
- **No real money, no production keys.** Sandbox, devnet and test values only.
- Keep the DEV MODE and mock paths working. They are the offline demo and the fallback when a key is missing. Mocks must keep the same interface as the real adapters.
- The firewall must never trust the agent: it re-reads prices and product text itself. Don't move a check into the agent.
- After a change, run `npm run scenarios` with the services up. All checks should stay green.
- UI text is Georgian (with English sublabels). The look is premium and Georgian-flavoured (wine, gold, vine, clay; borjgali motif). Animations use framer-motion.
- Never commit `.env` or `data/`.
