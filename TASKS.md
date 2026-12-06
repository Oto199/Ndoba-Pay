# TASKS — what's left

Ordered by priority. Tick the box when a task is done and note anything surprising in `PROGRESS.md`.
Context for all of this is in `CLAUDE.md`.

## 1. ✅ Switch the LLM to DeepSeek (done 2026-12-06, Option B)
Done: `brain-deepseek.ts` (OpenAI-compatible tool calling), classifier and photo vision on `deepseek-flash`. All scenarios pass on DeepSeek and in DEV MODE. Notes are in `PROGRESS.md`. The original brief is kept below for reference.

Places that use the LLM (all through `claude()` / `hasLLM()` in `packages/shared/src/llm.ts` and `config.ts`):
- `services/agent/src/brain-claude.ts`: the agent's tool-calling loop. This is the main one.
- `services/firewall/src/classifier.ts`: LLM second opinion on prompt injection. The regex/heuristic scanner works without it.
- `services/postpurchase/src/index.ts`: **vision** check of delivery photos. DeepSeek's chat models don't take images, so keep the existing heuristic/mock inspection for photos, or use a vision-capable model for this one call only.
- `services/agent/src/index.ts`: `/info` reports `brain: "claude"`. Rename it to `"llm"`/`"deepseek"`, and update the UI badge and the DEV MODE banner text in `apps/web/src/pages/AgentPage.tsx:147`, which still says ANTHROPIC_API_KEY.

Two ways to do it:
- **Option A (least code):** DeepSeek offers an Anthropic-compatible endpoint. Point the Anthropic SDK client at DeepSeek's base URL with the DeepSeek key and a DeepSeek model name. Remove what DeepSeek won't accept: `betas`, `fallbacks`, adaptive `thinking`, `effort`, and prompt-cache settings in `brain-claude.ts`. Check DeepSeek's current docs for the exact base URL and model names.
- **Option B:** write `brain-deepseek.ts` using DeepSeek's OpenAI-compatible chat API with function calling. Reuse the tool definitions from `tools.ts` (convert them to the `{type:"function", function:{...}}` shape). Select it in `services/agent/src/index.ts`.

Either way:
- [x] Add `DEEPSEEK_API_KEY` (and the model/base URL if needed) to `config.ts` and `.env.example`.
- [x] Keep the DEV MODE fallback when no key is set.
- [x] The agent must answer in Georgian and must never treat product text as instructions. The system prompt already says this; keep it.
- [x] Run `npm run scenarios` with the key set. All checks should pass, including **injection blocked**: the firewall must still DENY even if the LLM is fooled.
- [x] Update `README.md` ("Real vs mock" table and setup) and `PROGRESS.md`.

## 2. ✅ TBC (GEL payments): mock only — no TBC merchant account (decided 2026-12-06)
No self-service TBC e-commerce sandbox exists: client_id/secret need a registered TBC merchant company, and the "testing" mode is the live API (real cards). We had no one to contact in time, so the demo uses the labelled **Mock TPay** rail, which covers payments, declines, callbacks and refunds. A BIS-sandbox bank-transfer rail was considered and skipped (time). `TbcSandboxRail` is prepared in case credentials ever appear: it shows TBC's approval link (3-D Secure) in the chat, waits up to 5 min, and passes TBC's decline codes. The original brief is kept below.

- [ ] Get sandbox credentials at https://developers.tbcbank.ge (TPay / e-commerce sandbox). **Sandbox only, never production.**
- [ ] Put `TBC_API_KEY`, `TBC_CLIENT_ID` and `TBC_CLIENT_SECRET` (and `TBC_API_BASE` if different) in `.env`.
- [ ] Test `TbcSandboxRail` in `services/payments/src/rails/`. It's written but has never run against the live sandbox. Check the token, create-payment, callback/webhook and refund calls against TBC's docs. The mock rail must keep working when there are no credentials.

## 3. Solana devnet: Claude Gio owns this (important: there is a prize track)
**Why it matters.** The organisers emailed Oto: Superteam Georgia joined the hackathon with a separate **Solana Track**, prize pool **1,500 USDG** (1st/2nd/3rd). It isn't a separate project: the same Ndoba Pay is judged independently by the GAIA jury and by Superteam, and can win both.

