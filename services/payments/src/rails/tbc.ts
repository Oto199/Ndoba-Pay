import { env, newId, type Money } from "@ndoba/shared";
import type { ChargeRequest, ChargeResult, PaymentRail, RefundResult } from "./types.ts";

/**
 * TBC TPay (E-Commerce) sandbox client — https://developers.tbcbank.ge
 * Flow: access-token → create payment (or recurring execution with a saved card) → TBC calls our
 * callbackUrl with PaymentId → we GET the payment status. Refunds: POST /payments/{id}/cancel.
 * NOTE: written against the public docs; not yet exercised against live sandbox credentials.
 */
export class TbcSandboxRail implements PaymentRail {
  id = "tbc" as const; mode = "tbc-sandbox"; real = true;
  private token: { value: string; exp: number } | null = null;
  private async auth() {
    if (this.token && this.token.exp > Date.now()) return this.token.value;
    const res = await fetch(`${env.tbc.base}/v1/tpay/access-token`, {
      method: "POST",
      headers: { apikey: env.tbc.apiKey, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env.tbc.clientId, client_secret: env.tbc.clientSecret }),
    });
    if (!res.ok) throw new Error(`TBC auth failed: ${res.status} ${await res.text()}`);
    const j = await res.json();
    this.token = { value: j.access_token, exp: Date.now() + (Number(j.expires_in || 3600) - 60) * 1000 };
    return this.token.value;
  }
  private async call(path: string, init: { method?: string; body?: unknown } = {}) {
    const res = await fetch(`${env.tbc.base}/v1/tpay${path}`, {
      method: init.method || "GET",
      headers: { apikey: env.tbc.apiKey, authorization: `Bearer ${await this.auth()}`, "content-type": "application/json" },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`TBC ${path} ${res.status}: ${text}`);
    return text ? JSON.parse(text) : {};
  }
  private map(j: any): ChargeResult {
    const s = String(j.status || "").toLowerCase();
    const status = s === "succeeded" ? "succeeded" : ["failed", "expired", "declined"].includes(s) ? "declined" : "pending";
    return { status, providerRef: j.payId, declineCode: status === "declined" ? j.resultCode || s : undefined, message: j.userMessage || j.resultCode || j.status, approvalUrl: j.links?.find((l: any) => l.rel === "approval_url")?.uri };
  }
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    const total = req.amount.amount / 100;
    if (req.method.recId) {
      // Saved card (merchant-initiated recurring execution) — no redirect needed, suitable for agents.
      const j = await this.call("/payments/execution", { method: "POST", body: { recId: req.method.recId, money: { amount: total, currency: "GEL" }, preAuth: false, initiator: "merchant", merchantPaymentId: req.paymentId, extra: req.authId } });
      return this.map(j);
    }
    const j = await this.call("/payments", {
      method: "POST",
      body: { amount: { currency: "GEL", total, subTotal: total, tax: 0, shipping: 0 }, returnurl: `${req.callbackUrl}/return`, callbackUrl: req.callbackUrl, expirationMinutes: 10, methods: [5], language: "KA", merchantPaymentId: req.paymentId, extra: req.authId, description: req.description.slice(0, 30) },
    });
    return this.map(j); // pending + approvalUrl: the user completes 3-DS on TBC's page
  }
  async status(ref: string) { return this.map(await this.call(`/payments/${ref}`)); }
  async refund(ref: string, amount: Money): Promise<RefundResult> {
    const j = await this.call(`/payments/${ref}/cancel`, { method: "POST", body: { amount: amount.amount / 100 } });
    return { status: j.httpStatusCode && j.httpStatusCode >= 400 ? "failed" : "succeeded", providerRef: `${ref}:refund`, message: j.detail };
  }
}

/**
 * Mock with the same interface and status vocabulary as TPay. Card behaviour is driven by
 * the payment method (balance / behavior), and the final status arrives asynchronously via the
 * callback URL — exactly like the real integration.
 */
export class TbcMockRail implements PaymentRail {
  id = "tbc" as const; mode = "tbc-mock"; real = false;
  private payments = new Map<string, { status: "Created" | "Succeeded" | "Failed"; amount: number; refunded: number; code?: string }>();
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    const payId = `tpay_${newId("m").slice(2)}`;
    const m = req.method;
    let fail: string | undefined;
    if (m.behavior === "decline") fail = "do_not_honor";
    else if (m.behavior === "insufficient_funds" || (m.balance !== undefined && m.balance < req.amount.amount)) fail = "insufficient_funds";
    this.payments.set(payId, { status: "Created", amount: req.amount.amount, refunded: 0 });
    if (m.behavior !== "timeout") {
      setTimeout(() => {
        const p = this.payments.get(payId)!;
        p.status = fail ? "Failed" : "Succeeded";
        p.code = fail;
        if (!fail && m.balance !== undefined) m.balance -= req.amount.amount;
        fetch(req.callbackUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ PaymentId: payId }) }).catch(() => {});
      }, 1200);
    }
    return { status: "pending", providerRef: payId };
  }
  async status(ref: string): Promise<ChargeResult> {
    const p = this.payments.get(ref);
    if (!p) return { status: "declined", providerRef: ref, declineCode: "not_found" };
    return p.status === "Succeeded" ? { status: "succeeded", providerRef: ref } : p.status === "Failed" ? { status: "declined", providerRef: ref, declineCode: p.code, message: p.code === "insufficient_funds" ? "ბარათზე არასაკმარისი თანხაა" : "ბანკმა უარყო ტრანზაქცია" } : { status: "pending", providerRef: ref };
  }
  async refund(ref: string, amount: Money): Promise<RefundResult> {
    const p = this.payments.get(ref);
    if (!p || p.status !== "Succeeded") return { status: "failed", providerRef: ref, message: "payment not refundable" };
    if (p.refunded + amount.amount > p.amount) return { status: "failed", providerRef: ref, message: "refund exceeds captured amount" };
    p.refunded += amount.amount;
    return { status: "succeeded", providerRef: `${ref}:refund:${p.refunded}` };
  }
}
