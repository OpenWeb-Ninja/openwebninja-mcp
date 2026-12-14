/**
 * Live end-to-end test of a deployed hosted server, with the official SDK client over
 * Streamable HTTP. Exercises every key form, tools/list and three real tool calls each
 * (JSearch, Web Search, Local Business Data), plus the no-key 401. Real calls bill the key.
 *
 *   MCP_URL=https://mcp.openwebninja.com OPENWEBNINJA_API_KEY=... npx tsx test/remote.ts
 *
 * The key is never printed: URLs are shown with <key> in its place.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import manifest from "../src/generated/manifest.js";

const BASE = (process.env.MCP_URL || "https://mcp.openwebninja.com").replace(/\/$/, "");
const KEY = process.env.OPENWEBNINJA_API_KEY || "";
if (!KEY) {
  console.error("Set OPENWEBNINJA_API_KEY");
  process.exit(2);
}
const EXPECTED_TOOLS = manifest.apis.length + 1;
const hide = (s: string) => s.split(KEY).join("<key>").split(encodeURIComponent(KEY)).join("<key>");

// Each key form runs a different JSearch query, so the four runs are independent of each other.
const CITIES = ["chicago", "boston", "seattle", "denver"];

const CALLS = (i: number): Array<{ name: string; arguments: Record<string, unknown>; check: (data: any) => string }> => [
  {
    name: "jsearch",
    arguments: { operation: "search_v2", args: { query: `registered nurse in ${CITIES[i % CITIES.length]}`, num_pages: 1 } },
    check: (d) => {
      const jobs = Array.isArray(d) ? d : d?.jobs || [];
      if (!jobs.length) throw new Error("no jobs");
      return `${jobs.length} jobs, first: ${jobs[0].job_title} @ ${jobs[0].employer_name}`;
    },
  },
  {
    name: "realtime_web_search",
    arguments: { operation: "search_light", args: { q: "model context protocol", num: 5 } },
    check: (d) => {
      const org = d?.organic_results || (Array.isArray(d) ? d : []);
      if (!org.length) throw new Error("no organic results");
      return `${org.length} organic results, first: ${org[0].title}`;
    },
  },
  {
    name: "local_business_data",
    arguments: { operation: "search", args: { query: "pizza in brooklyn", limit: 3 } },
    check: (d) => {
      if (!Array.isArray(d) || !d.length) throw new Error("no businesses");
      return `${d.length} businesses, first: ${d[0].name} (${d[0].rating}★, ${d[0].full_address})`;
    },
  },
];

const FORMS: Array<{ label: string; url: string; headers?: Record<string, string> }> = [
  { label: "x-api-key header", url: `${BASE}/mcp`, headers: { "x-api-key": KEY } },
  { label: "Authorization: Bearer", url: `${BASE}/mcp`, headers: { Authorization: `Bearer ${KEY}` } },
  { label: "key in path", url: `${BASE}/${encodeURIComponent(KEY)}/mcp` },
  { label: "?api_key= query", url: `${BASE}/mcp?api_key=${encodeURIComponent(KEY)}` },
];

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  -> " + hide(detail) : ""}`);
  ok ? pass++ : fail++;
}

async function main() {
  // No key -> 401
  {
    const res = await fetch(`${BASE}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "remote-test", version: "1" } },
      }),
    });
    const body = await res.text();
    check("no key -> HTTP 401", res.status === 401, `${res.status} ${body.slice(0, 120)}`);
  }

  for (const [i, form] of FORMS.entries()) {
    console.log(`\n== ${form.label}: ${hide(form.url)}`);
    const transport = new StreamableHTTPClientTransport(new URL(form.url), {
      requestInit: form.headers ? { headers: form.headers } : undefined,
    });
    const client = new Client({ name: "remote-test", version: "1.0.0" }, { capabilities: {} });
    try {
      let t = Date.now();
      await client.connect(transport);
      const info = client.getServerVersion();
      check("initialize", info?.name === "openwebninja", `${info?.name} ${info?.version} (${Date.now() - t} ms)`);

      t = Date.now();
      const list = await client.listTools();
      check(`tools/list = ${EXPECTED_TOOLS}`, list.tools.length === EXPECTED_TOOLS, `${list.tools.length} tools (${Date.now() - t} ms)`);

      for (const c of CALLS(i)) {
        t = Date.now();
        try {
          const r: any = await client.callTool({ name: c.name, arguments: c.arguments });
          const text = (r.content || []).map((x: any) => x.text).join("\n");
          if (r.isError) throw new Error(text.slice(0, 200));
          const payload = JSON.parse(text);
          check(`${c.name}.${(c.arguments as any).operation}`, true, `${c.check(payload.data)} (${Date.now() - t} ms)`);
        } catch (e) {
          check(`${c.name}.${(c.arguments as any).operation}`, false, (e as Error).message);
        }
      }
    } catch (e) {
      check(`${form.label} session`, false, (e as Error).message);
    } finally {
      await client.close().catch(() => {});
    }
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("remote test crashed:", hide(String(e?.stack || e)));
  process.exit(1);
});
