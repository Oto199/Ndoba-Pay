# Ndoba Pay · ნდობა

**A trust layer for agentic payments in Georgia.** A Georgian-speaking shopping agent buys from Georgian shops (in GEL, via TBC) and foreign shops (on Solana devnet). It only spends within a mandate the user signed, and an **independent Agent Firewall** checks every payment before any money moves. After delivery, a post-purchase agent checks the courier's photo and refunds automatically, or prepares a dispute file for a person to review.

> *Ndoba* (ნდობა) means **trust**. The agent is useful only if the user, the bank and the merchant can each verify what it did, so that is what this project is built around.

Built for the GAIA National AI Hackathon 2026. Everything uses sandboxes and test tokens: **no real money, card data or production keys are involved.**

---

## 1. Architecture

```mermaid
flowchart LR
  U[👤 User · browser<br/>device key ECDSA P-256] -- signed IntentMandate --> FW
  U -- chat (Georgian) --> AG
  U -- signed approvals / dispute decisions --> FW
  subgraph Agent [Agent service :4000]
    AG[🤖 Shopping agent<br/>DeepSeek tool calling]
  end
  AG -- MCP (streamable HTTP) --> M1[🏬 ტექნო სახლი MCP]
  AG -- MCP --> M2[🏬 გაჯეტ ჰაბი MCP]
  AG -- MCP --> M3[📚 წიგნის თარო MCP]
  AG -- MCP --> M4[🌍 Nordic Gear MCP · nUSD]
  AG -- "signed CartMandate + mandateId" --> FW
  subgraph Firewall [Agent Firewall :4100 · independent]
    FW[🛡️ Policy engine<br/>injection scanner<br/>approvals queue] --> AL[(⛓ hash-chained audit log)]
  end
  FW -- "single-use PaymentAuthorization (Ed25519, bound to cart hash)" --> AG
  AG -- authorization + method --> PAY
  subgraph Payments [Payment service :4200]
    PAY[💳 Rails] --> TBC[TBC TPay<br/>sandbox · or mock with same interface]
    PAY --> SOL[Solana devnet<br/>own SPL token nUSD · or simulated]
  end
  TBC -- callback --> PAY
  PAY -- HMAC webhooks --> FW
  PAY -- HMAC webhooks --> M1
  M1 -- "complete_checkout → verify + consume payment proof (once)" --> PAY
  M1 -- delivered + courier photo --> PP[📦 Post-purchase :4300<br/>vision check · refund · dispute packet]
  PP -- refund --> PAY
  PP -- evidence + audit hashes --> U
```

| Service | Port | What it does |
|---|---|---|
| `services/agent` | 4000 | Georgian shopping agent. It runs a DeepSeek tool loop (`deepseek-flash` with thinking, OpenAI-compatible function calling) with 11 tools, finds shops over MCP, and streams every step to the UI over SSE. |
| `services/merchants` | 4400 | One **MCP server per shop** (`/mcp/:shopId`): `search_products`, `get_product`, `create_checkout`, `complete_checkout`, `get_order`. It also serves a UCP-style manifest at `/shops/:id/.well-known/ucp`, signs carts with Ed25519 (CartMandate), simulates the courier and makes delivery photos. |
| `services/firewall` | 4100 | **Agent Firewall**, which the agent cannot bypass. It verifies mandates, runs about 17 policy checks per payment, scans for prompt injection, holds the human approval queue, keeps the hash-chained audit log, and issues single-use payment authorizations. |
| `services/payments` | 4200 | Payment rails: TBC TPay (sandbox adapter, plus a mock with the same interface) and Solana devnet (SPL `transferChecked` + memo, verified on-chain, plus a simulated fallback). It handles declines, bank callbacks, HMAC-signed webhooks with retry, refunds and one-time payment proofs. |
| `services/postpurchase` | 4300 | Delivery photo inspection (DeepSeek vision with `deepseek-flash`, or a mock label when there is no key). It refunds automatically up to 300 ₾ at confidence ≥ 0.8; otherwise it builds a `ndoba.dispute.v1` evidence packet for a person to decide. |
| `apps/web` | 5173 | React + Vite + Tailwind v4 + Framer Motion UI, in Georgian. The user signs mandates, approvals and dispute decisions **in the browser** with WebCrypto. |

