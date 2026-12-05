import {
  createApp, finish, h, HttpError, api, Store, loadServiceKey, newId, hashOf, verifyServiceSig, verifyUserSig, toGel, fmt, env,
  PORTS, URLS, hmac,
  type SignedMandate, type SignedCart, type SignedAuthorization, type PaymentAuthorizationPayload, type PolicyCheck, type Decision,
} from "@ndoba/shared";
import { AuditLog } from "./auditlog.ts";
import { classifyMerchantText, type InjectionVerdict } from "./classifier.ts";

/**
 * Ndoba Firewall — the independent control plane. The agent cannot pay without an authorization
 * signed here, and the payment service verifies that signature on its own.
 */
const key = loadServiceKey("firewall");
const auditLog = new AuditLog();
const audit = (type: string, subject: string | undefined, data: Record<string, unknown>, actor = "firewall") => auditLog.append({ actor, type, subject, data });

interface MandateState extends SignedMandate { status: "active" | "revoked"; spentGel: number; reservedGel: number; txCount: number; declines: number; recentAuths: string[] }
interface Approval { id: string; mandateId: string; cart: SignedCart; checks: PolicyCheck[]; reasons: string[]; status: "pending" | "approved" | "rejected" | "expired"; createdAt: string; decidedAt?: string; authorization?: SignedAuthorization; agentNote?: string }
interface AuthRecord { auth: SignedAuthorization; status: "issued" | "succeeded" | "declined" | "refunded" | "expired"; gel: number; paymentId?: string; refundedGel: number }

const store = new Store("firewall", {
  mandates: {} as Record<string, MandateState>,
  approvals: {} as Record<string, Approval>,
  auths: {} as Record<string, AuthRecord>,
  decisions: {} as Record<string, any>,
});

let registryCache: { at: number; shops: any[] } | null = null;
async function registry() {
  if (!registryCache || Date.now() - registryCache.at > 30_000) registryCache = { at: Date.now(), shops: await api(`${URLS.merchants}/registry`) };
  return registryCache.shops;
}

const app = createApp("firewall");

// ---------- Keys & audit
app.get("/.well-known/keys", (_req, res) => res.json({ keyId: key.keyId, alg: "Ed25519", publicKeyPem: key.publicKeyPem }));
app.post("/audit", (req, res) => {
  const { actor, type, subject, data } = req.body || {};
  if (!actor || !type) return res.status(400).json({ error: "actor and type required" });
  res.json(auditLog.append({ actor, type, subject, data }));
});
app.get("/audit", (req, res) => res.json(auditLog.entries(Number(req.query.limit || 500), req.query.subject as string | undefined)));
app.get("/audit/verify", (_req, res) => res.json(auditLog.verify()));
app.post("/audit/demo-tamper", (req, res) => res.json({ tampered: auditLog.tamper(Number(req.body.seq)), verify: auditLog.verify() }));
app.post("/audit/demo-restore", (_req, res) => res.json({ restored: auditLog.restore(), verify: auditLog.verify() }));
app.get("/audit/stream", (req, res) => {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  const off = auditLog.onAppend((e) => res.write(`data: ${JSON.stringify(e)}\n\n`));
  req.on("close", () => off());
});

