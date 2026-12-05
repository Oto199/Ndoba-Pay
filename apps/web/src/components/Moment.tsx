import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck, ShieldX, Hourglass, PackageCheck, CreditCard } from "lucide-react";
import { fmtMoney } from "../lib/format.ts";

type Ev = { type: string; seq: number; [k: string]: any };
type M = { key: number; kind: "allow" | "deny" | "approval" | "order" | "declined"; title: string; sub: string };

/**
 * Cinematic overlay for the moments that matter in a demo: the firewall's verdict,
 * a declined card and the completed purchase. Only fires for events that arrive live.
 */
export function Moments({ events }: { events: Ev[] }) {
  const seen = useRef<number>(0);
  const mountedAt = useRef(Date.now());
  const [m, setM] = useState<M | null>(null);
  useEffect(() => {
    // Only live events: skip history replayed by the SSE stream when the page mounts
    const fresh = events.filter((e) => e.seq > (seen.current ?? 0) && Date.parse(e.at) > mountedAt.current - 1000);
    if (!fresh.length) return;
    seen.current = fresh.at(-1)!.seq;
    const e = [...fresh].reverse().find((x) => x.type === "order" || x.type === "firewall" || (x.type === "payment" && x.status === "declined"));
    if (!e) return;
    let next: M;
    if (e.type === "order") next = { key: e.seq, kind: "order", title: "შეძენილია", sub: `${fmtMoney(e.total)} · ${e.orderId}` };
    else if (e.type === "payment") next = { key: e.seq, kind: "declined", title: "ბარათი უარყოფილია", sub: `${e.method} · ${e.declineCode ?? ""}` };
    else if (e.decision === "ALLOW") next = { key: e.seq, kind: "allow", title: "Firewall: ნებადართულია", sub: `${e.checks.length} შემოწმება ✓ · ${fmtMoney(e.total)}` };
    else if (e.decision === "DENY") next = { key: e.seq, kind: "deny", title: "Firewall: დაბლოკილია", sub: e.checks.filter((c: any) => !c.ok).map((c: any) => c.label).join(" · ") };
    else next = { key: e.seq, kind: "approval", title: "საჭიროა თქვენი დადასტურება", sub: e.approvalReasons?.[0] ?? "" };
    setM(next);
    const t = setTimeout(() => setM((cur) => (cur?.key === next.key ? null : cur)), next.kind === "order" ? 2200 : 1500);
    return () => clearTimeout(t);
  }, [events]);

  const color = m?.kind === "allow" || m?.kind === "order" ? "var(--color-vine-400)" : m?.kind === "approval" ? "var(--color-gold-400)" : "var(--color-danger)";
  const Icon = m?.kind === "allow" ? ShieldCheck : m?.kind === "deny" ? ShieldX : m?.kind === "approval" ? Hourglass : m?.kind === "declined" ? CreditCard : PackageCheck;

  return (
    <AnimatePresence>
      {m && (
        <motion.div key={m.key} className="pointer-events-none fixed inset-0 z-40 grid place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.35 } }}>
          <motion.div className="absolute inset-0" style={{ background: `radial-gradient(600px 400px at 50% 50%, color-mix(in oklab, ${color} 22%, transparent), transparent 70%)` }} />
          <div className="relative flex flex-col items-center">
            {/* expanding rings */}
            {[0, 1, 2].map((i) => (
              <motion.div key={i} className="absolute top-1/2 left-1/2 size-28 -translate-x-1/2 -translate-y-[70%] rounded-full border-2" style={{ borderColor: color }}
                initial={{ scale: 0.6, opacity: 0.8 }} animate={{ scale: 3.2, opacity: 0 }} transition={{ duration: 1.3, delay: i * 0.18, ease: "easeOut" }} />
            ))}
            {m.kind === "order" && <Burst color={color} />}
            <motion.div
              className="grid size-28 place-items-center rounded-[2rem] bg-surface/90 ring-2 backdrop-blur"
              style={{ color, boxShadow: `0 0 80px -10px ${color}`, ["--tw-ring-color" as any]: color }}
              initial={{ scale: 0.3, rotate: -25 }}
              animate={m.kind === "deny" || m.kind === "declined" ? { scale: 1, rotate: 0, x: [0, -14, 12, -8, 6, 0] } : { scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 16, x: { delay: 0.25, duration: 0.5 } }}
            >
              <Icon size={58} strokeWidth={1.6} />
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="ka-serif mt-5 text-2xl font-bold" style={{ color }}>{m.title}</motion.div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-1 max-w-md text-center text-sm text-cream/80">{m.sub}</motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Gold-and-wine particle burst (like tossed grape leaves at a supra). */
function Burst({ color }: { color: string }) {
  const parts = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2 + Math.random() * 0.3;
    const d = 140 + Math.random() * 160;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d - 40, r: Math.random() * 360, c: [color, "var(--color-gold-400)", "var(--color-wine-400)", "var(--color-gold-200)"][i % 4], s: 6 + Math.random() * 8 };
  });
  return (
    <div className="absolute top-14 left-1/2">
      {parts.map((p, i) => (
        <motion.span key={i} className="absolute block rounded-[2px]" style={{ width: p.s, height: p.s * 0.6, background: p.c }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.4 }} animate={{ x: p.x, y: [0, p.y, p.y + 120], opacity: [1, 1, 0], rotate: p.r * 3, scale: 1 }}
          transition={{ duration: 1.7, ease: [0.2, 0.8, 0.4, 1], times: [0, 0.55, 1] }} />
      ))}
    </div>
  );
}
