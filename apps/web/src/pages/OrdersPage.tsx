import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { ExternalLink, Webhook, Truck, RotateCcw } from "lucide-react";
import { api, SVC, usePoll } from "../lib/api.ts";
import { clock, fmtMoney, gel, ORDER_STEPS, timeAgo } from "../lib/format.ts";
import { useToast } from "../components/toast.tsx";
import { Badge, Empty, PageHeader, listItem, softSpring } from "../components/ui.tsx";

export default function OrdersPage() {
  const orders = usePoll<any[]>(`${SVC.merchants}/orders`, 2000, []);
  const payments = usePoll<any[]>(`${SVC.payments}/payments`, 2000, []);
  const methods = usePoll<any[]>(`${SVC.payments}/methods`, 3000, []);
  const hooks = usePoll<any[]>(`${SVC.payments}/webhooks`, 3000, []);
  const rails = usePoll<any>(`${SVC.payments}/rails`, 10000);
  return (
    <>
      <PageHeader eyebrow="Payments · TBC TPay & Solana" title="შეკვეთები და გადახდები" subtitle="ლარით გადახდა TBC-ის TPay ინტერფეისით (sandbox ან იგივე ინტერფეისის mock), უცხოური — Solana devnet-ზე ჩვენი nUSD ტოკენით. ყოველი გადახდის მტკიცებულება ერთჯერადია; ბანკის callback-ები და webhooks ხელმოწერილია." />
      <Methods methods={methods.data ?? []} rails={rails.data} refresh={methods.refresh} />
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Truck size={15} className="text-gold-400" /> შეკვეთები</h2>
          <div className="space-y-3">
            {!orders.data?.length && <Empty title="შეკვეთები ჯერ არ არის" />}
            <AnimatePresence initial={false}>
              {orders.data?.slice(0, 20).map((o) => <motion.div key={o.orderId} layout {...listItem} transition={softSpring}><OrderCard o={o} /></motion.div>)}
            </AnimatePresence>
          </div>
        </div>
        <div className="space-y-6">
          <div>
            <h2 className="mb-3 text-sm font-semibold">გადახდები</h2>
            <div className="space-y-2">
              {!payments.data?.length && <Empty title="გადახდები ჯერ არ არის" />}
              {payments.data?.slice(0, 25).map((p) => <PaymentRow key={p.id} p={p} />)}
            </div>
          </div>
          <div className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-semibold"><Webhook size={15} className="text-gold-400" /> Webhook outbox <span className="text-[11px] font-normal text-faint">HMAC-signed · retried with backoff</span></div>
            <div className="max-h-64 divide-y divide-line overflow-y-auto">
              {hooks.data?.slice(0, 30).map((h) => (
                <div key={h.id} className="flex items-center gap-3 px-4 py-2 text-[11px]">
                  <Badge tone={h.status === "delivered" ? "vine" : h.status === "failed" ? "danger" : "gold"}>{h.status}</Badge>
                  <span className="font-mono text-cream/80">{h.body.type ?? h.body.status}</span>
                  <span className="truncate text-faint">{h.url.replace("http://localhost:", ":")}</span>
                  <span className="ml-auto num text-faint">×{h.attempts} · {clock(h.at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Methods({ methods, rails, refresh }: { methods: any[]; rails: any; refresh: () => void }) {
  const toast = useToast();
  async function set(id: string, body: any, msg: string) { await api(`${SVC.payments}/demo/methods/${id}`, body); refresh(); toast({ tone: "info", title: msg }); }
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {methods.map((m, i) => {
        const grad = m.brand === "visa" ? "from-[#2b0f1a] via-wine-700 to-wine-500" : m.brand === "mastercard" ? "from-[#1d1410] via-[#4a2c1a] to-clay-500" : "from-[#0f1420] via-[#2a1f4a] to-[#7b4bd0]";
        return (
          <motion.div key={m.id} initial={{ opacity: 0, rotateX: -25, y: 20 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} transition={{ delay: i * 0.08, ...softSpring }}
            whileHover={{ y: -4, rotateX: 4, rotateY: -4 }} style={{ transformPerspective: 900 }}
            className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${grad} p-5 shadow-2xl ring-1 ring-white/10`}>
            <div className="pointer-events-none absolute -top-10 -right-10 size-40 rounded-full bg-white/10 blur-2xl" />
            <div className="flex items-start justify-between">
              <div className="text-xs tracking-widest text-white/60 uppercase">{m.rail === "tbc" ? "TBC Bank" : "Solana devnet"}</div>
              {m.primary && <Badge tone="gold">მთავარი</Badge>}
            </div>
            <div className="mt-6 font-mono text-lg tracking-widest text-white/90">{m.last4 ? `•••• •••• •••• ${m.last4}` : "nUSD · SPL token"}</div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <div className="text-[10px] text-white/50 uppercase">{m.rail === "tbc" ? "ხელმისაწვდომი (sandbox)" : "wallet"}</div>
                <div className="num text-xl font-semibold text-white">{m.balance !== undefined ? gel(m.balance) : rails?.solana?.balances?.payer !== undefined ? `$${(rails.solana.balances.payer / 100).toFixed(2)}` : "—"}</div>
              </div>
              <div className="text-right text-[10px] text-white/60">{m.brand?.toUpperCase()}<br />{m.rail === "tbc" ? rails?.tbc?.mode : rails?.solana?.mode}</div>
            </div>
            {m.rail === "tbc" && (
              <div className="mt-4 flex gap-1.5">
                <button onClick={() => set(m.id, { behavior: m.behavior === "decline" ? "normal" : "decline" }, m.behavior === "decline" ? "ბარათი აღდგა" : "ბანკი უარყოფს ამ ბარათს (demo)")} className={`rounded-lg px-2 py-1 text-[10px] ring-1 ring-inset ${m.behavior === "decline" ? "bg-danger/30 text-white ring-danger/60" : "bg-black/20 text-white/70 ring-white/15 hover:text-white"}`}>
                  {m.behavior === "decline" ? "✗ უარყოფს" : "უარყოფის სიმულაცია"}
                </button>
                <button onClick={() => set(m.id, { balance: m.id === "pm_tbc_visa" ? 60_000 : 500_000, behavior: "normal" }, "ბალანსი აღდგა")} className="rounded-lg bg-black/20 px-2 py-1 text-[10px] text-white/70 ring-1 ring-white/15 ring-inset hover:text-white"><RotateCcw size={10} className="inline" /> reset</button>
              </div>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

function OrderCard({ o }: { o: any }) {
  const idx = ORDER_STEPS.findIndex((s) => s.id === o.status);
  const refunded = o.status === "refunded" || o.refunded > 0;
  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{o.lines.map((l: any) => `${l.qty}× ${l.title}`).join(", ")}</div>
          <div className="mt-0.5 font-mono text-[10px] text-faint">{o.orderId} · {o.shopId} · {timeAgo(o.createdAt)}</div>
        </div>
        <div className="text-right">
          <div className="num text-sm font-semibold">{fmtMoney(o.total)}</div>
          {refunded && <Badge tone="clay">დაბრუნდა {fmtMoney({ ...o.total, amount: o.refunded })}</Badge>}
        </div>
      </div>
      <div className="mt-4 flex items-center">
        {ORDER_STEPS.map((s, i) => {
          const done = i <= idx || (refunded && o.status === "refunded");
          return (
            <div key={s.id} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center">
                <motion.div className={`size-3 rounded-full ${done ? "bg-gold-400" : "bg-white/10"}`} animate={i === idx && idx < 3 ? { scale: [1, 1.5, 1], boxShadow: ["0 0 0 0 rgba(220,185,116,.6)", "0 0 0 8px rgba(220,185,116,0)", "0 0 0 0 rgba(220,185,116,0)"] } : {}} transition={{ repeat: Infinity, duration: 1.4 }} />
                <span className={`mt-1 text-[10px] ${done ? "text-cream/80" : "text-faint"}`}>{s.ka}</span>
              </div>
              {i < ORDER_STEPS.length - 1 && (
                <div className="mx-1 mb-4 h-[2px] flex-1 overflow-hidden rounded bg-white/10">
                  <motion.div className="h-full bg-gold-400" initial={{ width: 0 }} animate={{ width: i < idx ? "100%" : "0%" }} transition={{ duration: 0.8, ease: "easeOut" }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {o.photo && o.status !== "paid" && idx >= 3 && (
        <div className="mt-3 flex items-center gap-3">
          <img src={o.photo.url.replace("http://localhost:4400", SVC.merchants)} className="h-16 w-24 rounded-lg object-cover ring-1 ring-line" alt="delivery" />
          <div className="text-[11px] text-muted">მიწოდების ფოტო → ავტომატური შემოწმება (Post-purchase)</div>
        </div>
      )}
    </div>
  );
}

function PaymentRow({ p }: { p: any }) {
  const [open, setOpen] = useState(false);
  const tone = p.status === "succeeded" ? "vine" : p.status === "declined" || p.status === "failed" ? "danger" : p.status.includes("refund") ? "clay" : "gold";
  return (
    <div className="card overflow-hidden">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.02]">
        <Badge tone={tone}>{p.status}</Badge>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm">{p.methodLabel}</div>
          <div className="truncate font-mono text-[10px] text-faint">{p.id} · {p.mode} · {p.consumedBy ? `consumed by ${p.consumedBy}` : "not consumed"}</div>
        </div>
        <div className="text-right">
          <div className="num text-sm font-medium">{fmtMoney(p.amount)}</div>
          {p.declineCode && <div className="text-[10px] text-danger">{p.declineCode}</div>}
        </div>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden border-t border-line bg-black/20">
            <ol className="space-y-1 px-4 py-3">
              {p.events.map((e: any, i: number) => (
                <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="flex gap-3 text-[11px]">
                  <span className="num w-16 shrink-0 text-faint">{clock(e.at)}</span>
                  <span className="font-mono text-cream/85">{e.type}</span>
                  <span className="truncate text-muted">{e.detail}</span>
                </motion.li>
              ))}
            </ol>
            {p.explorerUrl && <a href={p.explorerUrl} target="_blank" className="mx-4 mb-3 inline-flex items-center gap-1 text-[11px] text-gold-400 hover:underline">Solana Explorer <ExternalLink size={11} /></a>}
            <div className="px-4 pb-3 font-mono text-[10px] text-faint">auth {p.authId} · provider {p.providerRef}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
