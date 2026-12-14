/**
 * AWS Lambda entry for the hosted MCP server. Adapts API Gateway REST (payload 1.0) and
 * HTTP API / Function URL (payload 2.0) events to the Web-standard handler in http.ts.
 *
 * Logs one JSON line per request (`mcp_request`). The event itself is never logged: its path,
 * query string and headers can carry the caller's API key.
 */
import { handleHttpRequest, type RequestLog } from "./http.js";

interface LambdaEvent {
  version?: string;
  // payload 1.0 (REST API)
  httpMethod?: string;
  path?: string;
  multiValueQueryStringParameters?: Record<string, string[] | undefined> | null;
  queryStringParameters?: Record<string, string | undefined> | null;
  multiValueHeaders?: Record<string, string[] | undefined> | null;
  // payload 2.0 (HTTP API, Function URL)
  rawPath?: string;
  rawQueryString?: string;
  cookies?: string[];
  // both
  headers?: Record<string, string | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: { domainName?: string; http?: { method?: string } };
}

interface LambdaResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  isBase64Encoded: boolean;
}

export function eventToRequest(event: LambdaEvent): Request {
  const method = (event.requestContext?.http?.method || event.httpMethod || "GET").toUpperCase();

  const headers = new Headers();
  if (event.multiValueHeaders) {
    for (const [k, vs] of Object.entries(event.multiValueHeaders)) for (const v of vs || []) headers.append(k, v);
  } else if (event.headers) {
    for (const [k, v] of Object.entries(event.headers)) if (v !== undefined) headers.set(k, v);
  }
  if (event.cookies?.length) headers.set("cookie", event.cookies.join("; "));

  const host = headers.get("host") || event.requestContext?.domainName || "localhost";
  const path = event.rawPath ?? event.path ?? "/";
  let query = "";
  if (event.rawQueryString !== undefined) {
    query = event.rawQueryString;
  } else if (event.multiValueQueryStringParameters) {
    const qs = new URLSearchParams();
    for (const [k, vs] of Object.entries(event.multiValueQueryStringParameters)) for (const v of vs || []) qs.append(k, v);
    query = qs.toString();
  } else if (event.queryStringParameters) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(event.queryStringParameters)) if (v !== undefined) qs.append(k, v);
    query = qs.toString();
  }
  const url = `https://${host}${path}${query ? "?" + query : ""}`;

  let body: string | undefined;
  if (event.body != null && method !== "GET" && method !== "HEAD") {
    body = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  }
  return new Request(url, { method, headers, body });
}

export async function responseToResult(res: Response): Promise<LambdaResult> {
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    headers[k] = v;
  });
  return { statusCode: res.status, headers, body: res.body ? await res.text() : "", isBase64Encoded: false };
}

function logLine(entry: RequestLog) {
  console.log(JSON.stringify({ evt: "mcp_request", ...entry }));
}

export async function handler(event: LambdaEvent): Promise<LambdaResult> {
  let req: Request;
  try {
    req = eventToRequest(event);
  } catch (e) {
    // Only the error's name: a URL parse error's message would echo the path, which may hold a key.
    console.log(JSON.stringify({ evt: "mcp_bad_event", error: (e as Error)?.name || "Error" }));
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", error: { code: -32600, message: "Bad request" }, id: null }),
      isBase64Encoded: false,
    };
  }
  const res = await handleHttpRequest(req, { log: logLine });
  return responseToResult(res);
}
