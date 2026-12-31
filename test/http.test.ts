/**
 * Unit tests for the hosted (Streamable HTTP) entry: routing, API-key parsing, 401/405,
 * per-request key isolation, log redaction, and the Lambda event adapter.
 * No network: global fetch is stubbed, so upstream calls are captured, not sent.
 * Run: npm run test:http
 */
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import manifest from "../src/generated/manifest.js";
import {
  extractApiKey,
  handleHttpRequest,
  keyFingerprint,
  matchMcpRoute,
  redactedPath,
  type RequestLog,
} from "../src/http.js";
import { eventToRequest, handler } from "../src/lambda.js";

const EXPECTED_TOOLS = manifest.apis.length; // one per API
const KEY_A = "ak_test_key_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY_B = "ak_test_key_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const ENV_KEY = "ak_env_key_must_never_be_used_by_hosted_mode_xx";
const BASE = "https://mcp.openwebninja.com";
const ACCEPT = "application/json, text/event-stream";

const INIT = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "unit", version: "1.0.0" } },
};
const LIST = { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} };
const callJsearch = (id: number) => ({
  jsonrpc: "2.0",
  id,
  method: "tools/call",
  params: { name: "jsearch", arguments: { operation: "search_v2", args: { query: "nurse in chicago" } } },
});

