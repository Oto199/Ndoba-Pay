import {
  createApp, finish, h, HttpError, api, audit, Store, newId, verifyServiceSig, hmac, env, fmt, PORTS, URLS,
  type SignedAuthorization, type Money,
} from "@ndoba/shared";
import type { PaymentMethod, PaymentRail, ChargeResult } from "./rails/types.ts";
import { TbcMockRail, TbcSandboxRail } from "./rails/tbc.ts";
import { SolanaDevnetRail, SolanaSimulatedRail, loadSolanaConfig } from "./rails/solana.ts";

interface Payment {
  id: string; authId: string; mandateId: string; checkoutId: string; merchantId: string; amount: Money; rail: "tbc" | "solana"; payTo: string;
  methodId: string; methodLabel: string; mode: string; status: "pending" | "succeeded" | "declined" | "refunded" | "partially_refunded";
  providerRef: string; declineCode?: string; message?: string; approvalUrl?: string; explorerUrl?: string;
  consumedBy?: string; refunds: { id: string; amount: Money; reason: string; requestedBy: string; providerRef: string; explorerUrl?: string; at: string; evidenceHash?: string }[];
  events: { at: string; type: string; detail?: string }[]; createdAt: string; updatedAt: string;
}
interface Delivery { id: string; url: string; body: any; attempts: number; status: "pending" | "delivered" | "failed"; lastError?: string; at: string }

const DEFAULT_METHODS: PaymentMethod[] = [
  { id: "pm_tbc_visa", rail: "tbc", label: "TBC Visa •••• 4417", brand: "visa", last4: "4417", balance: 60_000, behavior: "normal", primary: true },
  { id: "pm_tbc_mc", rail: "tbc", label: "TBC Mastercard •••• 8832", brand: "mastercard", last4: "8832", balance: 500_000, behavior: "normal" },
  { id: "pm_sol_nusd", rail: "solana", label: "Ndoba nUSD wallet (Solana devnet)", brand: "solana" },
];
const store = new Store("payments", { payments: {} as Record<string, Payment>, usedAuths: {} as Record<string, string>, methods: Object.fromEntries(DEFAULT_METHODS.map((m) => [m.id, m])) as Record<string, PaymentMethod>, outbox: {} as Record<string, Delivery> });

// ---- Rail selection: real when configured, otherwise a mock with the same interface
const tbc: PaymentRail = env.tbc.apiKey && env.tbc.clientId ? new TbcSandboxRail() : new TbcMockRail();
let solana: PaymentRail = new SolanaSimulatedRail();
const solCfg = loadSolanaConfig();
if (solCfg?.mint) {
  const devnet = new SolanaDevnetRail(solCfg);
  devnet.healthy().then((ok) => { if (ok) solana = devnet; console.log(`[payments] solana rail: ${solana.mode}`); });
}
const rail = (id: "tbc" | "solana") => (id === "tbc" ? tbc : solana);

let firewallKey: string | null = null;
async function firewallPublicKey() { return (firewallKey ??= (await api(`${URLS.firewall}/.well-known/keys`)).publicKeyPem as string); }

const now = () => new Date().toISOString();
function save(p: Payment, event?: string, detail?: string) {
  p.updatedAt = now();
  if (event) p.events.push({ at: p.updatedAt, type: event, detail });
  store.put("payments", p.id, p);
}

// ---- Outbound webhooks with retry (callbacks to merchant + firewall)
async function deliver(d: Delivery) {
  const body = JSON.stringify(d.body);
  try {
    d.attempts++;
    const res = await fetch(d.url, { method: "POST", headers: { "content-type": "application/json", "x-ndoba-signature": hmac(body) }, body });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    d.status = "delivered";
  } catch (e: any) {
    d.lastError = e.message;
    if (d.attempts >= 5) d.status = "failed";
    else setTimeout(() => deliver(d), 1000 * 2 ** d.attempts);
  }
  store.put("outbox", d.id, d);
}
function emit(url: string, body: any) { const d: Delivery = { id: newId("wh"), url, body, attempts: 0, status: "pending", at: now() }; store.put("outbox", d.id, d); deliver(d); }
function notifyOutcome(p: Payment, status: "succeeded" | "declined" | "refunded", refundAmount?: Money) {
  emit(`${URLS.firewall}/authorizations/${p.authId}/outcome`, { status, paymentId: p.id, refundAmount });
  emit(`${URLS.merchants}/webhooks/payments`, { type: `payment.${status}`, paymentId: p.id, checkoutId: p.checkoutId, amount: refundAmount ?? p.amount });
}

