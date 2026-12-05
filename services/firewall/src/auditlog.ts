import { Store, sha256, canonical } from "@ndoba/shared";

export interface AuditEntry { seq: number; ts: string; actor: string; type: string; subject?: string; data?: unknown; prevHash: string; hash: string }
const GENESIS = "0".repeat(64);

/** Append-only, hash-chained audit log. Each entry commits to the previous entry's hash, so any edit breaks the chain. */
export class AuditLog {
  private store = new Store("audit", { entries: {} as Record<string, AuditEntry> });
  private listeners = new Set<(e: AuditEntry) => void>();
  private list(): AuditEntry[] { return Object.values(this.store.data.entries).sort((a, b) => a.seq - b.seq); }
  append(ev: { actor: string; type: string; subject?: string; data?: unknown }): AuditEntry {
    const prev = this.list().at(-1);
    const base = { seq: (prev?.seq ?? 0) + 1, ts: new Date().toISOString(), actor: ev.actor, type: ev.type, subject: ev.subject, data: ev.data, prevHash: prev?.hash ?? GENESIS };
    const entry: AuditEntry = { ...base, hash: sha256(canonical(base)) };
    this.store.put("entries", String(entry.seq).padStart(8, "0"), entry);
    this.listeners.forEach((l) => l(entry));
    return entry;
  }
  entries(limit = 500, subject?: string) {
    const all = this.list().filter((e) => !subject || e.subject === subject || JSON.stringify(e.data ?? {}).includes(subject));
    return all.slice(-limit);
  }
  verify() {
    let prevHash = GENESIS;
    for (const e of this.list()) {
      const { hash, ...base } = e;
      if (e.prevHash !== prevHash) return { valid: false, brokenAt: e.seq, reason: "prevHash mismatch" };
      if (sha256(canonical(base)) !== hash) return { valid: false, brokenAt: e.seq, reason: "entry was modified" };
      prevHash = hash;
    }
    return { valid: true, length: this.list().length, head: prevHash };
  }
  onAppend(fn: (e: AuditEntry) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  /** Demo only: tamper with an entry to show the chain catches it. */
  tamper(seq: number) {
    const e = this.list().find((x) => x.seq === seq);
    if (!e) return false;
    e.data = { ...(e.data as object), tampered: true };
    this.store.save();
    return true;
  }
  /** Demo only: undo tamper() so the chain verifies again. */
  restore() {
    let n = 0;
    for (const e of this.list()) if ((e.data as any)?.tampered) { const { tampered, ...rest } = e.data as any; e.data = rest; n++; }
    this.store.save();
    return n;
  }
}
