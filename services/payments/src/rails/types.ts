import type { Money } from "@ndoba/shared";

export interface ChargeRequest { paymentId: string; authId: string; amount: Money; payTo: string; method: PaymentMethod; description: string; callbackUrl: string }
export interface ChargeResult { status: "succeeded" | "declined" | "pending"; providerRef: string; declineCode?: string; message?: string; approvalUrl?: string; explorerUrl?: string }
export interface RefundResult { status: "succeeded" | "failed"; providerRef: string; message?: string; explorerUrl?: string }

export interface PaymentMethod {
  id: string;
  rail: "tbc" | "solana";
  label: string;
  brand: string;
  last4?: string;
  /** TBC: saved-card recurring id (sandbox). Mock: simulated balance in tetri. */
  recId?: string;
  balance?: number;
  behavior?: "normal" | "decline" | "insufficient_funds" | "timeout";
  primary?: boolean;
}

/** Every rail (real or simulated) implements this; the service never branches on which one is live. */
export interface PaymentRail {
  id: "tbc" | "solana";
  mode: string; // e.g. "tbc-sandbox", "tbc-mock", "solana-devnet", "solana-simulated"
  real: boolean;
  charge(req: ChargeRequest): Promise<ChargeResult>;
  status(providerRef: string): Promise<ChargeResult>;
  refund(providerRef: string, amount: Money, meta: { paymentId: string; payTo: string }): Promise<RefundResult>;
}
