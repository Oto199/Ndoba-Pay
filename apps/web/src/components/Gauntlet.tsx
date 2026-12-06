import { AnimatePresence, motion } from "framer-motion";
import { fmtMoney } from "../lib/format.ts";

/**
 * The latest payment request running the firewall's gauntlet: each policy check lights up in turn,
 * a scan beam sweeps across, and the verdict is stamped at the end. Re-plays whenever a new decision lands.
 */
export function Gauntlet({ d }: { d?: any }) {
  if (!d) return null;
  const checks: any[] = d.checks;
  const step = 0.06;
  const verdictDelay = checks.length * step + 0.25;
  const tone = d.decision === "ALLOW" ? "var(--color-vine-400)" : d.decision === "DENY" ? "var(--color-danger)" : "var(--color-gold-400)";
  const label = d.decision === "ALLOW" ? "ნებადართულია" : d.decision === "DENY" ? "დაბლოკილია" : "დადასტურებაზე";
  return (
    <AnimatePresence mode="wait">
      <motion.div key={d.decisionId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card relative mb-6 overflow-hidden p-5">
        <motion.div
          className="pointer-events-none absolute inset-y-0 w-40 bg-gradient-to-r from-transparent via-gold-400/15 to-transparent"
          initial={{ left: "-20%" }} animate={{ left: "110%" }} transition={{ duration: verdictDelay, ease: "linear" }}
        />
        <div className="mb-4 flex flex-wrap items-baseline gap-3">
          <div className="text-[11px] font-semibold tracking-[0.18em] text-gold-500 uppercase">ბოლო გადაწყვეტილება</div>
          <div className="text-sm text-cream/90">{d.merchantId} · <span className="num">{fmtMoney(d.total)}</span></div>
          {d.agentNote && <div className="max-w-xl truncate text-[11px] text-faint italic">„{d.agentNote}“</div>}
        </div>
        <div className="flex items-center gap-5">
          <div className="flex flex-1 flex-wrap gap-1.5">
            {checks.map((c, i) => {
              const color = !c.ok ? "var(--color-danger)" : c.severity === "warn" ? "var(--color-gold-400)" : "var(--color-vine-400)";
              return (
                <motion.div key={c.id} title={`${c.label}: ${c.detail}`}
                  initial={{ opacity: 0.25, scale: 0.9, backgroundColor: "rgba(255,255,255,0.03)" }}
                  animate={{ opacity: 1, scale: 1, backgroundColor: `color-mix(in oklab, ${color} ${c.ok ? 10 : 22}%, transparent)` }}
                  transition={{ delay: i * step, duration: 0.25 }}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] ring-1 ring-line ring-inset"
                  style={{ color }}
                >
                  <span>{c.ok ? (c.severity === "warn" ? "!" : "✓") : "✗"}</span>
                  <span className="font-mono text-[10px] text-cream/75">{c.id}</span>
                </motion.div>
              );
            })}
          </div>
          <motion.div
            initial={{ scale: 2.2, opacity: 0, rotate: -14 }} animate={{ scale: 1, opacity: 1, rotate: -6 }}
            transition={{ delay: verdictDelay, type: "spring", stiffness: 260, damping: 14 }}
            className="ka-serif shrink-0 rounded-xl border-2 px-4 py-2 text-lg font-bold tracking-wide"
            style={{ color: tone, borderColor: tone, boxShadow: `0 0 40px -12px ${tone}` }}
          >
            {d.decision}
            <div className="text-center text-[10px] font-normal tracking-normal opacity-80">{label}</div>
          </motion.div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