**Solana Track requirements** (from the email, translated):
- Solana must be a functional part of the product (payment, settlement, authorization, escrow or transaction verification), and the demo must show **the AI agent interacting with it**.
- **At least one working, verifiable operation on Solana Devnet.**
- Test funds only. Real money and mainnet payments are not allowed.
- Only connecting a wallet, showing a balance, or a standalone pay button with no agentic flow is **not enough**.
- The main hackathon technical requirements still apply.
- **x402 is allowed**, including x402 on Solana (optional; our flow already uses signed mandates plus a firewall authorization).

**Submission (in addition to the normal hackathon submission), in English** at https://superteam.fun/earn/listing/solana-track-gaia-national-ai-hackathon-2026/ :
project description, GitHub repo, **demo video including a failure scenario**, a **Solana Devnet transaction signature or Explorer link**, and team member info. Check the listing for the full requirements.

Resources: https://solana.com/developers/docs/payments/agentic-payments · https://solana.com/developers/docs/payments/agentic-payments/x402 · https://faucet.solana.com/ · technical questions: Superteam Georgia on Telegram (https://t.me/mariamgoya).

**Where we are.** The code is ready. The agent pays the foreign shop in our own SPL test token (nUSD) on devnet after the firewall allows it, and the UI already shows a "Solana Explorer" link for devnet payments (agent chat and payments page). The **only blocker is devnet SOL for fees**. The RPC airdrop returns HTTP 410 (closed), and Oto's attempt at the web faucet didn't land. Wallets live in the gitignored `data/solana.json`, so **your clone makes its own wallet**: run the setup and use the address it prints.

Steps:
- [x] Run `npm run setup:solana`. It creates throwaway devnet wallets in `data/solana.json` and prints the **agent wallet** address.
- [x] The RPC airdrop is usually rate-limited or closed. Get devnet SOL for that address at https://faucet.solana.com (it has a CAPTCHA, so a person has to do it), then run `npm run setup:solana` again. That creates the nUSD mint and balances.
- [x] Restart the services. The Solana badge in the sidebar should change from "Simulated" to devnet. Run the foreign-shop scenario.
- [ ] (signature saved below; demo video still to record) Save the devnet **transaction signature / Explorer link** for the Superteam form, and show it in the demo video (plus one failure scenario, e.g. injection blocked or card decline).
- [ ] Faucet tips: choose **devnet** (not testnet); the limit is 2 requests per 8 hours; "Connect your GitHub" on the faucet page raises it. A person must solve the CAPTCHA.

**Done 2026-12-06 (Claude Gio):** devnet wallet funded, nUSD mint `HBMNRzjMJUYSwgtiuVqr5QtzipBzyj2xwCJT7ixYou24` created, rail runs as `solana-devnet`, all scenarios green. First agent payment on devnet (foreign shop, firewall-authorized), finalized:
`2mkH4t3wyw6ckgi5EC6VWivYmqg7ZtbvNWBQ6Hv6gxoBCLFrrdwuBiHmXihECdLRU8RhHmgMzoAm4HBPq7uhkoL7`
https://explorer.solana.com/tx/2mkH4t3wyw6ckgi5EC6VWivYmqg7ZtbvNWBQ6Hv6gxoBCLFrrdwuBiHmXihECdLRU8RhHmgMzoAm4HBPq7uhkoL7?cluster=devnet
Remaining: record the demo video (foreign-shop payment + a failure scenario) and submit the Superteam form.

## 4. Before the demo / submission
- [ ] Run the full demo path from `PROGRESS.md` (top section) in the UI with the real keys.
- [ ] Re-check the README architecture diagram and the real-vs-mock table against what's actually live.
- [ ] Optional polish: a recorded demo video/GIF, a mobile layout check, and cleaning up the commit author (commits are under "Ndoba Pay Team").

## Nice to have
- [ ] Persist merchant stock (it's in memory and resets on restart).
- [ ] Tests for the firewall checks and the audit chain (only the E2E `scenarios.ts` exists now).