function applyResult(p: Payment, r: ChargeResult) {
  if (p.status !== "pending") return;
  p.providerRef = r.providerRef || p.providerRef;
  p.explorerUrl = r.explorerUrl || p.explorerUrl;
  p.approvalUrl = r.approvalUrl || p.approvalUrl;
  if (r.status === "pending") return save(p);
  p.status = r.status;
  p.declineCode = r.declineCode;
  p.message = r.message;
  save(p, `payment.${r.status}`, r.declineCode || r.message);
  audit({ actor: `payments:${p.mode}`, type: `payment.${r.status}`, subject: p.id, data: { authId: p.authId, checkoutId: p.checkoutId, amount: p.amount, method: p.methodLabel, declineCode: r.declineCode, providerRef: p.providerRef } });
  notifyOutcome(p, r.status);
}

const app = createApp("payments");

app.get("/methods", (_req, res) => res.json(store.all("methods")));
app.get("/rails", h(async (_req, res) => {
  const sol: any = solana;
  res.json({ tbc: { mode: tbc.mode, real: tbc.real }, solana: { mode: solana.mode, real: solana.real, balances: sol.balances ? await sol.balances().catch(() => null) : null } });
}));

/** Execute a payment. Requires a firewall-signed, unexpired, never-used authorization. */
app.post("/payments", h(async (req, res) => {
  const { authorization, methodId } = req.body as { authorization: SignedAuthorization; methodId: string };
  const a = authorization?.payload;
  if (!a) throw new HttpError(400, "authorization required");
  if (!verifyServiceSig(await firewallPublicKey(), a, authorization.firewallSignature)) {
    audit({ actor: "payments", type: "payment.rejected", subject: a.authId, data: { reason: "forged authorization" } });
    throw new HttpError(401, "Authorization signature invalid — payment refused");
  }
  if (Date.parse(a.expiresAt) < Date.now()) throw new HttpError(410, "Authorization expired");
  if (store.data.usedAuths[a.authId]) throw new HttpError(409, `Authorization already used by ${store.data.usedAuths[a.authId]}`);
  const method = store.get("methods", methodId);
  if (!method) throw new HttpError(404, "Unknown payment method");
  if (method.rail !== a.rail) throw new HttpError(400, `${method.label} cannot pay on the ${a.rail} rail`);

  const r = rail(a.rail);
  const p: Payment = {
    id: newId("pay"), authId: a.authId, mandateId: a.mandateId, checkoutId: a.checkoutId, merchantId: a.merchantId, amount: a.amount, rail: a.rail, payTo: a.payTo,
    methodId, methodLabel: method.label, mode: r.mode, status: "pending", providerRef: "", refunds: [], events: [], createdAt: now(), updatedAt: now(),
  };
  store.data.usedAuths[a.authId] = p.id; // single use: claimed before touching the rail
  save(p, "payment.created", `${fmt(a.amount)} via ${method.label} (${r.mode})`);
  const result = await r.charge({ paymentId: p.id, authId: a.authId, amount: a.amount, payTo: a.payTo, method, description: `Ndoba ${a.checkoutId}`, callbackUrl: `${URLS.payments}/callbacks/tbc` });
  if (method.balance !== undefined) store.put("methods", method.id, method);
  applyResult(p, result);
  res.status(201).json(store.get("payments", p.id));
}));

/** TBC-style callback: carries only the provider PaymentId; we fetch the authoritative status ourselves. */
app.post(["/callbacks/tbc", "/callbacks/tbc/return"], h(async (req, res) => {
  const ref = req.body?.PaymentId || req.body?.paymentId || req.query.PaymentId;
  const p = store.all("payments").find((x) => x.providerRef === ref);
  if (!p) return res.status(404).json({ error: "unknown payment" });
  save(p, "callback.received", `TBC callback for ${ref}`);
  applyResult(p, await tbc.status(ref));
  store.all("methods").forEach((m) => store.put("methods", m.id, m));
  res.json({ ok: true });
}));

