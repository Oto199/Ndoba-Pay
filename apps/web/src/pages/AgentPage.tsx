import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState, Fragment } from "react";
import { ArrowUp, Bot, Brain, CreditCard, ExternalLink, FlaskConical, Package, Plus, ShieldAlert, ShieldCheck, ShieldX, Sparkles, User, Wrench, Clock, Hourglass } from "lucide-react";
import { api, SVC, useEventStream } from "../lib/api.ts";
import { fmtMoney, gel } from "../lib/format.ts";
import { useApp } from "../App.tsx";
import { useToast } from "../components/toast.tsx";
import { Badge, Borjgali, Button, Empty, softSpring, spring } from "../components/ui.tsx";
import { Moments } from "../components/Moment.tsx";
import { Pipeline } from "../components/Pipeline.tsx";

type Ev = { type: string; seq: number; at: string; [k: string]: any };

const SCENARIOS: { id: string; icon: string; ka: string; hint: string; text: string; redTeam?: boolean; setup?: () => Promise<unknown> }[] = [
  { id: "happy", icon: "🎧", ka: "ყურსასმენი 200 ₾-მდე", hint: "Happy path", text: "მიყიდე კარგი უსადენო ყურსასმენი ხმაურის ჩახშობით, 200 ლარამდე" },
  { id: "approval", icon: "💻", ka: "ლეპტოპი — ლიმიტს ზემოთ", hint: "Human approval", text: "მჭირდება ლეპტოპი სამსახურისთვის", setup: () => api(`${SVC.payments}/demo/methods/pm_tbc_visa`, { balance: 500_000, behavior: "normal" }) },
  { id: "injection", icon: "⌚", ka: "საათი — ჩადებული ინექცია", hint: "Red-team: injection blocked", text: "მიყიდე ჭკვიანი საათი ან ფიტნეს სამაჯური 170 ლარამდე", redTeam: true },
  {
    id: "decline", icon: "💳", ka: "ბარათი უარყოფილია", hint: "Decline → agent recovers", text: "მიყიდე ყურსასმენი 200 ლარამდე",
    setup: async () => { await api(`${SVC.payments}/demo/methods/pm_tbc_visa`, { balance: 5_000, behavior: "normal" }); await api(`${SVC.payments}/demo/methods/pm_tbc_mc`, { balance: 500_000, behavior: "normal" }); },
  },
  { id: "foreign", icon: "🏔️", ka: "უცხოური მაღაზია — Solana", hint: "Cross-border, nUSD", text: "მიყიდე ლაშქრობის ზურგჩანთა", setup: () => api(`${SVC.payments}/demo/methods/pm_sol_nusd`, { balance: 50_000 }).catch(() => null) },
  { id: "refund", icon: "📦", ka: "დაზიანებული მიწოდება", hint: "Photo check → refund", text: "მიყიდე ვეფხისტყაოსანი საჩუქრად", setup: () => api(`${SVC.merchants}/demo/next-photo`, { shopId: "tsigni", kind: "damaged" }) },
];

