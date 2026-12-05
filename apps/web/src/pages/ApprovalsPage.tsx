import { AnimatePresence, motion } from "framer-motion";
import { BellRing } from "lucide-react";
import { SVC, usePoll } from "../lib/api.ts";
import { fmtMoney, timeAgo } from "../lib/format.ts";
import { useApp } from "../App.tsx";
import { ApprovalCard } from "../components/ApprovalSheet.tsx";
import { Badge, Empty, PageHeader, listItem, softSpring } from "../components/ui.tsx";

export default function ApprovalsPage() {
  const { pending } = useApp();
  const all = usePoll<any[]>(`${SVC.firewall}/approvals`, 2500, []);
  const history = (all.data ?? []).filter((a) => a.status !== "pending").slice(0, 30);
  return (
    <>
      <PageHeader eyebrow="Human-in-the-loop" title="დადასტურებები" subtitle="როცა შესყიდვა მანდატის დადასტურების ზღვარს აჭარბებს, უცხოურ მაღაზიაშია, ან მონაცემი საეჭვოა — Firewall აჩერებს და გეკითხებათ. გადაწყვეტილებას ხელს აწერთ თქვენი მოწყობილობიდან." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><BellRing size={15} className="text-gold-400" /> მოლოდინში {pending.length > 0 && <Badge tone="gold" pulse>{pending.length}</Badge>}</h2>
          <div className="space-y-4">
            {!pending.length && <Empty title="ყველაფერი გადაწყვეტილია" hint="ახალი მოთხოვნა აქ და ეკრანის კუთხეში გამოჩნდება." />}
            <AnimatePresence>
              {pending.map((a) => (
                <motion.div key={a.id} layout {...listItem} transition={softSpring} className="card p-5"><ApprovalCard a={a} /></motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
        <div>
          <h2 className="mb-3 text-sm font-semibold">ისტორია</h2>
          <div className="card divide-y divide-line">
            {!history.length && <div className="p-6 text-center text-xs text-muted">ჯერ ცარიელია</div>}
            {history.map((a, i) => (
              <motion.div key={a.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.02 }} className="flex items-center gap-3 px-4 py-3">
                <div className={`size-2 rounded-full ${a.status === "approved" ? "bg-vine-400" : a.status === "rejected" ? "bg-danger" : "bg-faint"}`} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{a.cart.payload.merchantName} · {a.cart.payload.lines.map((l: any) => l.title).join(", ")}</div>
                  <div className="truncate text-[11px] text-muted">{a.reasons.join(" · ")}</div>
                </div>
                <div className="text-right">
                  <div className="num text-sm">{fmtMoney(a.cart.payload.total)}</div>
                  <div className="text-[10px] text-faint">{a.status} · {timeAgo(a.decidedAt ?? a.createdAt)}</div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
