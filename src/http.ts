/**
 * Hosted (remote) OpenWeb Ninja MCP server: the Streamable HTTP transport, stateless.
 *
 * One function, `handleHttpRequest`, takes a Web-standard Request and returns a Response, so
 * the same code runs behind AWS Lambda (src/lambda.ts) and a plain Node HTTP server
 * (src/http-local.ts). Every request builds a fresh MCP server bound to the caller's own
 * OpenWeb Ninja API key, so tool calls bill that key exactly as a direct API call would.
 *
 * Accepted key forms, first match wins:
 *   1. `x-api-key: <key>` header
 *   2. `Authorization: Bearer <key>` header
 *   3. key in the path: `/<key>/mcp` (for clients that cannot set headers, e.g. claude.ai connectors)
 *   4. `?api_key=<key>` query parameter on `/mcp`
 *
 * Responses are JSON (no SSE): each POST is answered when its tool calls finish. GET (the
 * optional server-to-client SSE stream) and DELETE (session end) answer 405, as the spec
 * allows for a server without sessions.
 */
import { createHash } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createServer, SERVER_VERSION } from "./server.js";

export const MAX_BODY_BYTES = 1024 * 1024;
const DOCS_URL = "https://github.com/OpenWeb-Ninja/openwebninja-mcp#hosted-server-remote";
const KEY_RE = /^[A-Za-z0-9._~-]{8,256}$/;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, x-api-key, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
  "Access-Control-Max-Age": "86400",
};

export type KeySource = "x-api-key" | "bearer" | "path" | "query";

export interface McpRoute {
  /** Key carried in the path (`/<key>/mcp`), if any. Not yet validated. */
  pathKey?: string;
}

/**
 * Match the MCP endpoint paths: `/mcp` and `/<key>/mcp` (a trailing slash is tolerated).
 * Returns null for any other path.
 */
export function matchMcpRoute(pathname: string): McpRoute | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "mcp") return {};
  if (parts.length === 2 && parts[1] === "mcp") {
    let pathKey: string;
    try {
      pathKey = decodeURIComponent(parts[0]);
    } catch {
      pathKey = parts[0];
    }
    return { pathKey };
  }
  return null;
}

/** Pull the caller's API key out of the request. Returns null when there is none, or it is malformed. */
export function extractApiKey(
  headers: Headers,
  url: URL,
  route: McpRoute
): { key: string; source: KeySource } | null {
  const candidates: Array<[KeySource, string | null | undefined]> = [
    ["x-api-key", headers.get("x-api-key")],
    ["bearer", bearerToken(headers.get("authorization"))],
    ["path", route.pathKey],
    ["query", url.searchParams.get("api_key")],
  ];
  for (const [source, raw] of candidates) {
    const key = raw?.trim();
    if (key) return KEY_RE.test(key) ? { key, source } : null;
  }
  return null;
}

function bearerToken(value: string | null): string | undefined {
  const m = value?.match(/^\s*Bearer\s+(\S+)\s*$/i);
  return m?.[1];
}

/** A short, non-reversible fingerprint of a key, so logs can correlate calls without holding the key. */
export function keyFingerprint(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 12);
}

/** The request path as it may be logged: a key in the path is replaced, and the query string dropped. */
export function redactedPath(pathname: string): string {
  const route = matchMcpRoute(pathname);
  if (route?.pathKey !== undefined) return "/<key>/mcp";
  return pathname.length > 64 ? pathname.slice(0, 64) + "..." : pathname;
}

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS, ...extra },
  });
}

function rpcError(status: number, code: number, message: string, extra: Record<string, string> = {}): Response {
  return json(status, { jsonrpc: "2.0", error: { code, message }, id: null }, extra);
}

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

const UNAUTHORIZED_MESSAGE =
  "Missing or invalid OpenWeb Ninja API key. Send it as the x-api-key header, as " +
  '"Authorization: Bearer <key>", or in the URL: https://mcp.openwebninja.com/<key>/mcp. ' +
  "Get a key at https://app.openwebninja.com";

export interface RequestLog {
  method: string;
  path: string;
  status: number;
  ms: number;
  keySource?: KeySource;
  keyFp?: string;
  rpc?: string[];
  tools?: string[];
  error?: string;
}