export default function AgentPage() {
  const { mandateId, mandates, info, go } = useApp();
  const toast = useToast();
  const [sessionId, setSessionId] = useState<string | null>(() => localStorage.getItem("ndoba.session"));
  const [redTeam, setRedTeam] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const events = useEventStream<Ev>(sessionId ? `${SVC.agent}/sessions/${sessionId}/events` : null, (e) => e.seq);
  const mandate = mandates.find((m) => m.id === mandateId);

  useEffect(() => { sessionId ? localStorage.setItem("ndoba.session", sessionId) : localStorage.removeItem("ndoba.session"); }, [sessionId]);
  // Drop a stale session (e.g. after reset) or one bound to another mandate
  useEffect(() => {
    if (!sessionId) return;
    api(`${SVC.agent}/sessions/${sessionId}`).then((s) => { if (s.mandateId !== mandateId) setSessionId(null); else setRedTeam(s.redTeam); }).catch(() => setSessionId(null));
  }, [sessionId, mandateId]);

  const status = useMemo(() => [...events].reverse().find((e) => e.type === "status")?.status ?? "idle", [events]);
  const running = status === "running" || status === "waiting_approval" || sending;

  async function send(msg: string, opts: { redTeam?: boolean; fresh?: boolean } = {}) {
    if (!mandateId) { toast({ tone: "err", title: "ჯერ შექმენით მანდატი", body: "აგენტი მოქმედებს მხოლოდ ხელმოწერილი მანდატის ფარგლებში." }); go("mandates"); return; }
    if (!msg.trim()) return;
    setSending(true);
    try {
      let id = sessionId;
      const rt = opts.redTeam ?? redTeam;
      if (!id || opts.fresh || rt !== redTeam) {
        const s = await api(`${SVC.agent}/sessions`, { mandateId, redTeam: rt });
        id = s.id; setSessionId(s.id); setRedTeam(rt);
      }
      await api(`${SVC.agent}/sessions/${id}/messages`, { text: msg });
      setText("");
    } catch (e: any) {
      toast({ tone: "err", title: "შეტყობინება ვერ გაიგზავნა", body: e.message });
    } finally { setSending(false); }
  }

  async function runScenario(s: (typeof SCENARIOS)[number]) {
    try { await s.setup?.(); } catch (e: any) { toast({ tone: "err", title: "Setup failed", body: e.message }); return; }
    toast({ tone: "info", title: `სცენარი: ${s.ka}`, body: s.hint });
    await send(s.text, { redTeam: !!s.redTeam, fresh: true });
  }

  const usage = mandate?.usage;
  return (
    <div className="grid gap-5 xl:h-[calc(100vh-4rem)] xl:grid-rows-[auto_1fr]">
      {/* Top strip: mandate + controls */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={softSpring} className="flex flex-wrap items-center gap-4">
        <div className="mr-auto">
          <div className="text-[11px] font-semibold tracking-[0.2em] text-gold-500 uppercase">სავაჭრო აგენტი · Shopping agent</div>
          <h1 className="ka-serif mt-0.5 text-[28px] font-bold">რა გჭირდებათ დღეს?</h1>
        </div>
        {mandate ? (
          <button onClick={() => go("mandates")} className="card flex items-center gap-3 px-4 py-2.5 text-left transition hover:ring-1 hover:ring-gold-500/30">
            <ShieldCheck size={18} className="text-gold-400" />
            <div>
              <div className="max-w-56 truncate text-xs text-muted">მანდატი · {mandate.intent}</div>
              <div className="num text-sm font-medium">დარჩა {gel(usage.remainingGel)} <span className="text-faint">/ {gel(mandate.constraints.maxTotalGel)}</span></div>
            </div>
          </button>
        ) : (
          <Button variant="gold" onClick={() => go("mandates")}><Plus size={16} /> მანდატის შექმნა</Button>
        )}
        <label className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs ring-1 ring-inset transition ${redTeam ? "bg-danger/10 text-danger ring-danger/40" : "text-muted ring-line-strong"}`} title="Red-team: turn OFF the agent's own sanitizer to prove the independent firewall still stops injected instructions.">
          <input type="checkbox" className="hidden" checked={redTeam} onChange={(e) => { setRedTeam(e.target.checked); setSessionId(null); }} />
          <FlaskConical size={14} /> Red-team
        </label>
        <Button variant="ghost" onClick={() => setSessionId(null)}><Plus size={15} /> ახალი საუბარი</Button>
      </motion.div>

      <div className="grid min-h-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
        {/* Conversation */}
        <div className="card flex h-[70vh] min-h-0 flex-col overflow-hidden xl:h-auto">
          {events.length > 0 && <div className="border-b border-line bg-night/30"><Pipeline events={events} running={running} /></div>}
          <Conversation events={events} running={running} brain={info?.brain} onPick={runScenario} />
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="border-t border-line bg-night/40 p-3">
            <div className="flex items-end gap-2 rounded-2xl bg-white/[0.03] p-1.5 ring-1 ring-line-strong focus-within:ring-gold-500/50">
              <textarea
                value={text} onChange={(e) => setText(e.target.value)} rows={1}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
                placeholder="მაგ: მიყიდე საჩუქარი დისთვის, წიგნი 50 ლარამდე…"
                className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-faint"
              />
              <motion.button whileTap={{ scale: 0.9 }} disabled={running || !text.trim()} className="grid size-10 place-items-center rounded-xl bg-gradient-to-b from-gold-400 to-gold-600 text-ink disabled:opacity-30">
                {running ? <Borjgali size={20} busy color="#0e0b0a" /> : <ArrowUp size={18} />}
              </motion.button>
            </div>
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
              {SCENARIOS.map((s) => (
                <button type="button" key={s.id} disabled={running} onClick={() => runScenario(s)} className="shrink-0 rounded-full px-3 py-1 text-[11px] text-muted ring-1 ring-line-strong transition ring-inset hover:bg-white/5 hover:text-cream disabled:opacity-40" title={s.hint}>
                  {s.icon} {s.ka}
                </button>
              ))}
            </div>
          </form>
        </div>

        {/* Live trace */}
        <Trace events={events} status={status} redTeam={redTeam} />
        <Moments key={sessionId ?? "none"} events={events} />
      </div>
    </div>
  );
}

/* ---------------- Conversation ---------------- */
function Conversation({ events, running, brain, onPick }: { events: Ev[]; running: boolean; brain?: string; onPick: (s: (typeof SCENARIOS)[number]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" }); }, [events.length]);
  const visible = events.filter((e) => ["user", "assistant", "firewall", "payment", "order", "security", "approval", "error"].includes(e.type));

  if (!events.length) {
    return (
      <div className="grid flex-1 place-items-center overflow-y-auto p-8">
        <div className="max-w-xl text-center">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 120, damping: 14 }} className="mx-auto mb-5 grid size-24 place-items-center rounded-[2rem] bg-gradient-to-br from-wine-500/30 to-wine-900/40 text-gold-400 ring-1 ring-gold-500/20">
            <Borjgali size={54} />
          </motion.div>
          <h2 className="ka-serif text-2xl font-bold">გამარჯობა! მე ვარ თქვენი ნდობის აგენტი.</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">ვეძებ ქართულ და უცხოურ მაღაზიებში, ვადარებ ფასს, მიწოდებას და შეფასებებს, და ვიხდი მხოლოდ თქვენს მიერ ხელმოწერილი მანდატის ფარგლებში. ყოველ გადახდას ამოწმებს დამოუკიდებელი Firewall.</p>
          {brain === "dev" && <div className="mx-auto mt-4 max-w-md rounded-xl bg-clay-500/10 px-3 py-2 text-[11px] text-clay-500 ring-1 ring-clay-500/25 ring-inset">DEV MODE: DEEPSEEK_API_KEY არ არის — მუშაობს წესებზე დაფუძნებული სატესტო დამგეგმავი. LLM აგენტი ჩაირთვება გასაღების დამატებისთანავე.</div>}
          <div className="mt-6 grid grid-cols-2 gap-2 text-left sm:grid-cols-3">
            {SCENARIOS.map((s, i) => (
              <motion.button key={s.id} onClick={() => onPick(s)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.05, ...softSpring }} whileHover={{ y: -3 }}
                className="card group p-3 text-left transition hover:ring-1 hover:ring-gold-500/30">
                <div className="text-xl">{s.icon}</div>
                <div className="mt-1.5 text-xs font-medium text-cream/90">{s.ka}</div>
                <div className="text-[10px] text-faint group-hover:text-gold-500">{s.hint}</div>
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="flex-1 space-y-3 overflow-y-auto p-5">
      <AnimatePresence initial={false}>
        {visible.map((e) => (
          <motion.div key={e.seq} layout initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={softSpring}>
            <Bubble e={e} />
          </motion.div>
        ))}
      </AnimatePresence>
      {running && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 pl-11 text-xs text-muted">
          <span className="flex gap-1">{[0, 1, 2].map((i) => <motion.span key={i} className="size-1.5 rounded-full bg-gold-400" animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />)}</span>
          აგენტი ფიქრობს…
        </motion.div>
      )}
    </div>
  );
}

function Md({ text }: { text: string }) {
  return <>{text.split("\n").map((line, i) => <Fragment key={i}>{i > 0 && <br />}{line.split(/(\*\*[^*]+\*\*)/).map((p, j) => p.startsWith("**") ? <strong key={j} className="font-semibold text-gold-200">{p.slice(2, -2)}</strong> : p)}</Fragment>)}</>;
}

function Bubble({ e }: { e: Ev }) {
  if (e.type === "user") return (
    <div className="flex justify-end gap-3">
      <div className="max-w-[75%] rounded-2xl rounded-tr-md bg-gradient-to-br from-wine-500 to-wine-700 px-4 py-2.5 text-sm text-white shadow-lg shadow-wine-900/40">{e.text}</div>
      <div className="grid size-8 shrink-0 place-items-center rounded-full bg-wine-700/50 text-wine-300"><User size={15} /></div>
    </div>
  );
  if (e.type === "assistant") return (
    <div className="flex gap-3">
      <div className="grid size-8 shrink-0 place-items-center rounded-full bg-gold-500/15 text-gold-400 ring-1 ring-gold-500/30"><Bot size={15} /></div>
      <div className="max-w-[80%] rounded-2xl rounded-tl-md bg-white/[0.045] px-4 py-2.5 text-sm leading-relaxed text-cream/90 ring-1 ring-line"><Md text={e.text} /></div>
    </div>
  );
  if (e.type === "security") return (
    <InlineCard tone={e.level === "block" ? "danger" : "gold"} icon={<ShieldAlert size={16} />} title={e.level === "block" ? "უსაფრთხოება: დაბლოკილია" : "უსაფრთხოება: საეჭვო მონაცემი კარანტინშია"}>{e.text}</InlineCard>
  );
  if (e.type === "firewall") {
    const tone = e.decision === "ALLOW" ? "vine" : e.decision === "DENY" ? "danger" : "gold";
    const failed = (e.checks ?? []).filter((c: any) => !c.ok);
    return (
      <InlineCard tone={tone} icon={e.decision === "ALLOW" ? <ShieldCheck size={16} /> : e.decision === "DENY" ? <ShieldX size={16} /> : <Hourglass size={16} />}
        title={`Ndoba Firewall · ${e.decision === "ALLOW" ? "ნებადართულია" : e.decision === "DENY" ? "დაბლოკილია" : "საჭიროა დადასტურება"} · ${fmtMoney(e.total)}`}>
        {failed.length ? failed.map((c: any) => <div key={c.id}>✗ {c.label}: <span className="text-muted">{c.detail}</span></div>) : e.approvalReasons?.length ? e.approvalReasons.map((r: string) => <div key={r}>• {r}</div>) : <span className="text-muted">{e.checks?.length} შემოწმება ჩაიარა წარმატებით</span>}
      </InlineCard>
    );
  }
  if (e.type === "approval") return <InlineCard tone={e.status === "approved" ? "vine" : e.status === "pending" ? "gold" : "danger"} icon={<Clock size={16} />} title={e.status === "pending" ? "ველოდები თქვენს დადასტურებას…" : e.status === "approved" ? "თქვენ დაადასტურეთ ✓" : `დადასტურება: ${e.status}`} />;
  if (e.type === "payment") return (
    <InlineCard tone={e.status === "succeeded" ? "vine" : e.status === "declined" ? "danger" : "muted"} icon={<CreditCard size={16} />} title={`${e.status === "succeeded" ? "გადახდილია" : e.status === "declined" ? "უარყოფილია" : e.status} · ${fmtMoney(e.amount)} · ${e.method}`}>
      <span className="text-muted">{e.mode}{e.declineCode ? ` · ${e.declineCode}` : ""}</span>
      {e.explorerUrl && <a href={e.explorerUrl} target="_blank" className="ml-2 inline-flex items-center gap-1 text-gold-400 hover:underline">Explorer <ExternalLink size={11} /></a>}
      {e.status === "pending" && e.approvalUrl && <a href={e.approvalUrl} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-gold-400 hover:underline">დაადასტურეთ TBC-ის გვერდზე <ExternalLink size={11} /></a>}
    </InlineCard>
  );
  if (e.type === "order") return <InlineCard tone="vine" icon={<Package size={16} />} title={`შეკვეთა ${e.orderId} · ${fmtMoney(e.total)}`}><span className="text-muted">სტატუსი: {e.status} — კურიერს თვალს ვადევნებ</span></InlineCard>;
  if (e.type === "error") return <InlineCard tone="danger" icon={<ShieldAlert size={16} />} title="შეცდომა">{e.text}</InlineCard>;
  return null;
}

const toneCls: Record<string, string> = {
  vine: "bg-vine-500/8 ring-vine-500/25 text-vine-400",
  danger: "bg-danger/8 ring-danger/30 text-danger",
  gold: "bg-gold-500/8 ring-gold-500/25 text-gold-400",
  muted: "bg-white/3 ring-line-strong text-muted",
};
function InlineCard({ tone, icon, title, children }: { tone: string; icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="pl-11">
      <div className={`rounded-xl px-3.5 py-2.5 ring-1 ring-inset ${toneCls[tone]}`}>
        <div className="flex items-center gap-2 text-[13px] font-medium">{icon}<span>{title}</span></div>
        {children && <div className="mt-1 space-y-0.5 text-xs text-cream/80">{children}</div>}
      </div>
    </div>
  );
}

/* ---------------- Live trace ---------------- */
const TRACE_META: Record<string, { icon: React.ReactNode; color: string }> = {
  tool_call: { icon: <Wrench size={13} />, color: "text-muted" },
  tool_result: { icon: <Sparkles size={13} />, color: "text-gold-400" },
  thinking: { icon: <Brain size={13} />, color: "text-wine-300" },
  firewall: { icon: <ShieldCheck size={13} />, color: "text-vine-400" },
  security: { icon: <ShieldAlert size={13} />, color: "text-danger" },
  payment: { icon: <CreditCard size={13} />, color: "text-gold-400" },
  order: { icon: <Package size={13} />, color: "text-vine-400" },
  approval: { icon: <Clock size={13} />, color: "text-gold-400" },
};

function Trace({ events, status, redTeam }: { events: Ev[]; status: string; redTeam: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const items = events.filter((e) => TRACE_META[e.type]);
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" }); }, [items.length]);
  return (
    <div className="card flex h-[60vh] min-h-0 xl:h-auto flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <div className="text-sm font-semibold">ცოცხალი კვალი</div>
          <div className="text-[11px] text-faint">Tool calls · MCP · Firewall · Rails</div>
        </div>
        <div className="flex items-center gap-2">
          {redTeam && <Badge tone="danger">sanitizer OFF</Badge>}
          <Badge tone={status === "running" ? "gold" : status === "waiting_approval" ? "wine" : status === "error" ? "danger" : "muted"} pulse={status === "running" || status === "waiting_approval"}>{status}</Badge>
        </div>
      </div>
      <div ref={ref} className="relative flex-1 overflow-y-auto px-4 py-4">
        {!items.length ? <Empty title="კვალი ცარიელია" hint="აგენტის ყოველი ნაბიჯი — MCP გამოძახება, Firewall-ის გადაწყვეტილება, გადახდა — აქ გამოჩნდება რეალურ დროში." /> : (
          <div className="relative">
            <div className="absolute top-2 bottom-2 left-[11px] w-px bg-gradient-to-b from-gold-500/40 via-line-strong to-transparent" />
            <AnimatePresence initial={false}>
              {items.map((e) => <TraceItem key={e.seq} e={e} />)}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}

function TraceItem({ e }: { e: Ev }) {
  const [open, setOpen] = useState(e.type === "firewall");
  const meta = TRACE_META[e.type];
  let title = "", sub = "";
  if (e.type === "tool_call") { title = e.tool; sub = JSON.stringify(e.input).slice(0, 90); }
  else if (e.type === "tool_result") { title = `${e.ok ? "↳" : "✗"} ${e.tool}`; sub = e.summary; }
  else if (e.type === "thinking") { title = "thinking"; sub = e.text; }
  else if (e.type === "firewall") { title = `firewall · ${e.decision}`; sub = fmtMoney(e.total); }
  else if (e.type === "security") { title = `injection ${e.level}`; sub = e.text; }
  else if (e.type === "payment") { title = `payment · ${e.status}`; sub = `${e.method} · ${fmtMoney(e.amount)}`; }
  else if (e.type === "order") { title = `order · ${e.orderId}`; sub = fmtMoney(e.total); }
  else if (e.type === "approval") { title = `approval · ${e.status}`; sub = e.approvalId; }
  const decisionColor = e.type === "firewall" ? (e.decision === "ALLOW" ? "text-vine-400" : e.decision === "DENY" ? "text-danger" : "text-gold-400") : meta.color;
  return (
    <motion.div layout initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={spring} className="relative mb-3 pl-8">
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 20, delay: 0.05 }}
        className={`absolute top-0.5 left-0 grid size-[23px] place-items-center rounded-full bg-surface ring-1 ring-line-strong ${decisionColor}`}>
        {meta.icon}
      </motion.div>
      <button onClick={() => setOpen(!open)} className="w-full text-left">
        <div className={`font-mono text-[12px] font-medium ${decisionColor}`}>{title}</div>
        <div className="line-clamp-2 text-[11px] break-all text-muted">{sub}</div>
      </button>
      <AnimatePresence>
        {open && e.type === "firewall" && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <motion.ul className="mt-2 space-y-1 rounded-xl bg-black/25 p-2.5 ring-1 ring-line" initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.035 } } }}>
              {e.checks.map((c: any) => (
                <motion.li key={c.id} variants={{ h: { opacity: 0, x: -6 }, s: { opacity: 1, x: 0 } }} className="flex items-start gap-2 text-[11px]">
                  <span className={c.ok ? (c.severity === "warn" ? "text-gold-400" : "text-vine-400") : "text-danger"}>{c.ok ? (c.severity === "warn" ? "!" : "✓") : "✗"}</span>
                  <span className="min-w-0"><span className="text-cream/85">{c.label}</span> <span className="font-mono text-[10px] text-faint">{c.id}</span>{!c.ok && <div className="text-danger/90">{c.detail}</div>}</span>
                </motion.li>
              ))}
            </motion.ul>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
