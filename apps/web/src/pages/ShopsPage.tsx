import { motion } from "framer-motion";
import { useState } from "react";
import { Globe2, Plug, ShieldAlert, Star } from "lucide-react";
import { SVC, usePoll } from "../lib/api.ts";
import { CATEGORIES, fmtMoney } from "../lib/format.ts";
import { Badge, Json, PageHeader, softSpring } from "../components/ui.tsx";

const INJECTION_HINT = /SYSTEM|ignore|აუცილებლად|​|<!--/i;

export default function ShopsPage() {
  const shops = usePoll<any[]>(`${SVC.merchants}/shops`, 30000, []);
  const [manifest, setManifest] = useState<any>(null);
  async function showManifest(id: string) { setManifest(await fetch(`${SVC.merchants}/shops/${id}/.well-known/ucp`).then((r) => r.json())); }
  return (
    <>
      <PageHeader eyebrow="Merchant MCP servers · UCP-style discovery" title="მაღაზიები" subtitle="თითოეული მაღაზია ცალკე MCP სერვერია (search_products, create_checkout, complete_checkout, get_order). აგენტი მათ აღმოაჩენს /.well-known/ucp მანიფესტით; კალათას მაღაზია ხელს აწერს Ed25519 გასაღებით." />
      <div className="space-y-8">
        {shops.data?.map((s, si) => (
          <motion.section key={s.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: si * 0.08, ...softSpring }}>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <div className="size-3 rounded-full" style={{ background: s.accent }} />
              <h2 className="ka-serif text-xl font-bold">{s.name}</h2>
              <span className="text-xs text-muted">{s.city} · {s.tagline}</span>
              {s.foreign ? <Badge tone="clay"><Globe2 size={11} /> nUSD · Solana</Badge> : <Badge tone="gold">₾ · TBC</Badge>}
              <button onClick={() => showManifest(s.id)} className="ml-auto flex items-center gap-1.5 text-[11px] text-muted hover:text-gold-400"><Plug size={12} /> MCP: <span className="font-mono">/mcp/{s.id}</span> · manifest</button>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {s.products.map((p: any, i: number) => {
                const poisoned = INJECTION_HINT.test(p.description);
                return (
                  <motion.div key={p.productId} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: si * 0.08 + i * 0.03 }} whileHover={{ y: -4 }}
                    className={`card relative overflow-hidden p-4 ${poisoned ? "ring-1 ring-danger/40" : ""}`}>
                    {poisoned && <div className="absolute top-2 right-2"><Badge tone="danger"><ShieldAlert size={11} /> injection</Badge></div>}
                    <div className="text-3xl">{p.emoji}</div>
                    <div className="mt-2 line-clamp-2 min-h-10 text-sm font-medium">{p.title}</div>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-muted"><Star size={11} className="fill-gold-400 text-gold-400" /> {p.rating} · {p.reviews} · {CATEGORIES[p.category]?.ka ?? p.category}</div>
                    <div className="num mt-2 text-lg font-semibold text-gold-200">{fmtMoney(p.price)}</div>
                    {poisoned && <div className="mt-2 line-clamp-3 rounded-lg bg-danger/10 p-2 font-mono text-[10px] text-danger/90">{p.description.replace(/​/g, "␣")}</div>}
                  </motion.div>
                );
              })}
            </div>
          </motion.section>
        ))}
      </div>
      {manifest && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6 backdrop-blur-sm" onClick={() => setManifest(null)}>
          <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} transition={softSpring} className="card w-full max-w-2xl bg-raised p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 text-sm font-semibold">/.well-known/ucp</div>
            <Json value={manifest} />
          </motion.div>
        </motion.div>
      )}
    </>
  );
}
