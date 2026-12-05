import { motion } from "framer-motion";
import { FileSignature, Store, ShieldCheck, Landmark, PackageCheck } from "lucide-react";

type Ev = { type: string; seq: number; [k: string]: any };
type State = "idle" | "active" | "ok" | "warn" | "fail";

const STAGES = [
  { ka: "მანდატი", en: "Mandate", icon: FileSignature },
  { ka: "მაღაზიები", en: "MCP shops", icon: Store },
  { ka: "Firewall", en: "Policy", icon: ShieldCheck },
  { ka: "ბანკი", en: "TBC · Solana", icon: Landmark },
  { ka: "შეკვეთა", en: "Order", icon: PackageCheck },
];

/** Derives the state of each stage of the trust pipeline from the agent's event log (latest attempt wins). */
function derive(events: Ev[]): State[] {
  const st: State[] = ["idle", "idle", "idle", "idle", "idle"];
  const lastUser = events.map((e) => e.type).lastIndexOf("user");
  const run = events.slice(lastUser + 1);
  for (const e of run) {
    if (e.type === "tool_call") {
      if (e.tool === "get_mandate") st[0] = "active";
      if (["search_products", "get_product_details", "create_checkout"].includes(e.tool)) { st[0] = "ok"; st[1] = "active"; st[2] = st[3] = st[4] = "idle"; }
      if (e.tool === "request_payment_authorization") { st[1] = "ok"; st[2] = "active"; }
      if (e.tool === "pay") st[3] = "active";
      if (e.tool === "complete_order") st[4] = "active";
    }
    if (e.type === "tool_result" && e.tool === "get_mandate" && e.ok) st[0] = "ok";
    if (e.type === "firewall") st[2] = e.decision === "ALLOW" ? "ok" : e.decision === "DENY" ? "fail" : "warn";
    if (e.type === "approval") st[2] = e.status === "approved" ? "ok" : e.status === "pending" ? "warn" : "fail";
    if (e.type === "payment") st[3] = e.status === "succeeded" ? "ok" : e.status === "declined" || e.status === "failed" ? "fail" : "active";
    if (e.type === "order") st[4] = "ok";
  }
  return st;
}

const COLOR: Record<State, string> = {
  idle: "var(--color-faint)",
  active: "var(--color-gold-400)",
  ok: "var(--color-vine-400)",
  warn: "var(--color-gold-400)",
  fail: "var(--color-danger)",
};

export function Pipeline({ events, running }: { events: Ev[]; running: boolean }) {
  const st = derive(events);
  const activeIdx = st.findIndex((s) => s === "active");
  return (
    <div className="flex items-center gap-1 px-5 pt-4 pb-3">
      {STAGES.map((s, i) => {
        const Icon = s.icon;
        const c = COLOR[st[i]];
        const lit = st[i] !== "idle";
        return (
          <div key={s.en} className="flex flex-1 items-center gap-1 last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <motion.div
                className="relative grid size-10 place-items-center rounded-xl ring-1"
                animate={{ color: c, backgroundColor: lit ? `color-mix(in oklab, ${c} 14%, transparent)` : "rgba(255,255,255,0.02)", ["--tw-ring-color" as any]: lit ? c : "var(--color-line-strong)" }}
                transition={{ duration: 0.4 }}
              >
                <Icon size={18} />
                {st[i] === "active" && running && (
                  <motion.span className="absolute inset-0 rounded-xl ring-2" style={{ ["--tw-ring-color" as any]: c }} animate={{ scale: [1, 1.35], opacity: [0.8, 0] }} transition={{ duration: 1.1, repeat: Infinity }} />
                )}
                {st[i] === "fail" && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-danger text-[9px] font-bold text-white">✕</motion.span>}
                {st[i] === "ok" && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-vine-500 text-[9px] font-bold text-ink">✓</motion.span>}
              </motion.div>
              <div className="text-center leading-tight">
                <div className="text-[10px]" style={{ color: lit ? "var(--color-cream)" : "var(--color-faint)" }}>{s.ka}</div>
                <div className="text-[9px] text-faint">{s.en}</div>
              </div>
            </div>
            {i < STAGES.length - 1 && (
              <div className="relative mb-6 h-[2px] flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                <motion.div className="absolute inset-y-0 left-0 rounded-full" style={{ background: COLOR[st[i + 1] === "idle" ? st[i] === "ok" ? "active" : "idle" : st[i + 1]] }}
                  animate={{ width: st[i] === "ok" && st[i + 1] !== "idle" ? "100%" : st[i] === "ok" ? "35%" : "0%" }} transition={{ duration: 0.6, ease: "easeOut" }} />
                {running && activeIdx === i + 1 && (
                  <motion.div className="absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-gold-200 shadow-[0_0_10px_var(--color-gold-400)]"
                    animate={{ left: ["0%", "100%"] }} transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }} />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