// --- fetch stub: records every upstream call and answers with an OWN-style envelope ---
const realFetch = globalThis.fetch;
let upstream: Array<{ url: string; key: string | null; ua: string | null }> = [];
beforeEach(() => {
  upstream = [];
  process.env.OPENWEBNINJA_API_KEY = ENV_KEY;
  globalThis.fetch = (async (input: any, init?: any) => {
    const h = new Headers(init?.headers);
    upstream.push({ url: String(input), key: h.get("x-api-key"), ua: h.get("user-agent") });
    await new Promise((r) => setTimeout(r, 5));
    return new Response(JSON.stringify({ status: "OK", request_id: "req-1", data: [{ echoed_key: h.get("x-api-key") }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.OPENWEBNINJA_API_KEY;
  delete process.env.OPENWEBNINJA_SELF_SUBSCRIBE;
});

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: ACCEPT, ...headers },
    body: JSON.stringify(body),
  });
}

async function run(req: Request) {
  const logs: RequestLog[] = [];
  const res = await handleHttpRequest(req, { log: (e) => logs.push(e) });
  const text = await res.text();
  return { res, text, json: text ? JSON.parse(text) : undefined, logs };
}

// --- routing and key parsing ---

test("matchMcpRoute: /mcp and /<key>/mcp only", () => {
  assert.deepEqual(matchMcpRoute("/mcp"), {});
  assert.deepEqual(matchMcpRoute("/mcp/"), {});
  assert.deepEqual(matchMcpRoute(`/${KEY_A}/mcp`), { pathKey: KEY_A });
  assert.equal(matchMcpRoute("/"), null);
  assert.equal(matchMcpRoute("/sse"), null);
  assert.equal(matchMcpRoute("/a/b/mcp"), null);
  assert.equal(matchMcpRoute("/.well-known/oauth-protected-resource"), null);
});

test("extractApiKey: each form, and precedence x-api-key > bearer > path > query", () => {
  const url = (q = "") => new URL(BASE + "/mcp" + q);
  const h = (o: Record<string, string>) => new Headers(o);
  assert.deepEqual(extractApiKey(h({ "x-api-key": KEY_A }), url(), {}), { key: KEY_A, source: "x-api-key" });
  assert.deepEqual(extractApiKey(h({ authorization: `Bearer ${KEY_A}` }), url(), {}), { key: KEY_A, source: "bearer" });
  assert.deepEqual(extractApiKey(h({ authorization: `bearer  ${KEY_A} ` }), url(), {}), { key: KEY_A, source: "bearer" });
  assert.deepEqual(extractApiKey(h({}), url(), { pathKey: KEY_A }), { key: KEY_A, source: "path" });
  assert.deepEqual(extractApiKey(h({}), url(`?api_key=${KEY_A}`), {}), { key: KEY_A, source: "query" });
  assert.deepEqual(
    extractApiKey(h({ "x-api-key": KEY_A, authorization: `Bearer ${KEY_B}` }), url(`?api_key=${KEY_B}`), { pathKey: KEY_B }),
    { key: KEY_A, source: "x-api-key" }
  );
  assert.deepEqual(extractApiKey(h({ authorization: `Bearer ${KEY_B}` }), url(), { pathKey: KEY_A }), {
    key: KEY_B,
    source: "bearer",
  });
});

test("extractApiKey: none, Basic auth, or malformed -> null", () => {
  const url = new URL(BASE + "/mcp");
  assert.equal(extractApiKey(new Headers(), url, {}), null);
  assert.equal(extractApiKey(new Headers({ authorization: "Basic dXNlcjpwYXNz" }), url, {}), null);
  assert.equal(extractApiKey(new Headers({ "x-api-key": "short" }), url, {}), null);
  assert.equal(extractApiKey(new Headers({ "x-api-key": "has spaces in the key value" }), url, {}), null);
  assert.equal(extractApiKey(new Headers(), url, { pathKey: "<script>alert(1)</script>" }), null);
});

test("redactedPath hides a key in the path", () => {
  assert.equal(redactedPath(`/${KEY_A}/mcp`), "/<key>/mcp");
  assert.equal(redactedPath("/mcp"), "/mcp");
  assert.ok(!keyFingerprint(KEY_A).includes(KEY_A.slice(3, 15)));
  assert.equal(keyFingerprint(KEY_A).length, 12);
});

// --- HTTP behaviour ---

test("no key -> 401 with a JSON-RPC error and a Bearer challenge; nothing sent upstream", async () => {
  const { res, json, logs } = await run(post("/mcp", INIT));
  assert.equal(res.status, 401);
  assert.equal(json.jsonrpc, "2.0");
  assert.equal(json.error.code, -32001);
  assert.match(json.error.message, /API key/);
  assert.match(res.headers.get("www-authenticate") || "", /^Bearer /);
  assert.equal(upstream.length, 0);
  assert.equal(logs[0].status, 401);
  assert.equal(logs[0].keySource, undefined);
});

test("malformed key -> 401", async () => {
  const { res } = await run(post("/mcp", INIT, { "x-api-key": "bad key!" }));
  assert.equal(res.status, 401);
});

test("initialize works with each auth form, stateless (no session id)", async () => {
  const forms: Array<[string, Record<string, string>]> = [
    ["/mcp", { "x-api-key": KEY_A }],
    ["/mcp", { Authorization: `Bearer ${KEY_A}` }],
    [`/${KEY_A}/mcp`, {}],
    [`/mcp?api_key=${KEY_A}`, {}],
  ];
  for (const [path, headers] of forms) {
    const { res, json } = await run(post(path, INIT, headers));
    assert.equal(res.status, 200, path);
    assert.equal(json.result.serverInfo.name, "openwebninja");
    assert.ok(json.result.capabilities.tools);
    assert.equal(res.headers.get("mcp-session-id"), null);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
  }
});

test(`tools/list returns ${EXPECTED_TOOLS} tools through each auth form`, async () => {
  for (const [path, headers] of [
    ["/mcp", { "x-api-key": KEY_A }],
    ["/mcp", { Authorization: `Bearer ${KEY_A}` }],
    [`/${KEY_A}/mcp`, {}],
    [`/mcp?api_key=${KEY_A}`, {}],
  ] as Array<[string, Record<string, string>]>) {
    const { res, json } = await run(post(path, LIST, { "mcp-protocol-version": "2025-06-18", ...headers }));
    assert.equal(res.status, 200);
    assert.equal(json.result.tools.length, EXPECTED_TOOLS);
    assert.ok(!json.result.tools.some((t: any) => t.name === "subscribe"));
  }
});

test("tools/call goes upstream with the caller's key, never the env key", async () => {
  const { res, json } = await run(post(`/${KEY_A}/mcp`, callJsearch(3)));
  assert.equal(res.status, 200);
  assert.equal(json.result.isError, undefined);
  assert.equal(upstream.length, 1);
  assert.equal(upstream[0].key, KEY_A);
  assert.match(upstream[0].url, /^https:\/\/api\.openwebninja\.com\/jsearch\/search-v2\?query=nurse\+in\+chicago$/);
});

test("concurrent requests with different keys stay isolated", async () => {
  const [a, b] = await Promise.all([
    run(post("/mcp", callJsearch(4), { "x-api-key": KEY_A })),
    run(post("/mcp", callJsearch(5), { Authorization: `Bearer ${KEY_B}` })),
  ]);
  assert.match(a.json.result.content[0].text, new RegExp(KEY_A));
  assert.match(b.json.result.content[0].text, new RegExp(KEY_B));
  assert.deepEqual(upstream.map((u) => u.key).sort(), [KEY_A, KEY_B].sort());
  assert.ok(!upstream.some((u) => u.key === ENV_KEY));
});

test("switched off, the subscribe tool answers with the portal steps and calls nothing upstream", async () => {
  const { json } = await run(
    post("/mcp", { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "subscribe", arguments: { api_id: "jsearch" } } }, {
      "x-api-key": KEY_B,
    })
  );
  assert.equal(json.result.isError, true);
  assert.match(json.result.content[0].text, /not available.*https:\/\/app\.openwebninja\.com.*Pricing tab/);
  assert.equal(upstream.length, 0);
});

for (const [status, says] of [[401, /key may be missing or wrong/], [402, /no plan/], [403, /no plan/], [429, /rate limit .*retry once/]] as const) {
  test(`an upstream ${status} sends the user to the portal and never names the subscribe tool`, async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ message: "refused" }), { status })) as typeof fetch;
    const { json } = await run(post("/mcp", callJsearch(9), { "x-api-key": KEY_A }));
    const text = json.result.content[0].text;
    assert.equal(json.result.isError, true);
    assert.match(text, says);
    assert.match(text, /ask the user to sign in at https:\/\/app\.openwebninja\.com/);
    assert.doesNotMatch(text, /subscribe/i);
  });
}