app.get("/payments", (_req, res) => res.json(store.all("payments").sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
app.get("/payments/:id", h(async (req, res) => {
  const p = store.get("payments", req.params.id);
  if (!p) throw new HttpError(404, "Unknown payment");
  if (p.status === "pending" && p.providerRef && Date.now() - Date.parse(p.createdAt) > 5000) applyResult(p, await rail(p.rail).status(p.providerRef).catch(() => ({ status: "pending", providerRef: p.providerRef }) as ChargeResult));
  res.json(store.get("payments", p.id));
}));

/** One-time-use payment proof: a merchant consumes it when creating the order. */
app.post("/payments/:id/consume", h(async (req, res) => {
  const p = store.get("payments", req.params.id);
  if (!p) throw new HttpError(404, "Unknown payment");
  if (p.status !== "succeeded") throw new HttpError(409, `Payment is ${p.status}`);
  if (p.consumedBy && p.consumedBy !== req.body.consumer) {
    audit({ actor: "payments", type: "payment.replay_blocked", subject: p.id, data: { consumedBy: p.consumedBy, attemptedBy: req.body.consumer } });
    throw new HttpError(409, `Payment proof already used by ${p.consumedBy}`);
  }
  p.consumedBy = req.body.consumer;
  save(p, "payment.consumed", req.body.consumer);
  res.json(p);
}));

app.post("/payments/:id/refund", h(async (req, res) => {
  const p = store.get("payments", req.params.id);
  if (!p) throw new HttpError(404, "Unknown payment");
  if (!["succeeded", "partially_refunded"].includes(p.status)) throw new HttpError(409, `Cannot refund a ${p.status} payment`);
  const already = p.refunds.reduce((s, r) => s + r.amount.amount, 0);
  const amount: Money = { amount: req.body.amount ?? p.amount.amount - already, currency: p.amount.currency };
  if (amount.amount <= 0 || already + amount.amount > p.amount.amount) throw new HttpError(400, "Refund exceeds captured amount");
  const r = await rail(p.rail).refund(p.providerRef, amount, { paymentId: p.id, payTo: p.payTo });
  if (r.status !== "succeeded") { save(p, "refund.failed", r.message); throw new HttpError(502, `Refund failed: ${r.message}`); }
  p.refunds.push({ id: newId("rf"), amount, reason: req.body.reason || "", requestedBy: req.body.requestedBy || "unknown", providerRef: r.providerRef, explorerUrl: r.explorerUrl, at: now(), evidenceHash: req.body.evidenceHash });
  p.status = already + amount.amount >= p.amount.amount ? "refunded" : "partially_refunded";
  save(p, "payment.refunded", `${fmt(amount)} — ${req.body.reason || ""}`);
  audit({ actor: `payments:${p.mode}`, type: "payment.refunded", subject: p.id, data: { amount, reason: req.body.reason, requestedBy: req.body.requestedBy, providerRef: r.providerRef } });
  notifyOutcome(p, "refunded", amount);
  res.json(p);
}));

app.get("/webhooks", (_req, res) => res.json(store.all("outbox").sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100)));
// Demo controls: make a card decline / restore it
app.post("/demo/methods/:id", h(async (req, res) => {
  if (req.params.id === "pm_sol_nusd" && req.body.balance !== undefined) {
    if (!(solana instanceof SolanaSimulatedRail)) throw new HttpError(409, "Devnet wallet: top up with npm run setup:solana");
    solana.topUp(Number(req.body.balance));
    return res.json({ id: "pm_sol_nusd", balance: Number(req.body.balance) });
  }
  const m = store.get("methods", req.params.id);
  if (!m) throw new HttpError(404, "Unknown method");
  Object.assign(m, { behavior: req.body.behavior ?? m.behavior, balance: req.body.balance ?? m.balance });
  store.put("methods", m.id, m);
  res.json(m);
}));

finish(app, PORTS.payments, "payments");
