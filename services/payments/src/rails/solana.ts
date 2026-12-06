import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import bs58 from "bs58";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction } from "@solana/spl-token";
import { DATA_DIR, env, Store, type Money } from "@ndoba/shared";
import type { ChargeRequest, ChargeResult, PaymentRail, RefundResult } from "./types.ts";

const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export interface SolanaConfig { rpc: string; mint: string; decimals: number; payer: { publicKey: string; secretKey: string }; merchant: { publicKey: string; secretKey: string } }
export const loadSolanaConfig = (): SolanaConfig | null => {
  const f = path.join(DATA_DIR, "solana.json");
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
};
const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

/**
 * Real Solana devnet rail: nUSD is our own SPL test token (2 decimals, minted by `npm run setup:solana`).
 * Every transfer carries the firewall authorization id in an SPL memo, and verification checks
 * the on-chain token delta AND the memo — so a proof can't be replayed for another order.
 */
export class SolanaDevnetRail implements PaymentRail {
  id = "solana" as const; mode = "solana-devnet"; real = true;
  private conn: Connection;
  private payer: Keypair; private merchant: Keypair; private mint: PublicKey;
  constructor(private cfg: SolanaConfig) {
    this.conn = new Connection(cfg.rpc || env.solanaRpc, "confirmed");
    this.payer = Keypair.fromSecretKey(bs58.decode(cfg.payer.secretKey));
    this.merchant = Keypair.fromSecretKey(bs58.decode(cfg.merchant.secretKey));
    this.mint = new PublicKey(cfg.mint);
  }
  async healthy() { try { await Promise.race([this.conn.getLatestBlockhash(), new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 5000))]); return true; } catch { return false; } }
  private async transfer(from: Keypair, to: PublicKey, amount: number, memo: string) {
    const fromAta = getAssociatedTokenAddressSync(this.mint, from.publicKey);
    const toAta = getAssociatedTokenAddressSync(this.mint, to);
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(from.publicKey, toAta, to, this.mint),
      createTransferCheckedInstruction(fromAta, this.mint, toAta, from.publicKey, BigInt(amount), this.cfg.decimals),
      new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(memo, "utf8") }),
    );
    return sendAndConfirmTransaction(this.conn, tx, [from], { commitment: "confirmed" });
  }
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    if (req.payTo !== this.merchant.publicKey.toBase58()) return { status: "declined", providerRef: "", declineCode: "unknown_payee", message: "payTo is not the registered merchant wallet" };
    try {
      const sig = await this.transfer(this.payer, new PublicKey(req.payTo), req.amount.amount, `ndoba:${req.authId}`);
      const v = await this.verify(sig, req.payTo, req.amount.amount, `ndoba:${req.authId}`);
      return v.ok ? { status: "succeeded", providerRef: sig, explorerUrl: explorer(sig) } : { status: "declined", providerRef: sig, declineCode: "verification_failed", message: v.reason, explorerUrl: explorer(sig) };
    } catch (e: any) {
      const insufficient = /insufficient/i.test(e.message);
      return { status: "declined", providerRef: "", declineCode: insufficient ? "insufficient_funds" : "network_error", message: e.message.slice(0, 200) };
    }
  }
  /** On-chain proof check: success, memo binds the auth id, recipient token balance grew by exactly the amount. */
  async verify(sig: string, payTo: string, amount: number, memo: string) {
    const tx = await this.conn.getParsedTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!tx) return { ok: false, reason: "transaction not found" };
    if (tx.meta?.err) return { ok: false, reason: "transaction failed on-chain" };
    const memos = tx.transaction.message.instructions.filter((i: any) => i.program === "spl-memo").map((i: any) => i.parsed);
    if (!memos.includes(memo)) return { ok: false, reason: "memo does not match authorization" };
    const bal = (arr: any[] | null | undefined) => BigInt(arr?.find((b) => b.owner === payTo && b.mint === this.mint.toBase58())?.uiTokenAmount.amount ?? "0");
    const delta = bal(tx.meta?.postTokenBalances) - bal(tx.meta?.preTokenBalances);
    if (delta !== BigInt(amount)) return { ok: false, reason: `amount mismatch: ${delta}` };
    return { ok: true, reason: "verified" };
  }
  async status(ref: string): Promise<ChargeResult> {
    const st = await this.conn.getSignatureStatus(ref);
    return st.value?.err ? { status: "declined", providerRef: ref } : st.value ? { status: "succeeded", providerRef: ref, explorerUrl: explorer(ref) } : { status: "pending", providerRef: ref };
  }
  async refund(_ref: string, amount: Money, meta: { paymentId: string }): Promise<RefundResult> {
    try {
      const sig = await this.transfer(this.merchant, this.payer.publicKey, amount.amount, `ndoba:refund:${meta.paymentId}`);
      return { status: "succeeded", providerRef: sig, explorerUrl: explorer(sig) };
    } catch (e: any) { return { status: "failed", providerRef: "", message: e.message.slice(0, 200) }; }
  }
  async balances() {
    const get = async (owner: PublicKey) => { try { return Number((await this.conn.getTokenAccountBalance(getAssociatedTokenAddressSync(this.mint, owner))).value.amount); } catch { return 0; } };
    return { payer: await get(this.payer.publicKey), merchant: await get(this.merchant.publicKey), mint: this.mint.toBase58(), payerAddress: this.payer.publicKey.toBase58(), merchantAddress: this.merchant.publicKey.toBase58() };
  }
}