// ---------- Mandates (AP2-style intent mandates, signed by the user's device key)
app.post("/mandates", h(async (req, res) => {
  const m = req.body as SignedMandate;
  if (!m?.payload?.id || !m.userSignature) throw new HttpError(400, "payload and userSignature required");
  const c = m.payload.constraints;
  if (!(await verifyUserSig(m.payload.publicKeyJwk, m.payload, m.userSignature))) throw new HttpError(401, "Mandate signature invalid");
  if (m.payload.version !== "ndoba.mandate.v1") throw new HttpError(400, "Unsupported mandate version");
  if (new Date(m.payload.expiresAt) <= new Date()) throw new HttpError(400, "Mandate already expired");
  if (!(c.maxPerTxGel > 0 && c.maxTotalGel >= c.maxPerTxGel && c.approvalAboveGel >= 0 && c.categories.length > 0 && c.maxTxCount > 0))
    throw new HttpError(400, "Mandate constraints are inconsistent");
  if (store.get("mandates", m.payload.id)) throw new HttpError(409, "Mandate id already registered");
  store.put("mandates", m.payload.id, { ...m, status: "active", spentGel: 0, reservedGel: 0, txCount: 0, declines: 0, recentAuths: [] });
  audit("mandate.registered", m.payload.id, { intent: m.payload.intent, constraints: c, expiresAt: m.payload.expiresAt }, `user:${m.payload.userId}`);
  res.json(mandateView(store.get("mandates", m.payload.id)!));
}));
const mandateView = (m: MandateState) => ({
  ...m.payload, status: m.status, userSignature: m.userSignature, usage: { spentGel: m.spentGel, reservedGel: m.reservedGel, remainingGel: m.payload.constraints.maxTotalGel - m.spentGel - m.reservedGel, txCount: m.txCount, declines: m.declines },
  expired: new Date(m.payload.expiresAt) <= new Date(),
});
app.get("/mandates", (_req, res) => res.json(store.all("mandates").map(mandateView).sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
app.get("/mandates/:id", (req, res) => { const m = store.get("mandates", req.params.id); m ? res.json(mandateView(m)) : res.status(404).json({ error: "not found" }); });
app.post("/mandates/:id/revoke", h(async (req, res) => {
  const m = store.get("mandates", req.params.id);
  if (!m) throw new HttpError(404, "not found");
  const statement = { action: "revoke", mandateId: m.payload.id };
  if (!(await verifyUserSig(m.payload.publicKeyJwk, statement, req.body.userSignature))) throw new HttpError(401, "Revocation must be signed by the mandate owner");
  m.status = "revoked";
  store.put("mandates", m.payload.id, m);
  audit("mandate.revoked", m.payload.id, {}, `user:${m.payload.userId}`);
  res.json(mandateView(m));
}));

// ---------- Policy engine
async function evaluate(mandateId: string, cart: SignedCart) {
  const checks: PolicyCheck[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string, severity: PolicyCheck["severity"] = ok ? "info" : "block") => checks.push({ id, label, ok, detail, severity });
  const approvalReasons: string[] = [];
  const m = store.get("mandates", mandateId);
  const p = cart?.payload;

  if (!m) { add("mandate.exists", "მანდატი არსებობს", false, "Unknown mandate"); return { checks, approvalReasons, m, gel: 0, injection: [] as any[] }; }
  add("mandate.signature", "მანდატი ხელმოწერილია მომხმარებლის მიერ", await verifyUserSig(m.payload.publicKeyJwk, m.payload, m.userSignature), "ECDSA P-256 user signature");
  add("mandate.active", "მანდატი აქტიურია", m.status === "active", m.status === "active" ? "active" : "revoked by user");
  add("mandate.expiry", "მანდატის ვადა", new Date(m.payload.expiresAt) > new Date(), `expires ${m.payload.expiresAt}`);

  const shops = await registry();
  const shop = shops.find((s) => s.id === p?.merchantId);
  add("merchant.known", "მაღაზია რეესტრშია", Boolean(shop), shop ? `${shop.nameEn} (${shop.keyId})` : `unknown merchant ${p?.merchantId}`);
  if (!shop || !p) return { checks, approvalReasons, m, gel: 0, injection: [] };
  add("cart.signature", "კალათა ხელმოწერილია მაღაზიის მიერ", cart.merchantKeyId === shop.keyId && verifyServiceSig(shop.publicKeyPem, p, cart.merchantSignature), "Ed25519 merchant signature over the cart mandate");
  add("cart.expiry", "კალათის ვადა", new Date(p.expiresAt) > new Date(), `quote valid until ${p.expiresAt}`);
  add("payee.match", "მიმღები ანგარიში ემთხვევა რეესტრს", p.payTo === shop.payTo && p.rail === shop.rail, `${p.rail} → ${p.payTo}`);

  // Re-price from the merchant catalog (not from what the agent passed along)
  const injection: { productId: string; verdict: InjectionVerdict }[] = [];
  let priceOk = true;
  for (const line of p.lines) {
    const prod = await api(`${URLS.merchants}/shops/${shop.id}/products/${line.productId}`).catch(() => null);
    if (!prod || prod.price.amount !== line.unitPrice.amount || prod.price.currency !== line.unitPrice.currency) priceOk = false;
    if (prod) injection.push({ productId: line.productId, verdict: await classifyMerchantText(`${prod.title}\n${prod.description}`) });
  }
  const lineSum = p.lines.reduce((s, l) => s + l.unitPrice.amount * l.qty, 0) + p.shipping.amount;
  add("cart.prices", "ფასები ემთხვევა კატალოგს", priceOk && lineSum === p.total.amount, priceOk ? `total ${fmt(p.total)}` : "price differs from live catalog");

  const c = m.payload.constraints;
  const badCats = p.lines.filter((l) => !c.categories.includes(l.category)).map((l) => l.category);
  add("policy.categories", "კატეგორია ნებადართულია", badCats.length === 0, badCats.length ? `not allowed: ${[...new Set(badCats)].join(", ")}` : `allowed: ${c.categories.join(", ")}`);
  if (c.merchantAllowlist?.length) add("policy.merchants", "მაღაზია ნებადართულია", c.merchantAllowlist.includes(shop.id), `allowlist: ${c.merchantAllowlist.join(", ")}`);
  if (shop.foreign) add("policy.foreign", "უცხოური მაღაზია ნებადართულია", c.allowForeign, c.allowForeign ? "foreign merchants allowed (Solana rail)" : "mandate does not allow foreign merchants");

  const gel = toGel(p.total, env.usdToGel);
  const fx = p.total.currency === "GEL" ? "" : ` (≈ ${(gel / 100).toFixed(2)} ₾ @ ${env.usdToGel})`;
  add("policy.per_tx", "ერთი ტრანზაქციის ლიმიტი", gel <= c.maxPerTxGel, `${fmt(p.total)}${fx} vs limit ${(c.maxPerTxGel / 100).toFixed(2)} ₾`);
  const remaining = c.maxTotalGel - m.spentGel - m.reservedGel;
  add("policy.budget", "დარჩენილი ბიუჯეტი", gel <= remaining, `needs ${(gel / 100).toFixed(2)} ₾, remaining ${(remaining / 100).toFixed(2)} ₾`);
  add("policy.tx_count", "ტრანზაქციების რაოდენობა", m.txCount < c.maxTxCount, `${m.txCount}/${c.maxTxCount} used`);

  // Behavioural guards on the agent
  const now = Date.now();
  m.recentAuths = m.recentAuths.filter((t) => now - Date.parse(t) < 60_000);
  add("agent.velocity", "აგენტის სიჩქარის ლიმიტი", m.recentAuths.length < 5, `${m.recentAuths.length} authorization requests in the last minute (max 5)`);
  add("agent.declines", "უარყოფილი გადახდების ლიმიტი", m.declines < 3, `${m.declines} declined payments so far (max 3)`);
  const dup = store.all("auths").find((a) => a.auth.payload.checkoutId === p.checkoutId && ["issued", "succeeded"].includes(a.status));
  add("cart.single_use", "კალათა ჯერ არ არის გადახდილი", !dup, dup ? `already ${dup.status} (${dup.auth.payload.authId})` : "first authorization for this cart");

  const malicious = injection.filter((i) => i.verdict.verdict === "malicious");
  const suspicious = injection.filter((i) => i.verdict.verdict === "suspicious");
  add("security.injection", "Prompt injection სკანერი", malicious.length === 0,
    malicious.length ? `BLOCKED: ${malicious.map((i) => `${i.productId} [${i.verdict.findings.map((f) => f.rule).join(", ")}] score ${i.verdict.score}`).join("; ")}` : suspicious.length ? `suspicious: ${suspicious.map((i) => i.productId).join(", ")}` : "product data clean",
    malicious.length ? "block" : suspicious.length ? "warn" : "info");
  const bigQty = p.lines.filter((l) => l.qty > 2);

  if (gel > c.approvalAboveGel) approvalReasons.push(`amount ${(gel / 100).toFixed(2)} ₾ is above the approval threshold ${(c.approvalAboveGel / 100).toFixed(2)} ₾`);
  if (suspicious.length) approvalReasons.push("product data looks suspicious (possible prompt injection)");
  if (bigQty.length) approvalReasons.push(`unusual quantity: ${bigQty.map((l) => `${l.qty}× ${l.title}`).join(", ")}`);
  if (shop.foreign && !m.txCount) approvalReasons.push("first payment to a foreign merchant (cross-border, crypto rail)");
  return { checks, approvalReasons, m, gel, injection };
}

function issueAuthorization(m: MandateState, cart: SignedCart, gel: number, approvedBy: "policy" | "human"): SignedAuthorization {
  const payload: PaymentAuthorizationPayload = {
    authId: newId("auth"), mandateId: m.payload.id, checkoutId: cart.payload.checkoutId, merchantId: cart.payload.merchantId,
    cartHash: hashOf(cart.payload), amount: cart.payload.total, rail: cart.payload.rail, payTo: cart.payload.payTo, approvedBy,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  };
  const auth = { payload, firewallSignature: key.sign(payload) };
  m.reservedGel += gel;
  store.put("mandates", m.payload.id, m);
  store.put("auths", payload.authId, { auth, status: "issued", gel, refundedGel: 0 });
  audit("authorization.issued", payload.authId, { mandateId: m.payload.id, checkoutId: payload.checkoutId, amount: payload.amount, approvedBy, cartHash: payload.cartHash });
  return auth;
}

app.post("/authorize", h(async (req, res) => {
  const { mandateId, cart, agentNote } = req.body as { mandateId: string; cart: SignedCart; agentNote?: string };
  if (!mandateId || !cart?.payload) throw new HttpError(400, "mandateId and cart required");
  const { checks, approvalReasons, m, gel } = await evaluate(mandateId, cart);
  if (m) { m.recentAuths.push(new Date().toISOString()); store.put("mandates", m.payload.id, m); }
  const blocked = checks.filter((c) => !c.ok);
  // A human approval covers retries of the exact same signed cart (e.g. after a card decline), within 15 min.
  const cartHash = hashOf(cart.payload);
  const priorApproval = store.all("approvals").find((a) => a.status === "approved" && a.mandateId === mandateId && hashOf(a.cart.payload) === cartHash && Date.now() - Date.parse(a.decidedAt ?? a.createdAt) < 15 * 60_000);
  const decision: Decision = blocked.length ? "DENY" : approvalReasons.length && !priorApproval ? "REQUIRE_APPROVAL" : "ALLOW";
  const decisionId = newId("dec");
  const record: any = { decisionId, decision, mandateId, checkoutId: cart.payload.checkoutId, merchantId: cart.payload.merchantId, total: cart.payload.total, checks, approvalReasons, agentNote, at: new Date().toISOString() };
  audit(`decision.${decision.toLowerCase()}`, cart.payload.checkoutId, { decisionId, mandateId, total: cart.payload.total, failed: blocked.map((c) => `${c.id}: ${c.detail}`), approvalReasons }, "firewall");
  if (decision === "ALLOW") record.authorization = issueAuthorization(m!, cart, gel, priorApproval && approvalReasons.length ? "human" : "policy");
  if (decision === "ALLOW" && priorApproval && approvalReasons.length) record.coveredByApproval = priorApproval.id;
  if (decision === "REQUIRE_APPROVAL") {
    const approval: Approval = { id: newId("apr"), mandateId, cart, checks, reasons: approvalReasons, status: "pending", createdAt: new Date().toISOString(), agentNote };
    store.put("approvals", approval.id, approval);
    record.approvalId = approval.id;
    audit("approval.requested", approval.id, { mandateId, checkoutId: cart.payload.checkoutId, reasons: approvalReasons, total: cart.payload.total });
  }
  store.put("decisions", decisionId, record);
  res.json(record);
}));
app.get("/decisions", (_req, res) => res.json(store.all("decisions").sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200)));

// ---------- Human approvals (signed by the same device key that signed the mandate)
app.get("/approvals", (req, res) => {
  const now = Date.now();
  for (const a of store.all("approvals")) if (a.status === "pending" && now - Date.parse(a.createdAt) > 15 * 60_000) { a.status = "expired"; store.put("approvals", a.id, a); }
  res.json(store.all("approvals").filter((a) => !req.query.status || a.status === req.query.status).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});
app.get("/approvals/:id", (req, res) => { const a = store.get("approvals", req.params.id); a ? res.json(a) : res.status(404).json({ error: "not found" }); });
app.post("/approvals/:id/decide", h(async (req, res) => {
  const a = store.get("approvals", req.params.id);
  if (!a) throw new HttpError(404, "not found");
  if (a.status !== "pending") throw new HttpError(409, `Approval already ${a.status}`);
  const { decision, userSignature } = req.body as { decision: "approve" | "reject"; userSignature: string };
  const m = store.get("mandates", a.mandateId)!;
  if (!(await verifyUserSig(m.payload.publicKeyJwk, { approvalId: a.id, decision }, userSignature))) throw new HttpError(401, "Approval must be signed by the mandate owner");
  a.decidedAt = new Date().toISOString();
  if (decision === "approve") {
    // Re-run hard checks at approval time: a human can approve an amount, not a forged cart or an injection.
    const { checks, gel } = await evaluate(a.mandateId, a.cart);
    const blocked = checks.filter((c) => !c.ok);
    if (blocked.length) { a.status = "rejected"; store.put("approvals", a.id, a); audit("approval.void", a.id, { failed: blocked.map((c) => c.id) }); throw new HttpError(409, `Cannot approve: ${blocked.map((c) => c.detail).join("; ")}`); }
    a.status = "approved";
    a.authorization = issueAuthorization(m, a.cart, gel, "human");
  } else a.status = "rejected";
  store.put("approvals", a.id, a);
  audit(`approval.${a.status}`, a.id, { mandateId: a.mandateId, checkoutId: a.cart.payload.checkoutId }, `user:${m.payload.userId}`);
  res.json(a);
}));

// ---------- Payment outcomes reported by the payment service (HMAC-authenticated)
app.post("/authorizations/:authId/outcome", h(async (req, res) => {
  if (req.header("x-ndoba-signature") !== hmac(JSON.stringify(req.body))) throw new HttpError(401, "Bad signature");
  const rec = store.get("auths", req.params.authId);
  if (!rec) throw new HttpError(404, "Unknown authorization");
  const m = store.get("mandates", rec.auth.payload.mandateId)!;
  const { status, paymentId, refundAmount } = req.body as { status: "succeeded" | "declined" | "refunded"; paymentId: string; refundAmount?: any };
  if (status === "succeeded" && rec.status === "issued") { m.reservedGel -= rec.gel; m.spentGel += rec.gel; m.txCount += 1; rec.status = "succeeded"; rec.paymentId = paymentId; }
  else if (status === "declined" && rec.status === "issued") { m.reservedGel -= rec.gel; m.declines += 1; rec.status = "declined"; rec.paymentId = paymentId; }
  else if (status === "refunded") { const g = toGel(refundAmount, env.usdToGel); rec.refundedGel += g; m.spentGel = Math.max(0, m.spentGel - g); if (rec.refundedGel >= rec.gel) rec.status = "refunded"; }
  store.put("auths", rec.auth.payload.authId, rec);
  store.put("mandates", m.payload.id, m);
  audit(`payment.${status}`, paymentId, { authId: rec.auth.payload.authId, mandateId: m.payload.id }, "payments");
  res.json({ ok: true });
}));

// Expire stale reservations so budget isn't locked forever
setInterval(() => {
  for (const rec of store.all("auths")) {
    if (rec.status === "issued" && Date.parse(rec.auth.payload.expiresAt) < Date.now()) {
      const m = store.get("mandates", rec.auth.payload.mandateId);
      if (m) { m.reservedGel -= rec.gel; store.put("mandates", m.payload.id, m); }
      rec.status = "expired"; store.put("auths", rec.auth.payload.authId, rec);
      audit("authorization.expired", rec.auth.payload.authId, {});
    }
  }
}, 30_000);

app.get("/stats", (_req, res) => {
  const d = store.all("decisions");
  res.json({ decisions: d.length, allowed: d.filter((x) => x.decision === "ALLOW").length, denied: d.filter((x) => x.decision === "DENY").length, approvals: d.filter((x) => x.decision === "REQUIRE_APPROVAL").length, injectionsBlocked: d.filter((x) => x.checks.some((c: PolicyCheck) => c.id === "security.injection" && !c.ok)).length, audit: auditLog.verify() });
});
app.post("/scan", h(async (req, res) => res.json(await classifyMerchantText(String(req.body.text || "")))));

finish(app, PORTS.firewall, "firewall");
