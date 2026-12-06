import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Ban, Check, Fingerprint, Globe2, PenLine, ShieldCheck } from "lucide-react";
import { api, SVC } from "../lib/api.ts";
import { deviceKey, newId, signPayload } from "../lib/keys.ts";
import { CATEGORIES, gel, timeAgo } from "../lib/format.ts";
import { useApp } from "../App.tsx";
import { useToast } from "../components/toast.tsx";
import { AnimatedNumber, Badge, Borjgali, Button, Empty, Json, PageHeader, Ring, listItem, softSpring } from "../components/ui.tsx";

const PRESETS = [
  { ka: "ყოველდღიური", intent: "ყოველდღიური შესყიდვები: ელექტრონიკა, წიგნები, აქსესუარები", total: 4000, perTx: 2500, approval: 300, cats: ["audio", "wearables", "electronics", "books", "stationery", "outdoor"], foreign: true, days: 7 },
  { ka: "საჩუქრები", intent: "საჩუქრები ოჯახისთვის 300 ლარამდე", total: 300, perTx: 150, approval: 100, cats: ["books", "stationery", "audio"], foreign: false, days: 3 },
  { ka: "სამსახური", intent: "სამუშაო ტექნიკა", total: 3000, perTx: 2500, approval: 500, cats: ["electronics", "audio"], foreign: false, days: 14 },
];