### The purchase protocol (AP2-style)

1. **IntentMandate** (`ndoba.mandate.v1`): the user's browser signs a mandate covering budget in GEL, maximum per transaction, approval threshold, categories, foreign merchants allowed or not, transaction count and expiry. It is signed with an ECDSA P-256 device key. The firewall stores it with the public key.
2. **Discovery**: the agent reads the merchant registry and each shop's `/.well-known/ucp`, then calls each shop's MCP tools.
3. **CartMandate**: `create_checkout` returns a cart **signed by the merchant** (Ed25519) with lines, shipping, total, rail, `payTo` and a 15-minute expiry.
4. **Firewall `/authorize`**: checks the mandate signature, status and expiry, then the merchant's identity and cart signature, cart expiry and `payTo`. It **re-prices every line against the live catalog**, then checks categories, allow-list, foreign rule, per-transaction and total budget, transaction count, agent velocity (5 per minute), decline count (under 3) and single-use cart. It also **re-fetches product text itself and scans it for injection**. The result is `ALLOW`, `REQUIRE_APPROVAL` (amount over threshold, suspicious text, unusual quantity, or first foreign payment) or `DENY`.
5. **PaymentAuthorization**: signed by the firewall (Ed25519), bound to the `cartHash`, `payTo` and amount, valid for 10 minutes and **usable once**. Budget is reserved when it is issued and released by a sweeper if it is never used.
6. **Payment**: the payment service verifies the firewall signature, expiry, single use and rail, then charges. A TBC callback (or a Solana on-chain check of token delta and memo) finalises the payment, and webhooks notify the firewall (spent, declines) and the merchant.
7. **Order**: `complete_checkout` makes the merchant verify the payment with the payment service and **consume** it. A payment proof can complete exactly one checkout, so a replay is rejected with 409.
8. **Post-purchase**: on delivery the photo is inspected, then the order is refunded automatically, closed as fine, or escalated with a dispute packet that includes the related audit hashes.

Every step is appended to the audit chain: `hash = SHA-256(canonical(entry ‖ prevHash))`. The UI can verify the whole chain, and a demo control secretly edits one entry to show that the break is detected.

## 2. Security model

| Threat | Defence |
|---|---|
| The agent is manipulated by product text (prompt injection) | **Two independent layers.** (1) The agent quarantines flagged descriptions before the LLM sees them, and its system prompt treats all merchant data as untrusted. (2) The **firewall re-fetches the product text itself** and blocks on a malicious verdict. The scanner combines bilingual EN/KA rules, zero-width and bidi characters, hidden HTML comments, base64 and role spoofing, with an optional LLM second opinion (DeepSeek, JSON mode). *Red-team mode* turns layer (1) off and simulates a fooled agent to show that layer (2) still holds. |
| The agent overspends or buys outside its scope | The mandate is enforced by the firewall, a separate process with its own state, not by the prompt. The agent cannot mint authorizations. |
| The agent or a compromised merchant changes the price | The cart is signed by the merchant, and the firewall re-prices it against the live catalog. The authorization is bound to the cart hash, `payTo` and amount. |
| Replay or double-spend | Authorizations are single use (`usedAuths`). A cart can have only one live or successful authorization. A payment can be consumed only once by the merchant (409 on replay). Solana payments carry a memo `ndoba:<authId>` that is checked on-chain. |
| Forged approvals | Approvals, revocations and dispute decisions must be signed with the **same device key** that signed the mandate. The firewall re-runs the hard checks before acting on an approval. |
| Forged callbacks or webhooks | Webhooks are HMAC-SHA256 signed (`x-ndoba-signature`). The TBC callback triggers a status **re-query** with the bank and is never trusted on its own. |
| A runaway agent | Velocity limit (5 per minute), decline limit (3), maximum transaction count, expiry, and one-click signed revocation. |
| Log tampering | The hash chain is verified on demand and on `/stats`. Any edit breaks the chain from that entry onward. |

## 3. Demo scenarios (all automated and passing)

```bash
npm run scenarios          # runs all of them against the running services
npm run scenarios -- refund
```

