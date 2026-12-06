# Ndoba Pay — build plan (overnight sprint)

> The original milestone plan, written at the start of the build. All milestones were completed; the LLM later moved from Claude to DeepSeek.

**Start:** 2026-12-06 03:24 GST · **Hard stop:** 2026-12-06 08:24 GST (5h)

Ndoba (ნდობა) = trust. A trust layer for agentic payments in Georgia:
a Georgian-speaking shopping agent that buys from Georgian shops within a
user-signed mandate, with an independent firewall in front of every payment,
GEL payments via TBC (sandbox / mock), foreign merchants via Solana devnet,
and post-purchase refunds/disputes.

## Architecture (separate processes)

| Service | Port | Role |
|---|---|---|
| `services/merchants` | 4400 | MCP servers per shop (`/mcp/:shopId`), UCP-style checkout sessions. 3 Georgian shops (GEL) + 1 foreign shop (nUSD on Solana devnet). One product carries a hidden prompt injection. |
| `services/firewall` | 4100 | Independent control plane: mandate verification (AP2-style, ECDSA P-256 signed by the user in the browser), policy engine, prompt-injection scanner, human approvals queue, hash-chained audit log, issues one-time signed payment authorizations bound to the cart hash. |
| `services/payments` | 4200 | Rails: TBC TPay adapter (sandbox, or mock with the same interface) for GEL; Solana devnet SPL token for foreign. Verifies firewall authorization, single-use payment proofs, webhooks/callbacks, declines, refunds. |
| `services/postpurchase` | 4300 | Delivery tracking sim, photo inspection (Claude vision, mock fallback), auto-refund under threshold, dispute packet with evidence for human review. |
| `services/agent` | 4000 | Georgian shopping agent: Claude tool calling + MCP clients to every shop; plans, compares, justifies, pays via firewall → payments; streams steps over SSE. Dev planner fallback when no API key (clearly labelled, not for demo). |
| `apps/web` | 5173 | React + Vite + Tailwind + Framer Motion: mandate builder (signs in browser), agent chat & live timeline, approvals inbox, audit log viewer (chain verification), orders/payments, refunds/disputes, scenario launcher. |

## Milestones
- [x] M0 Scaffold monorepo, shared package (types, crypto, money, store, audit chain)
- [x] M1 Merchants MCP (catalogs, search, checkout session, complete, order, refund request)
- [x] M2 Firewall (mandates, policy, injection scan, approvals, audit, authorizations)
- [x] M3 Payments (TBC mock+sandbox adapter, Solana devnet + fallback, webhooks, refunds, replay protection)
- [x] M4 Agent (Claude tool loop, MCP clients, SSE events, dev planner)
- [x] M5 Post-purchase (photo check, auto refund, dispute packet)
- [x] M6 Scenario test script: happy path, over-budget approval, injection blocked, decline+recovery, refund
- [x] M7 Web UI functional (all screens wired)
- [x] M8 Design polish: Framer Motion animations, Georgian-flavoured premium look
- [x] M9 README (architecture diagram, tradeoffs, errors, scaling, setup, real vs mock), final summary
