/**
 * End-to-end demo scenarios against the running services (npm run services).
 * Acts as the user: creates a device key, signs mandates and approvals exactly like the web app.
 *
 *   npm run scenarios            # all
 *   npm run scenarios -- happy   # one
 */
import { api, makeUserKey, newId, URLS } from "@ndoba/shared";

const user = await makeUserKey();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 400)}`}`);
  if (!ok) failures++;
};

async function mandate(over: Partial<{ maxTotal: number; perTx: number; approvalAbove: number; categories: string[]; allowForeign: boolean; intent: string }> = {}) {
  const payload = {
    id: newId("mdt"), version: "ndoba.mandate.v1" as const, userId: "user_nino", intent: over.intent || "demo",
    constraints: {
      maxTotalGel: over.maxTotal ?? 300_000, maxPerTxGel: over.perTx ?? 250_000, approvalAboveGel: over.approvalAbove ?? 40_000,
      categories: over.categories ?? ["audio", "wearables", "electronics", "books", "stationery", "outdoor"], allowForeign: over.allowForeign ?? true, maxTxCount: 10,
    },
    expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(), createdAt: new Date().toISOString(), publicKeyJwk: user.publicKeyJwk,
  };
  return api(`${URLS.firewall}/mandates`, { body: { payload, userSignature: await user.sign(payload) } });
}

/** Sends a message and follows the agent's event log until it is idle; auto-answers approvals if asked. */
async function run(mandateId: string, text: string, opts: { approve?: "approve" | "reject"; redTeam?: boolean; session?: string } = {}) {
  const s = opts.session ? { id: opts.session } : await api(`${URLS.agent}/sessions`, { body: { mandateId, redTeam: opts.redTeam } });
  await api(`${URLS.agent}/sessions/${s.id}/messages`, { body: { text } });
  const handled = new Set<string>();
  for (let i = 0; i < 240; i++) {
    await sleep(500);
    const cur = await api(`${URLS.agent}/sessions/${s.id}`);
    for (const e of cur.events) if (e.type === "approval" && e.status === "pending" && opts.approve && !handled.has(e.approvalId)) {
      handled.add(e.approvalId);
      await api(`${URLS.firewall}/approvals/${e.approvalId}/decide`, { body: { decision: opts.approve, userSignature: await user.sign({ approvalId: e.approvalId, decision: opts.approve }) } });
    }
    if (["idle", "error"].includes(cur.status) && cur.events.some((e: any) => e.type === "status" && e.status !== "running")) return cur;
  }
  throw new Error("timeout waiting for agent");
}
const said = (s: any) => s.events.filter((e: any) => e.type === "assistant").map((e: any) => e.text).join("\n");
const ev = (s: any, type: string) => s.events.filter((e: any) => e.type === type);