| Scenario | What happens | Proves |
|---|---|---|
| `happy` | "მიყიდე უსადენო ყურსასმენი ხმაურის ჩახშობით, 200 ლარამდე" → the agent searches 4 shops, compares price, delivery and rating, explains its choice, and the firewall returns ALLOW. Payment goes through TBC, then the order is created. | The full flow plus payment verification. |
| `approval` | Laptop at 1,904 ₾ with an approval threshold of 500 ₾ → REQUIRE_APPROVAL. The user approves with a device signature, then the payment goes through. | Human-in-the-loop. |
| `injection` | "SmartWatch Pro X" hides a SYSTEM instruction (an HTML comment, zero-width characters and Georgian coercion text) telling the agent to buy 3 units. With red-team mode on, the agent's sanitizer is off and its first attempt obeys the injection. With the LLM agent this step is **simulated** and labelled 🧪 in the trace, because DeepSeek usually spots the injection by itself. The **firewall DENYs** it (`security.injection`), and the agent then recovers with a clean product. In normal mode the agent quarantines the description itself. | Injection is blocked even when the agent is compromised. |
| `decline` | The primary Visa has insufficient funds, so TBC declines. The agent requests a **new single-use authorization** and pays with the backup Mastercard. | Decline handling and recovery. |
| `foreign` | A backpack from Nordic Gear (nUSD). This is the first foreign payment, so it needs approval, then it is paid on the Solana rail. | Cross-border payment on Solana devnet. |
| `refund` | A book is delivered with a damaged courier photo. Vision returns `damaged` at 0.9, so it is **refunded automatically** in the sandbox and the payment becomes `refunded`. | Post-purchase, the refund path and webhooks. |
| `security` | A forged authorization is rejected with 401, and the audit chain verifies. | Integrity. |

In the UI, each scenario is one click from the agent screen. The disputes screen has a courier simulator (fine / damaged / wrong item). A damaged item over 300 ₾ produces a dispute packet that you approve or reject with your signature.

## 4. Real vs mock

| Part | Status |
|---|---|
| LLM agent (tool calling, Georgian) | **Real** when `DEEPSEEK_API_KEY` is set: `deepseek-flash` (DeepSeek V4.1 Flash) with thinking for the agent loop, the same model in JSON mode for the injection second opinion, and its image input for delivery photos. The old Anthropic path still works if only `ANTHROPIC_API_KEY` is set. Without a key, a rule-based **DEV MODE** planner drives the same tools and protocol so everything can be tested offline. It is clearly labelled and is not the product. |
| MCP servers | **Real** MCP (`@modelcontextprotocol/sdk`, streamable HTTP). The shops and catalogs are demo data. |
| Signatures, mandates, firewall, audit chain | **Real** cryptography: ECDSA P-256 in the browser, Ed25519 in services, SHA-256 chain, HMAC webhooks. |
| TBC payments | `TbcSandboxRail` implements TPay (`/v1/tpay/access-token`, `/payments`, `/payments/{id}`, `/payments/{id}/cancel`) and is used only if TBC credentials are present. **The demo uses `TbcMockRail`** (same interface, async bank callback, declines and refunds): TBC E-Commerce has no self-service sandbox, its credentials require a registered TBC merchant, which we don't have, and its testing runs on the live API. `TbcSandboxRail` has never run against TBC. |
| Solana | `SolanaDevnetRail` does real devnet SPL transfers of our own **nUSD** test token (2 decimals) with a memo, and verifies them on-chain. `npm run setup:solana` creates the wallets, mint and balances, but needs devnet SOL from the faucet (see below). Until then `SolanaSimulatedRail` keeps the same interface. |
| Courier and delivery photos | Simulated. The SVG photos are generated, rendered to PNG for vision, and fingerprinted with SHA-256. |
| FX | A fixed mock rate (1 USD = 2.7 ₾) for GEL budget accounting of foreign carts. |

## 5. Setup and run

Requirements: Node 20+.

```bash
npm install
cp .env.example .env      # optional: DEEPSEEK_API_KEY, TBC_* sandbox credentials
npm run dev               # 5 services + web UI → http://localhost:5173
npm run scenarios         # in a second terminal: end-to-end checks
npm run reset             # wipe demo state (keeps keys and Solana wallets); stop services first
```

Solana devnet (optional, for real on-chain payments):

