import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Check, Fingerprint, X, AlertTriangle } from "lucide-react";
import { api, SVC } from "../lib/api.ts";
import { signPayload } from "../lib/keys.ts";
import { fmtMoney } from "../lib/format.ts";
import { useApp } from "../App.tsx";
import { useToast } from "./toast.tsx";
import { Badge, Button, spring } from "./ui.tsx";

export function ApprovalCard({ a, compact = false }: { a: any; compact?: boolean }) {
  const { refreshApprovals } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<null | "approve" | "reject">(null);
  const [signed, setSigned] = useState<null | "approve" | "reject">(null);
  const cart = a.cart.payload;
  const foreign = cart.total.currency !== "GEL";

  async function decide(decision: "approve" | "reject") {
    setBusy(decision);
    try {
      const userSignature = await signPayload({ approvalId: a.id, decision });
      await new Promise((r) => setTimeout(r, 650)); // let the signing animation breathe
      await api(`${SVC.firewall}/approvals/${a.id}/decide`, { decision, userSignature });
      setSigned(decision);
      toast({ tone: decision === "approve" ? "ok" : "info", title: decision === "approve" ? "დადასტურებულია და ხელმოწერილია" : "უარყოფილია", body: `${cart.merchantName} · ${fmtMoney(cart.total)}` });
      setTimeout(refreshApprovals, 700);
    } catch (e: any) {
      toast({ tone: "err", title: "ვერ მოხერხდა", body: e.message });
    } finally { setBusy(null); }
  }

  return (
    <motion.div layout className="relative overflow-hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold tracking-[0.16em] text-gold-500 uppercase">საჭიროებს თქვენს ხელმოწერას</div>
          <div className="mt-1 truncate text-base font-semibold">{cart.merchantName}</div>
        </div>
        <div className="text-right">
          <div className="num text-2xl font-semibold whitespace-nowrap text-cream">{fmtMoney(cart.total)}</div>
          {foreign && <Badge tone="clay">Solana · უცხოური</Badge>}
        </div>
      </div>
      <ul className="mt-3 space-y-1 text-sm">
        {cart.lines.map((l: any) => (
          <li key={l.productId} className="flex justify-between gap-2 text-cream/85"><span className="truncate">{l.qty}× {l.title}</span><span className="num text-muted">{fmtMoney({ ...l.unitPrice, amount: l.unitPrice.amount * l.qty })}</span></li>
        ))}
      </ul>
      <div className="mt-3 space-y-1.5">
        {a.reasons.map((r: string) => (
          <div key={r} className="flex items-start gap-2 rounded-lg bg-gold-500/8 px-2.5 py-1.5 text-xs text-gold-200 ring-1 ring-gold-500/20 ring-inset"><AlertTriangle size={13} className="mt-0.5 shrink-0 text-gold-400" />{r}</div>
        ))}
      </div>
      {!compact && a.agentNote && <div className="mt-3 rounded-lg bg-white/3 p-2.5 text-xs text-muted italic">აგენტის დასაბუთება: „{a.agentNote}“</div>}
      <div className="mt-4 flex gap-2">
        <Button variant="gold" className="flex-1" disabled={!!busy || !!signed} onClick={() => decide("approve")}>
          {busy === "approve" ? <SigningGlyph /> : <Check size={16} />} დადასტურება
        </Button>
        <Button variant="danger" disabled={!!busy || !!signed} onClick={() => decide("reject")}>
          {busy === "reject" ? <SigningGlyph /> : <X size={16} />} უარყოფა
        </Button>
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[10px] text-faint"><Fingerprint size={11} /> ხელმოწერა ხდება თქვენს მოწყობილობაზე (ECDSA P-256). Firewall ამოწმებს ხელახლა.</div>

      <AnimatePresence>
        {signed && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 grid place-items-center rounded-xl bg-surface/90 backdrop-blur-sm">
            <motion.div initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14 }}
              className={`grid size-20 place-items-center rounded-full ring-4 ${signed === "approve" ? "bg-vine-500/20 text-vine-400 ring-vine-500/40" : "bg-danger/15 text-danger ring-danger/40"}`}>
              {signed === "approve" ? <Check size={40} /> : <X size={40} />}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function SigningGlyph() {
  return (
    <motion.span animate={{ scale: [1, 1.25, 1], opacity: [1, 0.6, 1] }} transition={{ duration: 0.7, repeat: Infinity }} className="inline-flex">
      <Fingerprint size={16} />
    </motion.span>
  );
}

/** Floating sheet that surfaces any pending approval wherever the user is. */
export function ApprovalSheet() {
  const { pending } = useApp();
  const a = pending[0];
  return (
    <AnimatePresence>
      {a && (
        <motion.div
          key={a.id}
          initial={{ opacity: 0, y: 60, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 40, scale: 0.96 }}
          transition={spring}
          className="fixed right-6 bottom-6 z-50 w-[400px]"
        >
          <motion.div
            className="pointer-events-none absolute -inset-[1px] rounded-[1.3rem] bg-gradient-to-br from-gold-400 via-wine-500 to-gold-600 opacity-70 blur-[2px]"
            animate={{ opacity: [0.45, 0.85, 0.45] }} transition={{ duration: 2.4, repeat: Infinity }}
          />
          <div className="card relative bg-raised p-4">
            <ApprovalCard a={a} compact />
            {pending.length > 1 && <div className="mt-2 text-center text-[11px] text-muted">+{pending.length - 1} სხვა მოთხოვნა</div>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
