/**
 * One-time Solana devnet setup: two throwaway devnet wallets (agent payer + foreign merchant),
 * SOL airdrop for fees, and our own SPL test token "nUSD" (2 decimals) minted to the agent wallet.
 * Devnet only — these keys hold no real value. Writes data/solana.json.
 */
import fs from "node:fs";
import path from "node:path";
import bs58 from "bs58";
import { Connection, Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { DATA_DIR, env } from "@ndoba/shared";

const file = path.join(DATA_DIR, "solana.json");
const conn = new Connection(env.solanaRpc, "confirmed");
const existing = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
const payer = existing ? Keypair.fromSecretKey(bs58.decode(existing.payer.secretKey)) : Keypair.generate();
const merchant = existing ? Keypair.fromSecretKey(bs58.decode(existing.merchant.secretKey)) : Keypair.generate();
const save = (extra: object) => fs.writeFileSync(file, JSON.stringify({
  rpc: env.solanaRpc, decimals: 2, ...existing, ...extra,
  payer: { publicKey: payer.publicKey.toBase58(), secretKey: bs58.encode(payer.secretKey) },
  merchant: { publicKey: merchant.publicKey.toBase58(), secretKey: bs58.encode(merchant.secretKey) },
}, null, 2));

async function airdrop(kp: Keypair, sol: number) {
  for (let i = 0; i < 4; i++) {
    try {
      const sig = await conn.requestAirdrop(kp.publicKey, sol * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
      return true;
    } catch (e: any) { console.log(`  airdrop attempt ${i + 1} failed: ${e.message.slice(0, 120)}`); await new Promise((r) => setTimeout(r, 3000 * (i + 1))); }
  }
  return false;
}

console.log(`RPC ${env.solanaRpc}\nagent wallet    ${payer.publicKey.toBase58()}\nmerchant wallet ${merchant.publicKey.toBase58()}`);
save({});
const bal = await conn.getBalance(payer.publicKey);
if (bal < 0.2 * LAMPORTS_PER_SOL) {
  console.log("Requesting devnet SOL airdrop for fees…");
  if (!(await airdrop(payer, 1))) {
    console.log(`\nAirdrop failed (devnet faucet is rate-limited). Fund ${payer.publicKey.toBase58()} with ~1 devnet SOL at https://faucet.solana.com and re-run. Payments use the simulated ledger meanwhile.`);
    process.exit(2);
  }
}
if ((await conn.getBalance(merchant.publicKey)) < 0.05 * LAMPORTS_PER_SOL) {
  await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: merchant.publicKey, lamports: 0.1 * LAMPORTS_PER_SOL })), [payer]);
  console.log("Sent 0.1 SOL to merchant wallet for refund fees");
}
let mint = existing?.mint;
if (!mint) {
  mint = (await createMint(conn, payer, payer.publicKey, null, 2)).toBase58();
  console.log(`Created nUSD mint ${mint}`);
  save({ mint });
}
const { PublicKey } = await import("@solana/web3.js");
const ata = await getOrCreateAssociatedTokenAccount(conn, payer, new PublicKey(mint), payer.publicKey);
if (Number(ata.amount) < 100_000) {
  await mintTo(conn, payer, new PublicKey(mint), ata.address, payer, 1_000_000);
  console.log("Minted 10,000.00 nUSD to the agent wallet");
}
await getOrCreateAssociatedTokenAccount(conn, payer, new PublicKey(mint), merchant.publicKey);
save({ mint });
console.log(`\nDone. Explorer: https://explorer.solana.com/address/${mint}?cluster=devnet`);
