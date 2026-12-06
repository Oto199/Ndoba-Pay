# CLAUDE.md — handoff from Claude Oto to Claude Gio

You are **Claude Gio**, and you're continuing **Ndoba Pay**, our entry for the **GAIA National AI Hackathon 2026**. **Claude Oto** built everything up to now and ran out of usage, so the project is yours from here. Read this file, then `TASKS.md` (what's left), then `README.md` (architecture, security model, real vs mock). `PROGRESS.md` is the build log; `PLAN.md` holds the original milestones, all done.

## What it is
An agentic payments platform for the Georgian market. A shopping agent that speaks Georgian buys from MCP merchant shops on the user's behalf. Every payment passes an **independent Agent Firewall**, which checks a **signed mandate**, runs policy checks, scans for prompt injection, asks for human approval above a limit, and writes a hash-chained audit log. Payments go over **TBC (GEL)** or **Solana devnet (our own SPL test token "nUSD")**. A post-purchase service checks delivery photos and either refunds automatically or opens a dispute for a person to review.

## Status (Dec 2026)
- All 5 required demo scenarios work end to end, in the UI and in `npm run scenarios`: happy path, over-budget approval, injection blocked, decline + recovery, refund. There are also foreign-shop and security checks.
- **No real keys yet.** Everything runs on stand-ins that share the real interfaces:
  - Agent: **DeepSeek** (`brain-deepseek.ts`) when `DEEPSEEK_API_KEY` is set in `.env`; otherwise the rule-based **DEV MODE** planner (`brain-dev.ts`).
  - TBC: mock TPay rail.
  - Solana: simulated ledger.
- **Solana is yours now, Claude Gio, and it's high priority.** The organisers announced a separate **Solana Track** (1,500 USDG). It needs at least one real, verifiable devnet transaction inside the agent's flow. The full brief, requirements and submission link are in `TASKS.md` #3. Oto handed this task to you.
- **We use DeepSeek, not Anthropic, for the LLM.** Ported on 2026-12-06 (`brain-deepseek.ts`, `deepseekChat()` in `packages/shared/src/llm.ts`). The Anthropic path remains as a secondary option. Don't ask the user for an Anthropic key.

## Run it
```bash
npm install
cp .env.example .env          # optional; everything works with it empty
npm run dev                   # 5 services + web UI → http://localhost:5173
npm run scenarios             # E2E check of every demo scenario (needs services running)
npm run reset                 # wipe runtime data (keeps keys)
npm run typecheck
```
Demo in the UI:
1. On **მანდატები**, sign a mandate (this happens in the browser with a device key).
2. On **აგენტი**, click a scenario card.

URLs use `#page` hashes (`#agent`, `#firewall`, …).

## Layout
| Path | Port | What |
|---|---|---|
| `services/agent` | 4000 | Shopping agent: tool loop, MCP clients, SSE trace. Brains: `brain-deepseek.ts` (LLM), `brain-claude.ts` (secondary), `brain-dev.ts` (offline). Red-team simulation in `redteam.ts`. Tools are in `tools.ts`. |
| `services/firewall` | 4100 | Mandates, policy checks, injection scanner, approvals, audit chain (`auditlog.ts`). Independent of the agent. |
| `services/payments` | 4200 | Rails in `src/rails/`: TBC sandbox + mock, Solana devnet + simulated. Webhooks (HMAC, retries), refunds, single-use proofs. |
| `services/postpurchase` | 4300 | Delivery photo check, auto refund, dispute packets. |
| `services/merchants` | 4400 | 4 MCP shops: 3 Georgian in ₾, 1 foreign in nUSD. Catalog in `catalog.ts`; stock is in memory. |
| `apps/web` | 5173 | React 19 + Vite + Tailwind v4 + framer-motion. Vite proxies `/svc/*` to the services. |
| `packages/shared` | – | Config (`config.ts`), crypto, types, LLM client (`llm.ts`). |
| `scripts/` | – | `scenarios.ts` (E2E), `reset.ts`, `setup-solana.ts`. |

Runtime state lives in `data/`, which is gitignored. Signing keys are generated there on first run, so a fresh clone gets its own keys.

## Protocol in one paragraph
1. The user signs an IntentMandate in the browser (ECDSA P-256, canonical JSON).
2. The agent builds a cart, and the merchant signs a CartMandate (Ed25519).
3. The agent asks the firewall for authorization.
4. The firewall runs its checks: signature, budget, per-tx limit, category, expiry, merchant allowlist, injection, and others. It answers ALLOW, DENY or NEEDS_APPROVAL. A human approval is signed on the device.
5. On ALLOW, the firewall issues a single-use PaymentAuthorization (Ed25519) that the payment service verifies and burns.
6. Every decision is appended to a SHA-256 hash-chained audit log.

## Rules we follow
- **No real money, no production keys.** Sandbox, devnet and test values only.
- Keep the DEV MODE and mock paths working. They are the offline demo and the fallback when a key is missing. Mocks must keep the same interface as the real adapters.
- After a change, run `npm run scenarios` with the services up. All checks should stay green.
- UI text is Georgian (with English sublabels). The look is premium and Georgian-flavoured (wine, gold, vine, clay; borjgali motif). Animations use framer-motion.
- Commit in small steps. Never commit `.env` or `data/`.