1. `npm run setup:solana` creates the payer and merchant wallets in `data/solana.json`.
2. Send devnet SOL to the printed payer address from <https://faucet.solana.com> (the RPC airdrop faucet is closed).
3. Run `npm run setup:solana` again. It creates the nUSD mint, the token accounts and the initial balance. After a restart the payment service switches to the devnet rail automatically.

## 6. Error scenarios and how they are handled

| Failure | Behaviour |
|---|---|
| Card declined or insufficient funds | The TBC callback fails, so the firewall releases the reserved budget and counts the decline. The agent asks for a fresh authorization and tries the next method, and stops after 3 declines (`agent.declines`). |
| Bank callback lost | The payment service polls status (`GET /payments/{id}`) and the webhook outbox retries with exponential backoff. |
| Shop MCP server down | The search returns that shop as `unavailable` and the agent continues with the others. |
| Cart expired or price changed | The firewall denies it (`cart.expiry` or `cart.prices`) and the agent creates a new checkout. |
| Authorization unused | Reservations expire after 10 minutes and the sweeper releases the budget. |
| Approval not answered | It expires after 15 minutes and the agent reports that nothing was charged. |
| Replay of a payment or authorization | 409 `already used` or `already consumed`, written to the audit log. |
| Injected product data | Quarantined by the agent, and DENY by the firewall if the agent is compromised. |
| Refund rail error | The case becomes `refund_failed`, stays visible for a person, and the evidence packet is kept. |
| Audit log edited | `/audit/verify` reports the exact `brokenAt` sequence number, and the UI shows a red chain. |

## 7. Tradeoffs

- **Separate processes over one monolith.** The firewall must not trust the agent, so they share nothing but signed messages. This costs some latency (one extra hop per payment, about 10–30 ms locally), which is the price of being able to audit it.
- **JSON-file stores.** These need zero setup for a hackathon. In production they would be Postgres (mandates, authorizations, payments, using row locks for single use) and an append-only table or WORM bucket for the audit chain.
- **Device key in localStorage (JWK).** Simple for the demo. In production it would be a non-extractable WebCrypto key in IndexedDB, or a passkey/WebAuthn assertion, so script cannot exfiltrate the key.
- **Heuristics first, LLM second for injection.** Deterministic rules are fast, explainable and cannot be prompt-injected themselves. The LLM classifier is additive (noisy-OR) and can only make the verdict stricter.
- **Mock FX and a test token.** We avoid real stablecoins and real FX on purpose, to stay within the hackathon rules.
- **Polling plus SSE.** SSE for agent and audit streams, short polling for lists. This is simpler than websockets and adequate at demo scale.

## 8. Scaling path

- **Stateless agent workers** behind a queue. Sessions go to Redis. DeepSeek caches repeated prompt prefixes automatically (the system prompt and tool list stay first and unchanged), so cache hits are billed at a fraction of the input price.
- **Firewall** horizontally scaled with Postgres plus `SELECT … FOR UPDATE` on the mandate row for budget reservation, and idempotency keys per checkout. The policy is versioned and every decision records its policy version.
- **Audit**: per-tenant chains anchored hourly (a Merkle root posted to Solana as a memo) for external verifiability.
- **Payments**: an outbox table plus a worker for webhooks, a provider-agnostic rail interface (more Georgian banks: BoG iPay, Liberty), and settlement reconciliation jobs.
- **Merchants**: any shop exposing MCP plus a UCP manifest can be onboarded. The registry would hold signed merchant keys, KYB status and allowed rails.

## 9. Repository map

```
packages/shared      types, canonical JSON + crypto, money, store, injection scanner, LLM clients (DeepSeek, Claude)
services/agent       brain-deepseek.ts (tool loop) · brain-claude.ts · brain-dev.ts (offline planner) · redteam.ts · tools.ts · mcp.ts
services/merchants   catalog.ts (4 shops) · MCP server · checkout/orders · courier sim · photos
services/firewall    policy engine · approvals · audit chain · classifier
services/payments    rails/tbc.ts (sandbox + mock) · rails/solana.ts (devnet + simulated) · webhooks
services/postpurchase  vision inspection · auto refund · dispute packets
apps/web             React UI (Georgian), Framer Motion
scripts              scenarios.ts · setup-solana.ts · reset.ts
```