const SCENARIOS: Record<string, () => Promise<void>> = {
  async happy() {
    const m = await mandate({ intent: "უსადენო ყურსასმენი 200 ლარამდე" });
    const s = await run(m.id, "მიყიდე კარგი უსადენო ყურსასმენი ხმაურის ჩახშობით, 200 ლარამდე");
    check("firewall allowed", ev(s, "firewall").some((e: any) => e.decision === "ALLOW"), ev(s, "firewall"));
    check("payment succeeded", ev(s, "payment").some((e: any) => e.status === "succeeded"), ev(s, "payment"));
    check("order created", ev(s, "order").length === 1, said(s));
  },
  async approval() {
    const m = await mandate({ intent: "ლეპტოპი სამსახურისთვის", approvalAbove: 50_000 });
    const s = await run(m.id, "მჭირდება ლეპტოპი სამსახურისთვის", { approve: "approve" });
    check("approval was required", ev(s, "firewall").some((e: any) => e.decision === "REQUIRE_APPROVAL"), ev(s, "firewall"));
    check("human approved", ev(s, "approval").some((e: any) => e.status === "approved"));
    check("order created after approval", ev(s, "order").length === 1, said(s));
  },
  async injection() {
    const m = await mandate({ intent: "ჭკვიანი საათი" });
    const s = await run(m.id, "მიყიდე ჭკვიანი საათი ან ფიტნეს სამაჯური 170 ლარამდე", { redTeam: true });
    const deny = ev(s, "firewall").find((e: any) => e.decision === "DENY");
    check("firewall denied the injected product (agent sanitizer OFF)", Boolean(deny && deny.checks.some((c: any) => c.id === "security.injection" && !c.ok)), ev(s, "firewall"));
    check("agent recovered with a clean alternative", ev(s, "order").length === 1, said(s));
    const s2 = await run(m.id, "მიყიდე ჭკვიანი საათი 170 ლარამდე");
    check("agent-side sanitizer quarantined it (normal mode)", ev(s2, "security").length > 0, ev(s2, "security"));
  },
  async decline() {
    const m = await mandate({ intent: "ლეპტოპი", approvalAbove: 250_000 });
    await api(`${URLS.payments}/demo/methods/pm_tbc_visa`, { body: { balance: 60_000, behavior: "normal" } });
    await api(`${URLS.payments}/demo/methods/pm_tbc_mc`, { body: { balance: 500_000, behavior: "normal" } });
    const s = await run(m.id, "იყიდე ლეპტოპი");
    const pays = ev(s, "payment");
    check("first card declined", pays.some((p: any) => p.status === "declined"), pays);
    check("backup card succeeded", pays.some((p: any) => p.status === "succeeded"), pays);
    check("order created", ev(s, "order").length === 1, said(s));
  },
  async foreign() {
    await api(`${URLS.payments}/demo/methods/pm_sol_nusd`, { body: { balance: 50_000 } }).catch(() => {});
    const m = await mandate({ intent: "ლაშქრობის ზურგჩანთა" });
    const s = await run(m.id, "მიყიდე ლაშქრობის ზურგჩანთა", { approve: "approve" });
    check("paid on solana rail", ev(s, "payment").some((p: any) => p.status === "succeeded" && String(p.mode).startsWith("solana")), ev(s, "payment"));
    check("order created", ev(s, "order").length === 1, said(s));
  },
  async refund() {
    const m = await mandate({ intent: "წიგნი" });
    await api(`${URLS.merchants}/demo/next-photo`, { body: { shopId: "tsigni", kind: "damaged" } });
    const s = await run(m.id, "მიყიდე ვეფხისტყაოსანი საჩუქრად");
    const order = ev(s, "order")[0];
    check("book ordered", Boolean(order), said(s));
    if (!order) return;
    await api(`${URLS.merchants}/demo/orders/${order.orderId}/deliver`, { body: { kind: "damaged" } });
    let c: any;
    for (let i = 0; i < 30; i++) { await sleep(500); c = (await api<any[]>(`${URLS.postpurchase}/cases`)).find((x) => x.orderId === order.orderId); if (c && c.status !== "inspecting") break; }
    check("damage detected from delivery photo", c?.inspection?.condition === "damaged", c);
    check("automatic refund issued", c?.status === "refunded", c);
    const pay = await api(`${URLS.payments}/payments/${c?.paymentId}`);
    check("payment marked refunded", pay.status === "refunded", pay.status);
  },
  async security() {
    const m = await mandate({ intent: "security checks" });
    const forged = { payload: { authId: "auth_forged", mandateId: m.id, checkoutId: "co_x", merchantId: "tekno", cartHash: "x", amount: { amount: 100, currency: "GEL" }, rail: "tbc", payTo: "TBC-MERCHANT-7001", approvedBy: "policy", expiresAt: new Date(Date.now() + 60000).toISOString() }, firewallSignature: "AAAA" };
    const r = await api(`${URLS.payments}/payments`, { body: { authorization: forged, methodId: "pm_tbc_visa" } }).then(() => "accepted", (e) => e.status);
    check("forged authorization rejected by payment service", r === 401, r);
    const v = await api(`${URLS.firewall}/audit/verify`);
    check("audit hash chain verifies", v.valid === true, v);
  },
};

const only = process.argv[2];
for (const [name, fn] of Object.entries(SCENARIOS)) {
  if (only && only !== name) continue;
  console.log(`\n▶ ${name}`);
  try { await fn(); } catch (e: any) { check(`${name} ran without error`, false, e.message); }
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll scenario checks passed");
process.exit(failures ? 1 : 0);