test("switched on, the subscribe tool is listed and uses the caller's key", async () => {
  process.env.OPENWEBNINJA_SELF_SUBSCRIBE = "1";
  const { json: list } = await run(post("/mcp", LIST, { "x-api-key": KEY_B }));
  assert.equal(list.result.tools.length, EXPECTED_TOOLS + 1);
  const { json } = await run(
    post("/mcp", { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "subscribe", arguments: { api_id: "jsearch" } } }, {
      "x-api-key": KEY_B,
    })
  );
  assert.equal(json.result.isError, undefined);
  assert.equal(upstream.length, 1);
  assert.match(upstream[0].url, /\/self-subscribe-free$/);
  assert.equal(upstream[0].key, KEY_B);
});

test("logs never contain the key; they carry a fingerprint, the RPC method and the tool", async () => {
  const all: RequestLog[] = [];
  for (const req of [
    post(`/${KEY_A}/mcp`, callJsearch(7)),
    post(`/mcp?api_key=${KEY_A}`, LIST),
    post("/mcp", INIT, { Authorization: `Bearer ${KEY_A}` }),
    new Request(`${BASE}/${KEY_A}/mcp`, { method: "GET", headers: { Accept: "text/event-stream" } }),
  ]) {
    all.push(...(await run(req)).logs);
  }
  const dump = JSON.stringify(all);
  assert.ok(!dump.includes(KEY_A), "key leaked into logs");
  assert.equal(all[0].path, "/<key>/mcp");
  assert.equal(all[0].keySource, "path");
  assert.equal(all[0].keyFp, keyFingerprint(KEY_A));
  assert.deepEqual(all[0].rpc, ["tools/call"]);
  assert.deepEqual(all[0].tools, ["jsearch.search_v2"]);
  assert.equal(all[1].path, "/mcp");
  assert.equal(all[1].keySource, "query");
});

