import type Anthropic from "@anthropic-ai/sdk";
import type { SignedCart, SignedAuthorization, DSMessage } from "@ndoba/shared";

export type AgentEvent =
  | { type: "user"; text: string }
  | { type: "assistant"; text: string }
  | { type: "thinking"; text: string }
  | { type: "tool_call"; id: string; tool: string; input: unknown }
  | { type: "tool_result"; id: string; tool: string; ok: boolean; summary: string; data?: unknown }
  | { type: "security"; level: "warn" | "block"; text: string; data?: unknown }
  | { type: "firewall"; decision: string; checks: unknown[]; approvalReasons: string[]; approvalId?: string; checkoutId: string; total: unknown }
  | { type: "approval"; status: string; approvalId: string }
  | { type: "payment"; status: string; paymentId: string; method: string; amount: unknown; declineCode?: string; mode?: string; explorerUrl?: string; approvalUrl?: string }
  | { type: "order"; orderId: string; shopId: string; total: unknown; status: string }
  | { type: "status"; status: Session["status"]; detail?: string }
  | { type: "error"; text: string };

export interface Session {
  id: string;
  mandateId: string;
  buyer: { name: string; email: string; city: string; address: string };
  brain: "deepseek" | "claude" | "dev";
  /** Red-team mode: the agent's own input sanitizer is switched off to prove the firewall still holds. */
  redTeam: boolean;
  status: "idle" | "running" | "waiting_approval" | "error";
  /** LLM history in the active brain's own format (Anthropic messages or DeepSeek/OpenAI chat messages). */
  messages: Anthropic.Beta.BetaMessageParam[] | DSMessage[];
  events: (AgentEvent & { seq: number; at: string })[];
  carts: Record<string, SignedCart>;
  authorizations: Record<string, SignedAuthorization>;
  orders: string[];
  createdAt: string;
}
