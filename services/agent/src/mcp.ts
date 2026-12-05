import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { api, URLS } from "@ndoba/shared";

export interface ShopInfo { id: string; name: string; nameEn: string; foreign: boolean; rail: "tbc" | "solana"; currency: "GEL" | "NUSD"; mcpUrl: string }

const clients = new Map<string, Client>();
let shops: ShopInfo[] | null = null;

/** Discovers merchants via their UCP manifests, then talks to each over MCP. */
export async function discoverShops(): Promise<ShopInfo[]> {
  if (shops) return shops;
  const registry = await api<any[]>(`${URLS.merchants}/registry`);
  shops = await Promise.all(registry.map(async (s) => {
    const manifest = await api(`${URLS.merchants}/shops/${s.id}/.well-known/ucp`);
    return { id: s.id, name: s.name, nameEn: s.nameEn, foreign: s.foreign, rail: s.rail, currency: s.currency, mcpUrl: manifest.transports.mcp };
  }));
  return shops;
}

async function client(shop: ShopInfo) {
  let c = clients.get(shop.id);
  if (!c) {
    c = new Client({ name: "ndoba-shopping-agent", version: "1.0.0" });
    await c.connect(new StreamableHTTPClientTransport(new URL(shop.mcpUrl)));
    clients.set(shop.id, c);
  }
  return c;
}

export async function callShop<T = any>(shopId: string, tool: string, args: Record<string, unknown>): Promise<T> {
  const shop = (await discoverShops()).find((s) => s.id === shopId);
  if (!shop) throw new Error(`Unknown shop ${shopId}`);
  let res: any;
  try { res = await (await client(shop)).callTool({ name: tool, arguments: args }); }
  catch { clients.delete(shop.id); res = await (await client(shop)).callTool({ name: tool, arguments: args }); }
  const text = res.content?.[0]?.text ?? "null";
  const data = JSON.parse(text);
  if (res.isError) throw new Error(data?.error || `MCP ${tool} failed`);
  return data as T;
}