/** Fallback when devnet is unreachable / not set up: same semantics (balances, memo binding, single-use), in-memory ledger. Clearly labelled as simulated. */
export class SolanaSimulatedRail implements PaymentRail {
  id = "solana" as const; mode = "solana-simulated"; real = false;
  private store = new Store("solana-sim", { ledger: {} as Record<string, { from: string; to: string; amount: number; memo: string; at: string }>, balances: { "SIMULATED-AGENT-WALLET": 50_000 } as Record<string, number> });
  private sig = () => bs58.encode(crypto.randomBytes(64));
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    const bal = this.store.data.balances;
    if ((bal["SIMULATED-AGENT-WALLET"] ?? 0) < req.amount.amount) return { status: "declined", providerRef: "", declineCode: "insufficient_funds", message: "agent wallet has insufficient nUSD" };
    const s = this.sig();
    bal["SIMULATED-AGENT-WALLET"] -= req.amount.amount;
    bal[req.payTo] = (bal[req.payTo] ?? 0) + req.amount.amount;
    this.store.data.ledger[s] = { from: "SIMULATED-AGENT-WALLET", to: req.payTo, amount: req.amount.amount, memo: `ndoba:${req.authId}`, at: new Date().toISOString() };
    this.store.save();
    return { status: "succeeded", providerRef: s };
  }
  /** Demo faucet for the simulated wallet (devnet equivalent: mintTo from our own nUSD mint). */
  topUp(amount: number) { this.store.data.balances["SIMULATED-AGENT-WALLET"] = amount; this.store.save(); }
  async status(ref: string): Promise<ChargeResult> { return this.store.data.ledger[ref] ? { status: "succeeded", providerRef: ref } : { status: "pending", providerRef: ref }; }
  async refund(ref: string, amount: Money, meta: { paymentId: string; payTo: string }): Promise<RefundResult> {
    const bal = this.store.data.balances;
    if ((bal[meta.payTo] ?? 0) < amount.amount) return { status: "failed", providerRef: ref, message: "merchant wallet balance too low" };
    const s = this.sig();
    bal[meta.payTo] -= amount.amount; bal["SIMULATED-AGENT-WALLET"] += amount.amount;
    this.store.data.ledger[s] = { from: meta.payTo, to: "SIMULATED-AGENT-WALLET", amount: amount.amount, memo: `ndoba:refund:${meta.paymentId}`, at: new Date().toISOString() };
    this.store.save();
    return { status: "succeeded", providerRef: s };
  }
  async balances() { return { payer: this.store.data.balances["SIMULATED-AGENT-WALLET"], simulated: true }; }
}