export interface HandleOptions {
  /** Receives one line per request. Never contains the key; the path is redacted. */
  log?: (entry: RequestLog) => void;
}

export async function handleHttpRequest(req: Request, opts: HandleOptions = {}): Promise<Response> {
  const started = Date.now();
  const url = new URL(req.url);
  const entry: RequestLog = { method: req.method, path: redactedPath(url.pathname), status: 0, ms: 0 };
  let res: Response;
  try {
    res = await route(req, url, entry);
  } catch (e) {
    // Long tokens are masked in case an error message ever echoes a key.
    const msg = `${(e as Error)?.name || "Error"}: ${(e as Error)?.message || e}`;
    entry.error = msg.replace(/[A-Za-z0-9._~-]{20,}/g, "<redacted>").slice(0, 200);
    res = rpcError(500, -32603, "Internal server error");
  }
  entry.status = res.status;
  entry.ms = Date.now() - started;
  opts.log?.(entry);
  return res;
}

async function route(req: Request, url: URL, entry: RequestLog): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

  const mcp = matchMcpRoute(url.pathname);
  if (!mcp) {
    if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      return json(200, {
        name: "OpenWeb Ninja MCP server",
        version: SERVER_VERSION,
        endpoint: "https://mcp.openwebninja.com/mcp",
        transport: "streamable-http",
        auth: "OpenWeb Ninja API key: x-api-key header, Authorization: Bearer <key>, or https://mcp.openwebninja.com/<key>/mcp",
        docs: DOCS_URL,
      });
    }
    return json(404, { error: "Not found. The MCP endpoint is /mcp.", docs: DOCS_URL });
  }

  const auth = extractApiKey(req.headers, url, mcp);
  if (!auth) {
    return rpcError(401, -32001, UNAUTHORIZED_MESSAGE, {
      "WWW-Authenticate": 'Bearer realm="OpenWeb Ninja", error="invalid_token"',
    });
  }
  entry.keySource = auth.source;
  entry.keyFp = keyFingerprint(auth.key);

  if (req.method !== "POST") {
    // No sessions and no server-initiated messages: there is no SSE stream to open or session to end.
    return rpcError(405, -32000, "Method not allowed. This server is stateless: send JSON-RPC messages with POST.", {
      Allow: "POST, OPTIONS",
    });
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return rpcError(413, -32600, "Request body too large.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return rpcError(400, -32700, "Parse error: invalid JSON.");
  }
  describeRpc(body, entry);

  // Every response here is JSON, so a client that lists only application/json (or nothing) is
  // served too; the SDK transport itself insists on both types being listed.
  const headers = new Headers(req.headers);
  const accept = headers.get("accept") || "";
  if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
    headers.set("accept", "application/json, text/event-stream");
  }
  // The body was parsed above and is handed over as parsedBody.
  if (!headers.get("content-type")) headers.set("content-type", "application/json");
  headers.delete("content-length");
  const forward = new Request(req.url, { method: "POST", headers });

  const server = createServer({ getApiKey: () => auth.key });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    const res = await transport.handleRequest(forward, { parsedBody: body });
    // Read the body before the transport closes, then hand back a plain buffered response.
    const text = res.status === 202 || res.body === null ? null : await res.text();
    return withCors(new Response(text, { status: res.status, headers: res.headers }));
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

/** Record the JSON-RPC methods and tool names of a request for the log (never the arguments). */
function describeRpc(body: unknown, entry: RequestLog) {
  const msgs = Array.isArray(body) ? body : [body];
  const rpc: string[] = [];
  const tools: string[] = [];
  for (const m of msgs.slice(0, 20)) {
    if (!m || typeof m !== "object") continue;
    const method = (m as any).method;
    if (typeof method === "string") rpc.push(method.slice(0, 64));
    if (method === "tools/call") {
      const name = (m as any).params?.name;
      const op = (m as any).params?.arguments?.operation;
      if (typeof name === "string") tools.push(`${name.slice(0, 64)}${typeof op === "string" ? "." + op.slice(0, 64) : ""}`);
    }
  }
  if (rpc.length) entry.rpc = rpc;
  if (tools.length) entry.tools = tools;
}