export default function MandatesPage() {
  const { mandates, mandateId, setMandateId, refreshMandates, go } = useApp();
  const toast = useToast();
  const [intent, setIntent] = useState(PRESETS[0].intent);
  const [total, setTotal] = useState(4000);
  const [perTx, setPerTx] = useState(2500);
  const [approval, setApproval] = useState(300);
  const [cats, setCats] = useState<string[]>(PRESETS[0].cats);
  const [foreign, setForeign] = useState(true);
  const [days, setDays] = useState(7);
  const [phase, setPhase] = useState<"idle" | "signing" | "done">("idle");
  const [myX, setMyX] = useState<string>("");
  const [showJson, setShowJson] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  useEffect(() => { deviceKey().then((k) => setMyX(k.pub.x!)); }, []);

  const payloadPreview = { version: "ndoba.mandate.v1", userId: "user_nino", intent, constraints: { maxTotalGel: total * 100, maxPerTxGel: Math.min(perTx, total) * 100, approvalAboveGel: approval * 100, categories: cats, allowForeign: foreign, maxTxCount: 10 }, expiresInDays: days };

  function preset(p: (typeof PRESETS)[number]) { setIntent(p.intent); setTotal(p.total); setPerTx(p.perTx); setApproval(p.approval); setCats(p.cats); setForeign(p.foreign); setDays(p.days); }

  async function sign() {
    setPhase("signing");
    try {
      const k = await deviceKey();
      const payload = {
        id: newId("mdt"), version: "ndoba.mandate.v1", userId: "user_nino", intent,
        constraints: { maxTotalGel: total * 100, maxPerTxGel: Math.min(perTx, total) * 100, approvalAboveGel: approval * 100, categories: cats, allowForeign: foreign, maxTxCount: 10 },
        expiresAt: new Date(Date.now() + days * 86400_000).toISOString(), createdAt: new Date().toISOString(), publicKeyJwk: { kty: k.pub.kty, crv: k.pub.crv, x: k.pub.x, y: k.pub.y },
      };
      const userSignature = await signPayload(payload);
      await new Promise((r) => setTimeout(r, 900));
      const m = await api(`${SVC.firewall}/mandates`, { payload, userSignature });
      setMandateId(m.id);
      refreshMandates();
      setPhase("done");
      toast({ tone: "ok", title: "მანდატი ხელმოწერილია და აქტიურია", body: `${m.id} · ${gel(m.constraints.maxTotalGel)}` });
      setTimeout(() => setPhase("idle"), 1800);
    } catch (e: any) {
      setPhase("idle");
      toast({ tone: "err", title: "Firewall-მა მანდატი არ მიიღო", body: e.message });
    }
  }

  async function revoke(m: any) {
    try {
      const userSignature = await signPayload({ action: "revoke", mandateId: m.id });
      await api(`${SVC.firewall}/mandates/${m.id}/revoke`, { userSignature });
      refreshMandates();
      toast({ tone: "info", title: "მანდატი გაუქმდა", body: "აგენტი ამ მანდატით ვეღარ გადაიხდის." });
    } catch (e: any) { toast({ tone: "err", title: "გაუქმება ვერ მოხერხდა", body: e.message }); }
  }

  return (
    <>
      <PageHeader eyebrow="AP2-style Intent Mandate" title="მანდატები" subtitle="თქვენ წყვეტთ, რა შეუძლია აგენტს: ბიუჯეტი ლარში, კატეგორიები, ვადა. მანდატს ხელს აწერს თქვენი მოწყობილობის გასაღები — Firewall ყოველ გადახდას მის მიხედვით ამოწმებს." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Builder */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={softSpring} className="card relative overflow-hidden p-6">
          <div className="pointer-events-none absolute -top-16 -right-16 text-gold-500/[0.06]"><Borjgali size={260} /></div>
          <div className="mb-5 flex flex-wrap gap-2">
            {PRESETS.map((p) => <button key={p.ka} onClick={() => preset(p)} className="rounded-full px-3 py-1 text-xs text-muted ring-1 ring-line-strong ring-inset hover:bg-white/5 hover:text-cream">{p.ka}</button>)}
          </div>
          <label className="text-xs text-muted">განზრახვა (Intent)</label>
          <input value={intent} onChange={(e) => setIntent(e.target.value)} className="mt-1 mb-5 w-full rounded-xl bg-black/25 px-3.5 py-2.5 text-sm ring-1 ring-line-strong outline-none focus:ring-gold-500/50" />

          <Slider label="ჯამური ბიუჯეტი" value={total} min={50} max={5000} step={50} onChange={setTotal} />
          <Slider label="მაქს. ერთ ტრანზაქციაზე" value={Math.min(perTx, total)} min={10} max={total} step={10} onChange={setPerTx} />
          <Slider label="ადამიანის დადასტურება ზემოთ" value={approval} min={0} max={Math.min(perTx, total)} step={10} onChange={setApproval} accent="wine" />

          <div className="mt-5 mb-2 text-xs text-muted">კატეგორიები</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(CATEGORIES).map(([id, c]) => {
              const on = cats.includes(id);
              return (
                <motion.button key={id} whileTap={{ scale: 0.94 }} onClick={() => setCats(on ? cats.filter((x) => x !== id) : [...cats, id])}
                  className={`rounded-xl px-3 py-1.5 text-xs ring-1 ring-inset transition ${on ? "bg-gold-500/15 text-gold-200 ring-gold-500/40" : "text-muted ring-line-strong hover:text-cream"}`}>
                  {c.emoji} {c.ka}
                </motion.button>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-5">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Toggle on={foreign} set={setForeign} /> <Globe2 size={15} className="text-muted" /> უცხოური მაღაზიები (Solana)
            </label>
            <label className="flex items-center gap-2 text-sm text-muted">ვადა
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg bg-black/30 px-2 py-1 text-cream ring-1 ring-line-strong outline-none">
                {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} დღე</option>)}
              </select>
            </label>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <Button variant="gold" className="relative overflow-hidden px-6 py-3" disabled={phase !== "idle" || !cats.length || !intent.trim()} onClick={sign}>
              <AnimatePresence mode="wait" initial={false}>
                {phase === "idle" && <motion.span key="i" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="flex items-center gap-2"><PenLine size={16} /> ხელმოწერა და გააქტიურება</motion.span>}
                {phase === "signing" && <motion.span key="s" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="flex items-center gap-2"><motion.span animate={{ scale: [1, 1.3, 1] }} transition={{ repeat: Infinity, duration: 0.8 }}><Fingerprint size={16} /></motion.span> ECDSA ხელმოწერა…</motion.span>}
                {phase === "done" && <motion.span key="d" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} className="flex items-center gap-2"><Check size={16} /> აქტიურია</motion.span>}
              </AnimatePresence>
              {phase === "signing" && <span className="shimmer absolute inset-0" />}
            </Button>
            <button onClick={() => setShowJson(!showJson)} className="text-xs text-muted underline-offset-4 hover:text-cream hover:underline">{showJson ? "დამალე" : "ნახე"} payload</button>
          </div>
          <AnimatePresence>
            {phase === "done" && (
              <motion.div className="pointer-events-none absolute inset-0 grid place-items-center bg-ink/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <motion.div
                  initial={{ scale: 2.6, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: -8, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 300, damping: 15 }}
                  className="relative grid size-40 place-items-center rounded-full bg-gradient-to-br from-wine-400 via-wine-700 to-wine-900 text-gold-200 shadow-[0_20px_60px_-10px_var(--color-wine-500),inset_0_-8px_20px_rgba(0,0,0,0.45),inset_0_6px_14px_rgba(255,255,255,0.18)]"
                >
                  <div className="absolute inset-3 rounded-full border-2 border-dashed border-gold-400/40" />
                  <Borjgali size={64} color="var(--color-gold-200)" />
                  <div className="absolute bottom-6 text-[10px] font-semibold tracking-[0.25em] text-gold-200/90">ნდობა</div>
                </motion.div>
                <motion.div className="absolute size-40 rounded-full border-2 border-wine-400" initial={{ scale: 1, opacity: 0.7 }} animate={{ scale: 2.2, opacity: 0 }} transition={{ delay: 0.15, duration: 0.8 }} />
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>{showJson && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mt-3 overflow-hidden"><Json value={payloadPreview} /></motion.div>}</AnimatePresence>
        </motion.div>

        {/* List */}
        <div className="space-y-3">
          {!mandates.some((m) => m.publicKeyJwk?.x === myX) && <Empty title="მანდატი ჯერ არ გაქვთ" hint="შექმენით პირველი — აგენტი მის გარეშე ვერაფერს იყიდის." />}
          <AnimatePresence initial={false}>
            {mandates.filter((m) => showOthers || m.publicKeyJwk?.x === myX).map((m) => {
              const active = m.status === "active" && !m.expired;
              const mine = m.publicKeyJwk?.x === myX;
              const used = (m.usage.spentGel + m.usage.reservedGel) / m.constraints.maxTotalGel;
              const selected = m.id === mandateId;
              return (
                <motion.div key={m.id} layout {...listItem} transition={softSpring}
                  className={`card relative flex gap-4 p-4 transition ${selected ? "ring-1 ring-gold-500/50" : ""} ${active ? "" : "opacity-55"}`}>
                  <Ring value={used} size={66} color={used > 0.85 ? "var(--color-wine-400)" : "var(--color-gold-500)"}>
                    <span className="num font-semibold">{Math.round(used * 100)}%</span>
                  </Ring>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{m.intent}</span>
                      {m.status === "revoked" ? <Badge tone="danger">გაუქმებული</Badge> : m.expired ? <Badge>ვადაგასული</Badge> : <Badge tone="vine">აქტიური</Badge>}
                      {mine ? <Badge tone="gold">ეს მოწყობილობა</Badge> : <Badge>სხვა გასაღები</Badge>}
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px] text-muted">
                      <div>დახარჯული<br /><AnimatedNumber className="text-sm text-cream" value={m.usage.spentGel / 100} format={(n) => `${n.toFixed(0)} ₾`} /></div>
                      <div>დარჩენილი<br /><AnimatedNumber className="text-sm text-cream" value={m.usage.remainingGel / 100} format={(n) => `${n.toFixed(0)} ₾`} /></div>
                      <div>დადასტ. ზემოთ<br /><span className="num text-sm text-cream">{gel(m.constraints.approvalAboveGel)}</span></div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">{m.constraints.categories.map((c: string) => <span key={c} className="text-[13px]" title={CATEGORIES[c]?.ka}>{CATEGORIES[c]?.emoji}</span>)}{m.constraints.allowForeign && <span title="Foreign / Solana">🌍</span>}</div>
                    <div className="mt-1 font-mono text-[10px] text-faint">{m.id} · {timeAgo(m.createdAt)} · sig {m.userSignature.slice(0, 14)}…</div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {active && !selected && <Button variant="outline" className="px-3 py-1.5 text-xs" onClick={() => { setMandateId(m.id); go("agent"); }}><ShieldCheck size={13} /> გამოყენება</Button>}
                    {selected && active && <Badge tone="gold">არჩეული</Badge>}
                    {active && mine && <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => revoke(m)}><Ban size={13} /> გაუქმება</Button>}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
          {mandates.some((m) => m.publicKeyJwk?.x !== myX) && (
            <button onClick={() => setShowOthers(!showOthers)} className="w-full py-2 text-center text-[11px] text-faint hover:text-muted">
              {showOthers ? "დამალე" : "აჩვენე"} სხვა გასაღებით შექმნილი მანდატები ({mandates.filter((m) => m.publicKeyJwk?.x !== myX).length}) — მაგ. სატესტო სკრიპტიდან
            </button>
          )}
        </div>
      </div>
    </>
  );
}

function Slider({ label, value, min, max, step, onChange, accent = "gold" }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; accent?: "gold" | "wine" }) {
  return (
    <div className="mb-4">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-xs text-muted">{label}</span>
        <AnimatedNumber value={value} format={(n) => `${Math.round(n).toLocaleString("en-US")} ₾`} className={`text-lg font-semibold ${accent === "wine" ? "text-wine-300" : "text-gold-200"}`} />
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" style={accent === "wine" ? { accentColor: "var(--color-wine-400)" } : undefined} />
    </div>
  );
}

export function Toggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => set(!on)} className={`relative h-6 w-11 rounded-full transition-colors ${on ? "bg-gold-500" : "bg-white/10"}`}>
      <motion.span layout transition={{ type: "spring", stiffness: 600, damping: 30 }} className={`absolute top-0.5 size-5 rounded-full bg-white shadow ${on ? "right-0.5" : "left-0.5"}`} />
    </button>
  );
}
