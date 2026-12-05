import { api } from "./http.ts";
import { URLS } from "./config.ts";

export interface AuditEvent { actor: string; type: string; subject?: string; data?: Record<string, unknown> }

/** Fire-and-forget append to the firewall's hash-chained audit log. Never throws into business logic. */
export async function audit(ev: AuditEvent) {
  try {
    await api(`${URLS.firewall}/audit`, { body: ev });
  } catch (e) {
    console.warn(`[audit] failed to record ${ev.type}:`, (e as Error).message);
  }
}
