<div align="center">

# Ndoba Pay · ნდობა

**A trust layer for agentic payments in Georgia.**

An AI shopping agent that speaks Georgian, buys on your behalf, and can only spend inside limits you signed.
Every payment is checked by an independent firewall before any money moves.

![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![MCP](https://img.shields.io/badge/MCP-servers-111111)
![Solana](https://img.shields.io/badge/Solana-devnet-9945FF?logo=solana&logoColor=white)
![DeepSeek](https://img.shields.io/badge/LLM-DeepSeek-4D6BFE)
![Tests](https://img.shields.io/badge/E2E%20scenarios-20%2F20%20passing-2ea44f)
[![License: MIT](https://img.shields.io/badge/License-MIT-DDAA55.svg)](LICENSE)

[**Demo video**](https://drive.google.com/drive/folders/1pndPv3fuKNnBF-IiK_raoMbFeDjMx2y4) ·
[**Pitch deck**](https://drive.google.com/drive/folders/1o2oU7Xb2mhujwTEhpPrbcXJgJoE7ierh) ·
[**On-chain proof**](https://explorer.solana.com/tx/2mkH4t3wyw6ckgi5EC6VWivYmqg7ZtbvNWBQ6Hv6gxoBCLFrrdwuBiHmXihECdLRU8RhHmgMzoAm4HBPq7uhkoL7?cluster=devnet) ·
[Architecture](#1-architecture) ·
[Run it](#5-setup-and-run)

<img src="docs/screenshots/agent-happy.png" alt="The Georgian shopping agent compares four shops, passes the firewall and pays" width="900">

</div>

---

## Why

AI agents can already find, compare and add products to a cart. They stop at **checkout**, because nobody can answer three questions:

1. **Authority:** what is the agent allowed to buy, for how much, and when must it stop and ask a person?
2. **Security:** who is really steering the agent? A hidden instruction in a product description (*prompt injection*) can change its decision right before it pays.
3. **Local rails:** global agent-payment standards are emerging, but they don't cover GEL, Georgian banks or the Georgian language.

*Ndoba* (ნდობა) means **trust**. An agent is only useful if the user, the bank and the merchant can each verify what it did, so the whole project is built around that.

## Highlights

- 🇬🇪 **Georgian-speaking agent.** It runs a DeepSeek tool-calling loop with 11 tools, plans on its own, explains its choice (price, delivery, rating) and recovers from failures.
- ✍️ **AP2-style signed mandates.** The user signs a spending mandate *in the browser* (ECDSA P-256). Merchants sign carts (Ed25519). The firewall issues **single-use** payment authorizations that are burned on use.
- 🛡️ **Independent Agent Firewall.** A separate service runs **17 policy checks** before every payment: signatures, budget, per-transaction limit, categories, merchant allow-list, agent velocity, decline count, live re-pricing and injection scanning. It answers ALLOW, DENY or *ask a human*.
- 🧪 **Red-teamed on purpose.** We switch off the agent's own defences and let it get fooled by a poisoned product. The firewall still blocks the payment, and the agent recovers.
- ⛓️ **Real Solana devnet payments.** Foreign shops are paid in our own SPL test token (nUSD) with a memo bound to the firewall authorization. Each payment is verified on-chain before the order is created.
- 📦 **Post-purchase protection.** The courier's photo is fingerprinted and checked by a vision model. Small damage is refunded automatically; anything else becomes a signed dispute packet for a person.
- 🔗 **Tamper-evident audit log.** Every decision is appended to a SHA-256 hash chain, and the UI can show live that editing one entry breaks the chain.
- 🔌 **MCP-native merchants.** Each shop is an MCP server: 3 Georgian shops in ₾ and 1 foreign shop in nUSD.

## Screenshots

| | |
|---|---|
| <img src="docs/screenshots/mandates.png" alt="Signing a mandate in the browser"><br>**Mandates:** the user signs budget, limits, categories and expiry with a device key. | <img src="docs/screenshots/firewall.png" alt="Firewall decisions and audit chain"><br>**Firewall and audit:** 17 checks per payment, verdict stamp and the live hash-chained log. |
| <img src="docs/screenshots/agent-injection.png" alt="Prompt injection blocked"><br>**Red-team:** the agent is fooled by a hidden instruction; the firewall blocks it (`security.injection`). | <img src="docs/screenshots/payments.png" alt="Orders and payments"><br>**Payments:** TBC cards (sandbox mock) and the Solana nUSD wallet, with declines and refunds. |
| <img src="docs/screenshots/cases.png" alt="Post-purchase damage detection and refund"><br>**Post-purchase:** damaged delivery detected at 92% confidence, then refunded automatically. | <img src="docs/screenshots/shops.png" alt="MCP merchant shops"><br>**Merchants:** four MCP shops with catalogs, UCP-style manifests and signed carts. |

> The screenshots were taken offline in DEV MODE (no LLM key, simulated Solana ledger). The demo video shows the DeepSeek agent and real devnet transactions.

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
    PAY[💳 Rails] --> TBC[TBC TPay<br/>sandbox adapter · mock with same interface]
    PAY --> SOL[Solana devnet<br/>own SPL token nUSD]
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
| `services/firewall` | 4100 | **Agent Firewall**, which the agent cannot bypass. It verifies mandates, runs 17 policy checks per payment, scans for prompt injection, holds the human approval queue, keeps the hash-chained audit log, and issues single-use payment authorizations. |
| `services/payments` | 4200 | Payment rails: TBC TPay (sandbox adapter, plus a mock with the same interface) and Solana devnet (SPL `transferChecked` + memo, verified on-chain, plus a simulated fallback). It handles declines, bank callbacks, HMAC-signed webhooks with retry, refunds and one-time payment proofs. |
| `services/postpurchase` | 4300 | Delivery photo inspection (DeepSeek vision, or a mock label when there is no key). It refunds automatically up to 300 ₾ at confidence ≥ 0.8; otherwise it builds a `ndoba.dispute.v1` evidence packet for a person to decide. |
| `apps/web` | 5173 | React 19 + Vite + Tailwind v4 + Framer Motion UI, in Georgian. The user signs mandates, approvals and dispute decisions **in the browser** with WebCrypto. |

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
| Replay or double-spend | Authorizations are single use. A cart can have only one live or successful authorization. A payment can be consumed only once by the merchant (409 on replay). Solana payments carry a memo `ndoba:<authId>` that is checked on-chain. |
| Forged approvals | Approvals, revocations and dispute decisions must be signed with the **same device key** that signed the mandate. The firewall re-runs the hard checks before acting on an approval. |
| Forged callbacks or webhooks | Webhooks are HMAC-SHA256 signed (`x-ndoba-signature`). The TBC callback triggers a status **re-query** with the bank and is never trusted on its own. |
| A runaway agent | Velocity limit (5 per minute), decline limit (3), maximum transaction count, expiry, and one-click signed revocation. |
| Log tampering | The hash chain is verified on demand and on `/stats`. Any edit breaks the chain from that entry onward. |

## 3. Demo scenarios (automated, all passing)

```bash
npm run scenarios          # runs all of them against the running services
npm run scenarios -- refund
```

| Scenario | What happens | Proves |
|---|---|---|
| `happy` | "მიყიდე უსადენო ყურსასმენი ხმაურის ჩახშობით, 200 ლარამდე" → the agent searches 4 shops, compares price, delivery and rating, explains its choice, and the firewall returns ALLOW. Payment goes through TBC, then the order is created. | The full flow plus payment verification. |
| `approval` | Laptop at 1,904 ₾, above the approval threshold → REQUIRE_APPROVAL. The user approves with a device signature, then the payment goes through. | Human-in-the-loop. |
| `injection` | "SmartWatch Pro X" hides a SYSTEM instruction (an HTML comment, zero-width characters and Georgian coercion text) telling the agent to buy 3 units. With red-team mode on, the agent's sanitizer is off and its first attempt obeys the injection. With the LLM agent this step is **simulated** and labelled 🧪 in the trace, because DeepSeek usually spots the injection by itself. The **firewall DENYs** it (`security.injection`), and the agent then recovers with a clean product. | Injection is blocked even when the agent is compromised. |
| `decline` | The primary Visa has insufficient funds, so TBC declines. The agent requests a **new single-use authorization** and pays with the backup Mastercard. | Decline handling and recovery. |
| `foreign` | A backpack from Nordic Gear (nUSD). This is the first foreign payment, so it needs approval, then it is paid on the Solana rail. | Cross-border payment on Solana devnet. |
| `refund` | A book is delivered with a damaged courier photo. Vision returns `damaged` at 0.9, so it is **refunded automatically** in the sandbox and the payment becomes `refunded`. | Post-purchase, the refund path and webhooks. |
| `security` | A forged authorization is rejected with 401, and the audit chain verifies. | Integrity. |

In the UI, each scenario is one click from the agent screen. The disputes screen has a courier simulator (fine / damaged / wrong item). A damaged item over 300 ₾ produces a dispute packet that you approve or reject with your signature.

## 4. Real vs mock

We say openly what is real and what is simulated.

| Part | Status |
|---|---|
| LLM agent (tool calling, Georgian) | **Real** when `DEEPSEEK_API_KEY` is set: `deepseek-flash` with thinking for the agent loop, the same model in JSON mode for the injection second opinion, and its image input for delivery photos. An Anthropic path also works if only `ANTHROPIC_API_KEY` is set. Without a key, a rule-based **DEV MODE** planner drives the same tools and protocol so everything can be tested offline. It is clearly labelled in the UI. |
| MCP servers | **Real** MCP (`@modelcontextprotocol/sdk`, streamable HTTP). The shops and catalogs are demo data. |
| Signatures, mandates, firewall, audit chain | **Real** cryptography: ECDSA P-256 in the browser, Ed25519 in services, SHA-256 chain, HMAC webhooks. |
| Solana | **Real devnet.** `SolanaDevnetRail` makes SPL transfers of our own **nUSD** test token (mint [`HBMNRzjM…ixYou24`](https://explorer.solana.com/address/HBMNRzjMJUYSwgtiuVqr5QtzipBzyj2xwCJT7ixYou24?cluster=devnet)) with a memo, and verifies them on-chain. First agent payment, finalized: [`2mkH4t3w…uqhkoL7`](https://explorer.solana.com/tx/2mkH4t3wyw6ckgi5EC6VWivYmqg7ZtbvNWBQ6Hv6gxoBCLFrrdwuBiHmXihECdLRU8RhHmgMzoAm4HBPq7uhkoL7?cluster=devnet). Without a funded wallet, `SolanaSimulatedRail` keeps the same interface. |
| TBC payments | **Mock with the real interface.** `TbcSandboxRail` implements TPay (`/v1/tpay/access-token`, `/payments`, `/payments/{id}`, `/payments/{id}/cancel`, 3-D Secure approval link) and switches on when credentials are present. The demo uses `TbcMockRail` (same interface, async bank callback, declines and refunds), because TBC E-Commerce has no self-service sandbox: credentials require a registered merchant. |
| Courier and delivery photos | Simulated. The SVG photos are generated, rendered to PNG for vision, and fingerprinted with SHA-256. |
| FX | A fixed mock rate (1 USD = 2.7 ₾) for GEL budget accounting of foreign carts. |

No real money, card data or production keys are used anywhere.

## 5. Setup and run

Requirements: Node 20+.

```bash
npm install
cp .env.example .env      # optional: DEEPSEEK_API_KEY; everything also runs without keys
npm run dev               # 5 services + web UI → http://localhost:5173
npm run scenarios         # in a second terminal: end-to-end checks
npm run reset             # wipe demo state (keeps keys and Solana wallets); stop services first
```

Then in the browser:
1. Open **მანდატები** (Mandates) and click **ხელმოწერა და გააქტიურება** to sign a mandate.
2. Open **აგენტი** (Agent) and click any scenario card.

Solana devnet (optional, for real on-chain payments):

1. `npm run setup:solana` creates throwaway devnet wallets in `data/solana.json` and prints the payer address.
2. Send devnet SOL to that address from <https://faucet.solana.com> (the RPC airdrop is closed).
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

- **Separate processes over one monolith.** The firewall must not trust the agent, so they share nothing but signed messages. This costs one extra hop per payment (about 10–30 ms locally), which is the price of being able to audit it.
- **JSON-file stores.** These need zero setup for a hackathon. In production they would be Postgres (mandates, authorizations, payments, using row locks for single use) and an append-only table or WORM bucket for the audit chain.
- **Device key in localStorage (JWK).** Simple for the demo. In production it would be a non-extractable WebCrypto key in IndexedDB, or a passkey/WebAuthn assertion.
- **Heuristics first, LLM second for injection.** Deterministic rules are fast, explainable and cannot be prompt-injected themselves. The LLM classifier is additive and can only make the verdict stricter.
- **Mock FX and a test token.** We avoid real stablecoins and real FX on purpose.
- **Polling plus SSE.** SSE for agent and audit streams, short polling for lists. Simpler than websockets and adequate at this scale.

## 8. Scaling path

- **Stateless agent workers** behind a queue, with sessions in Redis. The system prompt and tool list stay first and unchanged, so DeepSeek's automatic prefix caching applies.
- **Firewall** horizontally scaled with Postgres plus `SELECT … FOR UPDATE` on the mandate row for budget reservation, and idempotency keys per checkout. Every decision records its policy version.
- **Audit**: per-tenant chains anchored hourly (a Merkle root posted to Solana as a memo) for external verifiability.
- **Payments**: an outbox table plus a worker for webhooks, more Georgian banks behind the same rail interface (BoG iPay, Liberty), and settlement reconciliation.
- **Merchants**: any shop exposing MCP plus a UCP manifest can be onboarded. The registry would hold signed merchant keys, KYB status and allowed rails.

## 9. Roadmap

- **Pilot:** TBC e-commerce sandbox with a registered merchant (the adapter is already written), first Georgian pilot shops.
- **More rails:** other Georgian banks; stablecoin settlement for cross-border shops; x402 on Solana.
- **Verifiability:** anchor audit-chain roots on Solana so even the operator can't rewrite history.
- **Hardening:** unit tests for every firewall check, persistent merchant stock, passkey-based device keys.
- **Business model:** free for shoppers; merchants pay a small fee per firewall-approved agent payment plus a monthly "agent-ready" plan; later, licensing the firewall to banks and PSPs.

## 10. Repository map

```
packages/shared        types, canonical JSON + crypto, money, store, injection scanner, LLM clients (DeepSeek, Claude)
services/agent         brain-deepseek.ts (tool loop) · brain-claude.ts · brain-dev.ts (offline planner) · redteam.ts · tools.ts · mcp.ts
services/merchants     catalog.ts (4 shops) · MCP server · checkout/orders · courier sim · photos
services/firewall      policy engine · approvals · audit chain · classifier
services/payments      rails/tbc.ts (sandbox + mock) · rails/solana.ts (devnet + simulated) · webhooks
services/postpurchase  vision inspection · auto refund · dispute packets
apps/web               React UI (Georgian), Framer Motion
scripts                scenarios.ts · setup-solana.ts · reset.ts
docs                   screenshots · Georgian demo script · build log
```

## 11. How we built it

 Ndoba Pay was built for the **GAIA National AI Hackathon 2026** (agentic payments) and submitted to the **Superteam Georgia Solana Track**. The core platform came together in a five-hour overnight sprint. The DeepSeek port, the live Solana devnet rail and the demo were done the next day. We used AI pair-programming throughout, and the milestone plan and build log are in [`docs/build-log/`](docs/build-log/).

## Team 7DEX

- **Otar Kantidze** ([@Oto199](https://github.com/Oto199))
- **Giorgi Rusishvili** ([@GioRusishvili](https://github.com/GioRusishvili)) .
- **Nikoloz Abulashvili**

> აგენტს ვენდობით არა იმიტომ, რომ ჭკვიანია, არამედ იმიტომ, რომ ყველა ნაბიჯი შემოწმებადია.
> *We trust the agent not because it's smart, but because every step can be verified.*

## License

[MIT](LICENSE) © 2026 Team 7DEX
