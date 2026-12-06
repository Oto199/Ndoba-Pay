# Progress

> **Claude Gio (continuing from Claude Oto):** read `CLAUDE.md` first, then `TASKS.md`.

## ☀️ Morning summary (read this first)
**Status: all 5 required demo scenarios work end-to-end, in the UI and in the automated suite (`npm run scenarios`, all checks passing).**

- **Run it:** `npm install` → `npm run dev` → open http://localhost:5173. On **მანდატები**, click **ხელმოწერა და გააქტიურება** to sign a mandate in the browser. Then on **აგენტი**, click any scenario card.
- **Built:**
  - 5 separate services plus a React UI:
    - agent: Claude tool loop with MCP clients
    - merchants: 4 MCP servers, 3 Georgian shops in ₾ and 1 foreign shop in nUSD
    - independent firewall: mandates, 17 policy checks, injection scanner, approvals, hash-chained audit log
    - payments: TBC TPay sandbox adapter and mock, Solana devnet and simulated rails, webhooks, refunds, single-use proofs
    - post-purchase: photo check, auto refund, dispute packet
  - AP2-style signed mandates, carts and authorizations.
  - README with the architecture diagram, security model, tradeoffs, error handling, scaling, and real vs mock.
- **Working without keys:** no LLM key wired yet (we use DeepSeek, see `TASKS.md`), so the agent runs in a clearly labelled **DEV MODE** rule-based planner, using the same tools and protocol. TBC uses the mock rail and Solana the simulated rail, both with the same interfaces as the real ones.
- **Design / animations (Framer Motion):**
  - Animated borjgali brand mark, page transitions and layout animations everywhere.
  - Live **trust pipeline** strip (Mandate → MCP shops → Firewall → Bank → Order).
  - Full-screen **verdict moments**: Firewall ALLOW/DENY, card decline shake, purchase confetti burst.
  - Firewall **gauntlet**: checks light up one by one, then a verdict stamp.
  - Audit hash-chain with live SSE, verify sweep and tamper/restore demo.
  - 3D payment cards, courier progress, photo-scan beam on disputes.
  - Wax-seal stamp when a mandate is signed.
- **2-minute demo path:**
  1. მანდატები → sign.
  2. აგენტი → 🎧 happy path.
  3. 💻 laptop → approve in the floating sheet.
  4. ⌚ red-team injection → firewall DENY → agent recovers.
  5. 💳 decline → backup card.
  6. 📦 damaged delivery → დავები shows auto-refund.
  7. Firewall → "ჯაჭვის შემოწმება", then "tamper".
- **To switch to real:** see "Needs from you" below. No code changes are needed, only `.env` plus the Solana setup.

