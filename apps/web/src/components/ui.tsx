import { animate, motion, useMotionValue, useTransform, type HTMLMotionProps } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";

export const spring = { type: "spring", stiffness: 380, damping: 30 } as const;
export const softSpring = { type: "spring", stiffness: 160, damping: 22 } as const;

/** Seven-armed Georgian sun-wheel ornament. Spins slowly; speeds up while `busy`. */
export function Borjgali({ size = 40, busy = false, className = "", color = "currentColor" }: { size?: number; busy?: boolean; className?: string; color?: string }) {
  const arms = Array.from({ length: 7 }, (_, i) => i * (360 / 7));
  return (
    <motion.svg
      width={size} height={size} viewBox="-30 -30 60 60" className={className}
      animate={{ rotate: 360 }}
      transition={{ duration: busy ? 2.4 : 40, repeat: Infinity, ease: "linear" }}
    >
      <g fill="none" stroke={color} strokeWidth={3.2} strokeLinecap="round">
        {arms.map((a, i) => (
          <motion.path
            key={a} d="M0 0 C 5 -11, 18 -14, 24 -6" transform={`rotate(${a})`}
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ delay: i * 0.07, duration: 0.8, ease: "easeOut" }}
          />
        ))}
      </g>
      <circle r={3} fill={color} />
    </motion.svg>
  );
}

/** Thin repeating ornament band (inspired by carved Georgian stone borders). */
export function OrnamentBand({ className = "" }: { className?: string }) {
  return (
    <svg className={className} height="10" width="100%" preserveAspectRatio="none">
      <defs>
        <pattern id="orn" width="20" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 5 Q5 0 10 5 T20 5" fill="none" stroke="currentColor" strokeWidth="1" />
          <circle cx="10" cy="5" r="1.2" fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="10" fill="url(#orn)" />
    </svg>
  );
}

export function AnimatedNumber({ value, format = (n) => Math.round(n).toLocaleString("en-US"), className = "" }: { value: number; format?: (n: number) => string; className?: string }) {
  const mv = useMotionValue(value);
  const [text, setText] = useState(format(value));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setText(format(v)) });
    return () => c.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span className={`num ${className}`}>{text}</span>;
}

export function Ring({ value, size = 64, stroke = 6, color = "var(--color-gold-500)", children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const mv = useMotionValue(0);
  const dash = useTransform(mv, (v) => `${c * v} ${c}`);
  useEffect(() => { const a = animate(mv, Math.min(1, Math.max(0, value)), { duration: 1.1, ease: [0.16, 1, 0.3, 1] }); return () => a.stop(); }, [value, mv]);
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-line-strong)" strokeWidth={stroke} fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" style={{ strokeDasharray: dash }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-xs">{children}</div>
    </div>
  );
}

type Tone = "gold" | "wine" | "vine" | "danger" | "muted" | "clay";
const TONES: Record<Tone, string> = {
  gold: "bg-gold-500/12 text-gold-400 ring-gold-500/30",
  wine: "bg-wine-500/15 text-wine-300 ring-wine-400/30",
  vine: "bg-vine-500/12 text-vine-400 ring-vine-500/30",
  danger: "bg-danger/12 text-danger ring-danger/30",
  muted: "bg-white/5 text-muted ring-white/10",
  clay: "bg-clay-500/12 text-clay-500 ring-clay-500/30",
};
export function Badge({ tone = "muted", children, pulse, className = "" }: { tone?: Tone; children: ReactNode; pulse?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONES[tone]} ${className}`}>
      {pulse && <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" /><span className="relative inline-flex size-1.5 rounded-full bg-current" /></span>}
      {children}
    </span>
  );
}

type BtnVariant = "gold" | "wine" | "ghost" | "outline" | "danger";
const BTN: Record<BtnVariant, string> = {
  gold: "bg-gradient-to-b from-gold-400 to-gold-600 text-ink shadow-[0_8px_24px_-10px_var(--color-gold-500)] hover:brightness-110",
  wine: "bg-gradient-to-b from-wine-400 to-wine-700 text-white shadow-[0_8px_24px_-10px_var(--color-wine-500)] hover:brightness-110",
  ghost: "text-muted hover:text-cream hover:bg-white/5",
  outline: "ring-1 ring-inset ring-line-strong text-cream hover:bg-white/5",
  danger: "ring-1 ring-inset ring-danger/40 text-danger hover:bg-danger/10",
};
export function Button({ variant = "outline", className = "", children, ...rest }: HTMLMotionProps<"button"> & { variant?: BtnVariant }) {
  return (
    <motion.button
      whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }} transition={spring}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-[filter,background-color,color] disabled:opacity-40 ${BTN[variant]} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

export function PageHeader({ eyebrow, title, subtitle, right }: { eyebrow: string; title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={softSpring} className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-500">{eyebrow}</div>
        <h1 className="ka-serif text-3xl font-bold tracking-tight text-cream">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </motion.div>
  );
}

export function Empty({ icon, title, hint }: { icon?: ReactNode; title: string; hint?: string }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid place-items-center gap-2 rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center">
      <div className="text-gold-500/70">{icon ?? <Borjgali size={34} />}</div>
      <div className="text-sm font-medium text-cream/80">{title}</div>
      {hint && <div className="max-w-sm text-xs text-muted">{hint}</div>}
    </motion.div>
  );
}

export const listItem = {
  initial: { opacity: 0, y: 12, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, scale: 0.96, transition: { duration: 0.15 } },
};

export function Json({ value }: { value: unknown }) {
  return <pre className="max-h-72 overflow-auto rounded-xl bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-muted ring-1 ring-line">{JSON.stringify(value, null, 2)}</pre>;
}
