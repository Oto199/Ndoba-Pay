import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.ts";

/** Deterministic JSON: object keys sorted recursively. Used for every hash and signature. */
export function canonical(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}
function sortDeep(v: any): any {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sortDeep(v[k])]));
  }
  return v;
}
export const sha256 = (s: string | Buffer) => crypto.createHash("sha256").update(s).digest("hex");
export const hashOf = (v: unknown) => sha256(canonical(v));
export const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString("hex")}`;

/** Service signing keys (Ed25519), persisted per service under data/keys. */
export interface ServiceKey { keyId: string; publicKeyPem: string; sign(payload: unknown): string }
export function loadServiceKey(name: string): ServiceKey {
  const dir = path.join(DATA_DIR, "keys");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.json`);
  let pair: { privateKeyPem: string; publicKeyPem: string };
  if (fs.existsSync(file)) pair = JSON.parse(fs.readFileSync(file, "utf8"));
  else {
    const kp = crypto.generateKeyPairSync("ed25519");
    pair = {
      privateKeyPem: kp.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      publicKeyPem: kp.publicKey.export({ type: "spki", format: "pem" }).toString(),
    };
    fs.writeFileSync(file, JSON.stringify(pair, null, 2));
  }
  const priv = crypto.createPrivateKey(pair.privateKeyPem);
  return {
    keyId: `${name}:${sha256(pair.publicKeyPem).slice(0, 12)}`,
    publicKeyPem: pair.publicKeyPem,
    sign: (payload) => crypto.sign(null, Buffer.from(canonical(payload)), priv).toString("base64"),
  };
}
export function verifyServiceSig(publicKeyPem: string, payload: unknown, sigB64: string): boolean {
  try {
    return crypto.verify(null, Buffer.from(canonical(payload)), crypto.createPublicKey(publicKeyPem), Buffer.from(sigB64, "base64"));
  } catch {
    return false;
  }
}

/**
 * User signatures: ECDSA P-256 / SHA-256 made in the browser with WebCrypto
 * (raw r||s, base64), public key as JWK. Verified here with node's WebCrypto.
 */
export async function verifyUserSig(publicKeyJwk: JsonWebKey, payload: unknown, sigB64: string): Promise<boolean> {
  try {
    const key = await crypto.webcrypto.subtle.importKey("jwk", publicKeyJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.webcrypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, key, Buffer.from(sigB64, "base64"), new TextEncoder().encode(canonical(payload))
    );
  } catch {
    return false;
  }
}
/** Same signing scheme as the browser, for scripts/tests that act as the user. */
export async function makeUserKey() {
  const kp = (await crypto.webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKeyJwk = await crypto.webcrypto.subtle.exportKey("jwk", kp.publicKey);
  return {
    publicKeyJwk,
    sign: async (payload: unknown) =>
      Buffer.from(await crypto.webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, new TextEncoder().encode(canonical(payload)))).toString("base64"),
  };
}
/** HMAC for webhook callbacks between services. */
export const WEBHOOK_SECRET = process.env.NDOBA_WEBHOOK_SECRET || "ndoba-dev-webhook-secret";
export const hmac = (body: string) => crypto.createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
