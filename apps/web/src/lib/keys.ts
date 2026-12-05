/**
 * The user's device key. Mandates, approvals, revocations and dispute decisions are signed here,
 * in the browser, with ECDSA P-256 (WebCrypto). The services only ever see the public key.
 * Demo tradeoff: the private key is a JWK in localStorage. Production: non-extractable key in
 * IndexedDB, or a passkey / secure enclave, so it can't be exfiltrated by script.
 */
const STORE = "ndoba.deviceKey.v1";

export function canonical(value: unknown): string {
  const sortDeep = (v: any): any =>
    Array.isArray(v) ? v.map(sortDeep)
      : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sortDeep(v[k])]))
        : v;
  return JSON.stringify(sortDeep(value));
}

interface Stored { pub: JsonWebKey; priv: JsonWebKey; createdAt: string }
let pending: Promise<{ pub: JsonWebKey; priv: CryptoKey; createdAt: string }> | null = null;

/** Single in-flight promise so concurrent callers (StrictMode, several components) share one key. */
export function deviceKey() {
  return (pending ??= (async () => {
    const raw = localStorage.getItem(STORE);
    let stored: Stored;
    if (raw) stored = JSON.parse(raw);
    else {
      const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      stored = { pub: await crypto.subtle.exportKey("jwk", kp.publicKey), priv: await crypto.subtle.exportKey("jwk", kp.privateKey), createdAt: new Date().toISOString() };
      localStorage.setItem(STORE, JSON.stringify(stored));
    }
    const priv = await crypto.subtle.importKey("jwk", stored.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    return { pub: stored.pub, priv, createdAt: stored.createdAt };
  })());
}

export async function signPayload(payload: unknown): Promise<string> {
  const k = await deviceKey();
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.priv, new TextEncoder().encode(canonical(payload)));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

export async function fingerprint(): Promise<string> {
  const k = await deviceKey();
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical({ x: k.pub.x, y: k.pub.y })));
  return [...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join(":").toUpperCase();
}

export const newId = (p: string) => `${p}_${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