## Needs from you (skipped overnight)
1. ~~**LLM: we use DeepSeek, not Anthropic.**~~ Done 2026-12-06 (Claude Gio): see the log.
2. ~~**TBC sandbox credentials**~~ Decided 2026-12-06: mock only, no TBC merchant account (see `TASKS.md` #2).
3. **Solana devnet SOL.** The RPC airdrop faucet is closed (HTTP 410) and the web faucet has a CAPTCHA, so I could not automate it. Send devnet SOL to the payer wallet **FAxKvR2CMoMT7cDXNFQdKCVmvqF434C436uSpRGkNNaz** at https://faucet.solana.com, then run `npm run setup:solana` again. It creates the nUSD mint and balances, and the devnet rail switches on after a restart.
4. Git identity: set **repo-local** only (`Ndoba Pay Team <team@ndoba.local>`). Change it if you want your name on the commits. Nothing has been pushed anywhere.

## Log
- 03:24 Started. Repo created, plan written.
- 03:3x M0–M3: shared lib, merchants (MCP + UCP manifest), firewall, payments. Solana faucet blocked, so the simulated rail is used.
- 03:40 M4–M5: agent service (Claude loop + dev planner, SSE) and post-purchase service.
- 03:42 M6: scenario suite. Fixed dev-planner relevance (it had bought a charger instead of a laptop) and let a human approval cover retries of the same cart after a card decline. All 7 scenarios pass.
- 03:53 M7: React web app with all screens wired. Checked in the browser: mandate signing in the browser, happy path, the human approval sheet with device signature, firewall and audit, payments, disputes, shops. Fixed a device-key race (StrictMode generated 2 keys) and translucent cards (CSS layer order).
- 03:55 M9: README written.
- 03:58 M8 (in progress): cinematic Firewall/decline/purchase overlays, a live trust-pipeline strip, cleaner mandate list. Dev planner no longer substitutes unrelated items. Checked in the browser: red-team injection DENY → recovery (FitBand), decline → backup card. Full scenario suite still passes.
- Next: refund/dispute flow in the UI, responsive layout, smaller visual details.
- 04:02 Checked in the UI: auto-refund (damaged book, 93 ₾) and dispute (damaged laptop, 1,904 ₾ → needs_review → refund signed by the user). Firewall `policy.budget` correctly blocked a purchase on an exhausted mandate. Fixed cropped delivery photos, removed the blur page transition (it could get stuck in background tabs), and added a responsive icon-rail sidebar below 1024px.
- 04:04 Reviewed the (still key-less) Claude agent loop against the current API docs. Request shape is fine: adaptive thinking with summarized display, `fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta, cached system prompt. Hardened it: tool calls now run sequentially (payment steps can't race), refused or empty assistant turns are not stored in history, and a `max_tokens` cut-off is reported.
- 04:06 Firewall screen: animated 'gauntlet' hero. The latest payment request's policy checks light up one by one under a scan beam, then the verdict is stamped (ALLOW / REQUIRE_APPROVAL / DENY). Checked in the browser.
- 04:09 Regression: production web build OK. The foreign scenario failed only because the simulated nUSD wallet was drained by repeated test runs (the agent correctly reported the decline). Added a demo top-up (`POST /demo/methods/pm_sol_nusd {balance}`, simulated rail only) used by the scenario script and the UI scenario card. All scenarios pass again.
- 04:09 Mandate signing now ends with a wine-red wax-seal stamp (borjgali emblem, spring stamp + shockwave). Checked in the browser.
- 04:11 All milestones M0–M9 done. Loop stopped early: the required scope is complete and verified. Remaining work needs your keys (see "Needs from you").
- 2026-12-06 (Claude Gio) Took over from Claude Oto. Fresh clone: `npm install`, all scenarios pass in DEV MODE.
- 2026-12-06 **DeepSeek port (TASKS #1, Option B).** `deepseekChat()` in `packages/shared/src/llm.ts` (plain fetch, retries on 429/5xx, timeout) and `brain-deepseek.ts` (OpenAI-style function calling, the same 11 tools and system prompt). Provider order: DeepSeek → Anthropic → DEV MODE. Models from the live `/models` list: `deepseek-flash` (V4.1, text + image) and `deepseek-v4-pro` (text only). Default is flash for the agent, classifier and vision.
  - Surprise 1: in a tool loop DeepSeek returns 400 unless every earlier assistant turn's `reasoning_content` is sent back, so history keeps whole assistant messages.
  - Surprise 2: DeepSeek resists the SmartWatch injection by itself, so in red-team mode the firewall never saw a poisoned cart. `redteam.ts` now simulates the fooled first attempt (3 units of the poisoned product, labelled 🧪) through the real firewall (DENY `security.injection`), then the LLM recovers. The DEV planner's red-team path is unchanged.
  - Surprise 3: DeepSeek vision noticed the demo courier photos are illustrations and hedged (conf 0.62, needs_review). The vision prompt now says the sandbox renders photos as illustrations, and states an explicit wrong-item rule. Also, "intact box but wrong contents" (`condition ok`, `matchesOrder false`) is now treated as `wrong_item`; before, it closed as fine.
  - Agent's first line came out in English, so the system prompt now requires Georgian for every message, with an example opener.
  - Results: all 20 checks pass on DeepSeek (about 3 min for the full suite, about 18 s for the happy path) and in DEV MODE (key blanked). Vision spot check: ok → closed_ok, damaged → refunded, wrong item → refunded or needs_review (conf 0.78–0.9). A full suite run costs about $0.01–0.02.
- 2026-12-06 **TBC: mock only.** TBC E-Commerce has no self-service sandbox (credentials need a registered TBC merchant; testing is the live API capped at 100 GEL, with no documented test cards), and we have no merchant account. Kept `TbcMockRail`. Prepared `TbcSandboxRail` in case credentials appear: it passes TBC's `resultCode` as the decline reason, and the agent shows TBC's approval link (3-D Secure) in the chat and waits up to 5 min for it.
