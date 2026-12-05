import type { Money } from "./money.ts";

/** AP2-style Intent Mandate: what the user allows the agent to do. Signed by the user (ECDSA P-256). */
export interface IntentMandatePayload {
  id: string;
  version: "ndoba.mandate.v1";
  userId: string;
  intent: string; // natural-language task, e.g. "იყიდე უსადენო ყურსასმენი 200 ლარამდე"
  constraints: {
    maxTotalGel: number; // minor units, whole-mandate budget
    maxPerTxGel: number; // minor units
    approvalAboveGel: number; // human approval required above this amount (minor units)
    categories: string[]; // allowed product categories
    merchantAllowlist?: string[]; // optional
    allowForeign: boolean; // may pay foreign merchants (Solana rail)
    maxTxCount: number;
  };
  expiresAt: string; // ISO
  createdAt: string;
  publicKeyJwk: JsonWebKey;
}
export interface SignedMandate { payload: IntentMandatePayload; userSignature: string }

export interface CartLine { productId: string; title: string; category: string; qty: number; unitPrice: Money }
/** AP2-style Cart Mandate: the merchant's signed, binding quote. */
export interface CartMandatePayload {
  checkoutId: string;
  merchantId: string;
  merchantName: string;
  lines: CartLine[];
  shipping: Money;
  total: Money;
  rail: "tbc" | "solana";
  payTo: string; // merchant account (TBC merchant id or Solana address)
  expiresAt: string;
}
export interface SignedCart { payload: CartMandatePayload; merchantSignature: string; merchantKeyId: string }

/** Firewall-issued, single-use payment authorization bound to one cart. (AP2 "payment mandate" analogue.) */
export interface PaymentAuthorizationPayload {
  authId: string;
  mandateId: string;
  checkoutId: string;
  merchantId: string;
  cartHash: string;
  amount: Money;
  rail: "tbc" | "solana";
  payTo: string;
  approvedBy: "policy" | "human";
  expiresAt: string;
}
export interface SignedAuthorization { payload: PaymentAuthorizationPayload; firewallSignature: string }

export type Decision = "ALLOW" | "REQUIRE_APPROVAL" | "DENY";
export interface PolicyCheck { id: string; label: string; ok: boolean; detail: string; severity?: "info" | "warn" | "block" }
