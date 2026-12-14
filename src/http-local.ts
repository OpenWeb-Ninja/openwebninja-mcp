#!/usr/bin/env node
/**
 * Run the hosted (Streamable HTTP) server locally, for development and tests:
 *   PORT=8787 node dist/http-local.js   ->   http://localhost:8787/mcp
 * Production runs the same handler on AWS Lambda (src/lambda.ts).
 */
import { createServer as createHttpServer } from "node:http";
import { handleHttpRequest } from "./http.js";

const port = Number(process.env.PORT || 8787);

createHttpServer(async (req, res) => {
  try {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
      else if (v !== undefined) headers.set(k, v);
    }
    const method = req.method || "GET";
    const request = new Request(`http://${req.headers.host || "localhost"}${req.url || "/"}`, {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : Buffer.concat(chunks),
    });
    const response = await handleHttpRequest(request, {
      log: (entry) => console.error(JSON.stringify({ evt: "mcp_request", ...entry })),
    });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(response.body ? Buffer.from(await response.arrayBuffer()) : undefined);
  } catch (e) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null }));
  }
}).listen(port, () => console.error(`openwebninja-mcp (hosted mode) listening on http://localhost:${port}/mcp`));
