import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Camera, FileText, Fingerprint, Gavel, PackageX, ScanEye, Undo2 } from "lucide-react";
import { api, SVC, usePoll } from "../lib/api.ts";
import { signPayload } from "../lib/keys.ts";
import { fmtMoney, short, timeAgo } from "../lib/format.ts";
import { useToast } from "../components/toast.tsx";
import { Badge, Button, Empty, Json, PageHeader, listItem, softSpring } from "../components/ui.tsx";

const STATUS: Record<string, { ka: string; tone: any }> = {
  inspecting: { ka: "მოწმდება…", tone: "gold" },
  closed_ok: { ka: "ყველაფერი რიგზეა", tone: "vine" },
  refunded: { ka: "თანხა დაბრუნდა", tone: "clay" },
  needs_review: { ka: "განხილვაზე", tone: "wine" },
  rejected: { ka: "უარყოფილი", tone: "muted" },
  refund_failed: { ka: "დაბრუნება ვერ მოხერხდა", tone: "danger" },
};

export default function CasesPage() {
  const cases = usePoll<any[]>(`${SVC.post}/cases`, 2000, []);
  const orders = usePoll<any[]>(`${SVC.merchants}/orders`, 4000, []);
  const [sel, setSel] = useState<string | null>(null);
  const list = cases.data ?? [];
  const current = list.find((c) => c.id === sel) ?? list[0];
  return (
    <>
      <PageHeader eyebrow="Post-purchase agent" title="მიწოდება, დაბრუნება და დავები" subtitle="მიწოდებისას კურიერის ფოტოს ამოწმებს ხედვის მოდელი. დაზიანება მცირე თანხაზე → ავტომატური დაბრუნება sandbox-ში. დიდ თანხაზე ან გაურკვევლობისას → დავის პაკეტი მტკიცებულებებით და აუდიტის ჰეშებით, ადამიანის გადასაწყვეტად." />
      <DemoDelivery orders={orders.data ?? []} onDone={cases.refresh} />
      <div className="mt-6 grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-2">
          {!list.length && <Empty title="საქმეები ჯერ არ არის" hint="მიწოდების შემდეგ თითოეული შეკვეთა ავტომატურად შემოწმდება." />}
          <AnimatePresence initial={false}>
            {list.map((c) => {
              const st = STATUS[c.status] ?? { ka: c.status, tone: "muted" };
              return (
                <motion.button key={c.id} layout {...listItem} transition={softSpring} onClick={() => setSel(c.id)}
                  className={`card flex w-full items-center gap-3 p-3 text-left transition ${current?.id === c.id ? "ring-1 ring-gold-500/50" : "hover:ring-1 hover:ring-line-strong"}`}>
                  <img src={c.photoUrl?.replace("http://localhost:4400", SVC.merchants)} className="size-12 rounded-lg bg-black/30 object-cover ring-1 ring-line" alt="" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{c.shopId} · {fmtMoney(c.total)}</div>
                    <div className="truncate font-mono text-[10px] text-faint">{c.orderId} · {timeAgo(c.createdAt)}</div>
                  </div>
                  <Badge tone={st.tone} pulse={c.status === "inspecting" || c.status === "needs_review"}>{st.ka}</Badge>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </div>
        <AnimatePresence mode="wait">
          {current && <motion.div key={current.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={softSpring}><CaseDetail c={current} refresh={cases.refresh} /></motion.div>}
        </AnimatePresence>
      </div>
    </>
  );
}

function CaseDetail({ c, refresh }: { c: any; refresh: () => void }) {
  const toast = useToast();
  const [showPacket, setShowPacket] = useState(false);
  const [busy, setBusy] = useState(false);
  const insp = c.inspection;
  async function decide(decision: "refund" | "reject") {
    setBusy(true);
    try {
      const userSignature = await signPayload({ caseId: c.id, decision });
      await api(`${SVC.post}/cases/${c.id}/decide`, { decision, userSignature, note: decision === "refund" ? "approved after reviewing the evidence packet" : "evidence insufficient" });
      toast({ tone: decision === "refund" ? "ok" : "info", title: decision === "refund" ? "თანხის დაბრუნება დადასტურდა" : "დავა დაიხურა" });
      refresh();
    } catch (e: any) { toast({ tone: "err", title: "ვერ მოხერხდა", body: e.message }); } finally { setBusy(false); }
  }
  return (
    <div className="card overflow-hidden">
      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="relative bg-black/30 p-4">
          <img src={c.photoUrl?.replace("http://localhost:4400", SVC.merchants)} className="aspect-[4/3] w-full rounded-xl bg-black/40 object-contain ring-1 ring-line" alt="delivery evidence" />
          {c.status === "inspecting" && (
            <motion.div className="absolute inset-x-4 h-1 rounded-full bg-gold-400 shadow-[0_0_20px_var(--color-gold-400)]" initial={{ top: "10%" }} animate={{ top: ["10%", "88%", "10%"] }} transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }} />
          )}
          <div className="mt-2 flex items-center gap-1.5 font-mono text-[10px] text-faint"><Camera size={11} /> sha256 {short(c.photoSha256, 20)}</div>
        </div>
        <div className="p-5">
          <div className="flex items-center gap-2 text-xs text-muted"><ScanEye size={14} className="text-gold-400" /> ფოტოს შემოწმება · {insp?.method ?? "…"}</div>
          {insp ? (
            <>
              <div className={`mt-2 text-xl font-semibold ${insp.condition === "ok" ? "text-vine-400" : "text-danger"}`}>{insp.condition === "ok" ? "დაუზიანებელია" : insp.condition === "damaged" ? "დაზიანებულია" : insp.condition === "wrong_item" ? "არასწორი ნივთი" : insp.condition}</div>
              <div className="mt-1 text-sm text-cream/85">{insp.summaryKa}</div>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-[11px] text-muted"><span>სანდოობა</span><span className="num">{Math.round(insp.confidence * 100)}%</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full rounded-full bg-gold-400" initial={{ width: 0 }} animate={{ width: `${insp.confidence * 100}%` }} transition={{ duration: 0.9 }} /></div>
              </div>
              <ul className="mt-3 space-y-1 text-xs text-muted">{insp.observations?.map((o: string) => <li key={o}>• {o}</li>)}</ul>
            </>
          ) : <div className="shimmer mt-3 h-16 rounded-xl" />}

          <div className="hairline my-4" />
          <div className="flex items-center gap-2 text-xs text-muted"><Gavel size={14} className="text-gold-400" /> გადაწყვეტილება</div>
          <div className="mt-1.5 text-sm">
            {c.status === "refunded" && <span className="flex items-center gap-2 text-clay-500"><Undo2 size={15} /> {fmtMoney(c.total)} დაბრუნდა · {c.decision?.by === "policy" ? "ავტომატურად (პოლიტიკა)" : "ადამიანის გადაწყვეტილებით"}</span>}
            {c.status === "closed_ok" && <span className="text-vine-400">მოქმედება არ სჭირდება</span>}
            {c.status === "rejected" && <span className="text-muted">დავა უარყოფილია</span>}
            {c.status === "refund_failed" && <span className="text-danger">{c.refund?.error}</span>}
            {c.status === "needs_review" && (
              <div>
                <div className="text-cream/85">თანხა აჭარბებს ავტო-დაბრუნების ზღვარს (300 ₾) ან სანდოობა დაბალია — საჭიროა თქვენი ხელმოწერა.</div>
                <div className="mt-3 flex gap-2">
                  <Button variant="gold" disabled={busy} onClick={() => decide("refund")}><Fingerprint size={15} /> დაბრუნების დადასტურება</Button>
                  <Button variant="danger" disabled={busy} onClick={() => decide("reject")}>უარყოფა</Button>
                </div>
              </div>
            )}
            {c.decision?.reason && <div className="mt-1 text-[11px] text-faint">{c.decision.reason}</div>}
          </div>
          {c.packet && (
            <button onClick={() => setShowPacket(!showPacket)} className="mt-4 flex items-center gap-2 text-xs text-gold-400 hover:underline"><FileText size={13} /> დავის პაკეტი · {c.packet.packetVersion} · {short(c.packet.packetHash, 12)}</button>
          )}
        </div>
      </div>
      <AnimatePresence>{showPacket && c.packet && <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden border-t border-line p-4"><Json value={c.packet} /></motion.div>}</AnimatePresence>
    </div>
  );
}

function DemoDelivery({ orders, onDone }: { orders: any[]; onDone: () => void }) {
  const toast = useToast();
  const candidates = orders.filter((o) => ["paid", "shipped", "out_for_delivery"].includes(o.status));
  const [orderId, setOrderId] = useState("");
  const pick = orderId || candidates[0]?.orderId || "";
  async function deliver(kind: "ok" | "damaged" | "wrong_item") {
    if (!pick) return;
    try { await api(`${SVC.merchants}/demo/orders/${pick}/deliver`, { kind }); toast({ tone: "info", title: "კურიერმა ჩააბარა", body: `ფოტო: ${kind}` }); setTimeout(onDone, 600); }
    catch (e: any) { toast({ tone: "err", title: "ვერ მოხერხდა", body: e.message }); }
  }
  return (
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <PackageX size={16} className="text-gold-400" />
      <span className="text-sm">კურიერის სიმულაცია</span>
      <select value={pick} onChange={(e) => setOrderId(e.target.value)} className="min-w-64 rounded-lg bg-black/30 px-2 py-1.5 text-xs ring-1 ring-line-strong outline-none">
        {!candidates.length && <option value="">გზაში შეკვეთა არ არის</option>}
        {candidates.map((o) => <option key={o.orderId} value={o.orderId}>{o.orderId} · {o.lines[0]?.title} · {fmtMoney(o.total)}</option>)}
      </select>
      <div className="ml-auto flex gap-2">
        <Button className="px-3 py-1.5 text-xs" disabled={!pick} onClick={() => deliver("ok")}>✓ კარგად</Button>
        <Button className="px-3 py-1.5 text-xs" variant="danger" disabled={!pick} onClick={() => deliver("damaged")}>დაზიანებული</Button>
        <Button className="px-3 py-1.5 text-xs" variant="danger" disabled={!pick} onClick={() => deliver("wrong_item")}>სხვა ნივთი</Button>
      </div>
    </div>
  );
}