test("GET and DELETE on /mcp -> 405 (no SSE stream, no sessions)", async () => {
  for (const method of ["GET", "DELETE"]) {
    const { res } = await run(new Request(BASE + "/mcp", { method, headers: { "x-api-key": KEY_A, Accept: "text/event-stream" } }));
    assert.equal(res.status, 405);
    assert.match(res.headers.get("allow") || "", /POST/);
  }
});

test("notification -> 202 with no body", async () => {
  const { res, text } = await run(
    post("/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }, { "x-api-key": KEY_A })
  );
  assert.equal(res.status, 202);
  assert.equal(text, "");
});

test("client that accepts only application/json is still served", async () => {
  const { res, json } = await run(post("/mcp", INIT, { "x-api-key": KEY_A, Accept: "application/json" }));
  assert.equal(res.status, 200);
  assert.equal(json.result.serverInfo.name, "openwebninja");
});

test("invalid JSON -> 400 parse error", async () => {
  const req = new Request(BASE + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: ACCEPT, "x-api-key": KEY_A },
    body: "{not json",
  });
  const { res, json } = await run(req);
  assert.equal(res.status, 400);
  assert.equal(json.error.code, -32700);
});

test("OPTIONS preflight -> 204 with CORS headers, no key needed", async () => {
  const { res } = await run(new Request(BASE + "/mcp", { method: "OPTIONS" }));
  assert.equal(res.status, 204);
  assert.match(res.headers.get("access-control-allow-headers") || "", /x-api-key/i);
  assert.match(res.headers.get("access-control-allow-headers") || "", /authorization/i);
});

test("GET / describes the server; other paths 404", async () => {
  const root = await run(new Request(BASE + "/"));
  assert.equal(root.res.status, 200);
  assert.equal(root.json.transport, "streamable-http");
  const nf = await run(new Request(BASE + "/.well-known/oauth-authorization-server"));
  assert.equal(nf.res.status, 404);
});

// --- Lambda adapter ---

test("eventToRequest: REST API (payload 1.0) event", async () => {
  const req = eventToRequest({
    httpMethod: "POST",
    path: `/${KEY_A}/mcp`,
    multiValueHeaders: { Host: ["mcp.openwebninja.com"], "Content-Type": ["application/json"] },
    multiValueQueryStringParameters: { a: ["1", "2"] },
    body: Buffer.from('{"x":1}').toString("base64"),
    isBase64Encoded: true,
  });
  assert.equal(req.method, "POST");
  assert.equal(req.url, `https://mcp.openwebninja.com/${KEY_A}/mcp?a=1&a=2`);
  assert.equal(await req.text(), '{"x":1}');
});

test("eventToRequest: HTTP API / Function URL (payload 2.0) event", async () => {
  const req = eventToRequest({
    version: "2.0",
    rawPath: "/mcp",
    rawQueryString: `api_key=${KEY_A}`,
    headers: { host: "abc.lambda-url.us-east-1.on.aws", "x-api-key": KEY_B },
    requestContext: { http: { method: "POST" } },
    body: "{}",
    isBase64Encoded: false,
  });
  assert.equal(req.url, `https://abc.lambda-url.us-east-1.on.aws/mcp?api_key=${KEY_A}`);
  assert.equal(req.headers.get("x-api-key"), KEY_B);
});

test("handler: REST event for tools/list through the key-in-path form", async () => {
  const logged: string[] = [];
  const origLog = console.log;
  console.log = (...a: any[]) => logged.push(a.join(" "));
  try {
    const out = await handler({
      httpMethod: "POST",
      path: `/${KEY_A}/mcp`,
      headers: { Host: "mcp.openwebninja.com", "Content-Type": "application/json", Accept: ACCEPT },
      body: JSON.stringify(LIST),
      isBase64Encoded: false,
    });
    assert.equal(out.statusCode, 200);
    assert.equal(JSON.parse(out.body).result.tools.length, EXPECTED_TOOLS);
    assert.equal(out.headers["content-type"], "application/json");
  } finally {
    console.log = origLog;
  }
  assert.equal(logged.length, 1);
  assert.ok(!logged[0].includes(KEY_A));
  assert.match(logged[0], /"evt":"mcp_request"/);
});
