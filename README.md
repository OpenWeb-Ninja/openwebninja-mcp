# OpenWeb Ninja MCP Server

Official [Model Context Protocol](https://modelcontextprotocol.io) server for [OpenWeb Ninja](https://www.openwebninja.com) APIs. Gives any MCP-compatible AI agent (Claude, Cursor, Cline, and others) real-time access to web search, local business data, jobs, e-commerce, real estate, finance, news, and more, through a single connection.

One tool per API product (62 tools), each exposing that API's operations. Schemas are generated directly from OpenWeb Ninja's OpenAPI specs, so the server always matches the live APIs.

## Setup

You need an OpenWeb Ninja API key. Get one at [openwebninja.com](https://www.openwebninja.com).

There are two ways to connect:

- **Hosted server (remote):** point your client at `https://mcp.openwebninja.com/mcp`. Nothing to install or run; works from claude.ai, Claude Code, Cursor, the Claude API and any client that speaks Streamable HTTP. See [Hosted server (remote)](#hosted-server-remote).
- **Local server (stdio):** your client starts the server on your machine with `npx`, which fetches `@openwebninja/mcp-server` on demand. The client sections below set this up.

Both expose the same 62 tools, and every call runs on your own API key.

### Claude Desktop

Add to `claude_desktop_config.json` (Settings -> Developer -> Edit Config):

```json
{
  "mcpServers": {
    "openwebninja": {
      "command": "npx",
      "args": ["-y", "@openwebninja/mcp-server"],
      "env": { "OPENWEBNINJA_API_KEY": "your-api-key" }
    }
  }
}
```

### Claude Code

```bash
claude mcp add openwebninja -e OPENWEBNINJA_API_KEY=your-api-key -- npx -y @openwebninja/mcp-server
```

### Cursor / Cline / Continue / Windsurf

Use the same `command` / `args` / `env` shape in the client's MCP config (`mcp.json` or equivalent).

### From source (local development)

```bash
git clone <repo> && cd openwebninja-mcp
npm install
npm run build
```

Then point your MCP client at the built entry:

```json
{
  "mcpServers": {
    "openwebninja": {
      "command": "node",
      "args": ["/absolute/path/to/openwebninja-mcp/dist/index.js"],
      "env": { "OPENWEBNINJA_API_KEY": "your-api-key" }
    }
  }
}
```

## Hosted server (remote)

OpenWeb Ninja runs the server for you:

```
https://mcp.openwebninja.com/mcp
```

It speaks the MCP Streamable HTTP transport (stateless; responses are JSON). Every tool call is made to the OpenWeb Ninja API with **your** API key, so billing, quotas and rate limits are exactly those of your plan, the same as calling the API directly.

### Authentication

Send your OpenWeb Ninja API key in any one of these forms:

| Form | For clients that |
| --- | --- |
| `x-api-key: <your-api-key>` header | let you set custom headers (Claude Code, Cursor, most IDEs) |
| `Authorization: Bearer <your-api-key>` header | have a bearer-token field |
| `https://mcp.openwebninja.com/<your-api-key>/mcp` | only take a URL (claude.ai custom connectors) |
| `https://mcp.openwebninja.com/mcp?api_key=<your-api-key>` | only take a URL (query form) |

A request with no key gets HTTP 401. A URL that contains your key is as sensitive as the key itself: do not share it.

OAuth sign-in (connecting with your OpenWeb Ninja account instead of pasting a key) is not available yet.

### claude.ai (web, desktop and mobile apps)

1. Open **Settings > Connectors** and choose **Add custom connector**.
2. Name: `OpenWeb Ninja`. Remote MCP server URL: `https://mcp.openwebninja.com/<your-api-key>/mcp`.
3. Leave the OAuth fields empty and click **Add**.

On Team and Enterprise plans, an owner may need to add the connector for the organization first. Once added, the connector is available in your chats on claude.ai and in the Claude desktop and mobile apps signed in to the same account.

### Claude Code

```bash
claude mcp add --transport http openwebninja https://mcp.openwebninja.com/mcp \
  --header "x-api-key: your-api-key"
```

### Cursor

In `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "openwebninja": {
      "url": "https://mcp.openwebninja.com/mcp",
      "headers": { "x-api-key": "your-api-key" }
    }
  }
}
```

### Claude API (MCP connector)

```json
{
  "mcp_servers": [
    { "type": "url", "name": "openwebninja", "url": "https://mcp.openwebninja.com/your-api-key/mcp" }
  ],
  "tools": [{ "type": "mcp_toolset", "mcp_server_name": "openwebninja" }]
}
```

Send it with the `anthropic-beta: mcp-client-2025-11-20` header. You can also keep the key out of the URL and pass it as `"authorization_token": "your-api-key"` with `"url": "https://mcp.openwebninja.com/mcp"`.

### Other clients

Any client that supports remote (Streamable HTTP) MCP servers works: use `https://mcp.openwebninja.com/mcp` with the `x-api-key` header, or the URL with your key in it when the client cannot set headers.

## How the tools work

Each tool maps to one OpenWeb Ninja API and takes two inputs:

- `operation`: which endpoint to call (e.g. `search`, `product_details`)
- `args`: the parameters for that operation

The tool description lists every operation and its required parameters. Example call to the `jsearch` tool:

```json
{
  "operation": "search",
  "args": { "query": "site reliability engineer remote", "country": "us" }
}
```

Arguments are validated and type-coerced before the request is sent, and responses return the OpenWeb Ninja `data` payload plus a `request_id`.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `OPENWEBNINJA_API_KEY` | yes | Your OpenWeb Ninja API key (sent as `x-api-key`). |
| `OPENWEBNINJA_BASE_URL` | no | Override the API host (defaults to `https://api.openwebninja.com`). For staging/testing. |

## Available tools (62)

**Search & discovery:** `realtime_web_search`, `realtime_bing_search_data`, `realtime_google_trends_data`, `realtime_news_data`, `real_time_news_search`, `realtime_forums_search`, `web_search_autocomplete`, `realtime_image_search`, `reverse_image_search`, `realtime_lens_data`, `real_time_video_search`, `realtime_shorts_search`, `ai_overviews`, `google_ai_mode`, `social_links_search`

**Local & maps:** `local_business_data`, `local_business_database`, `yelp_business_data`, `realtime_yellow_pages_data`, `realtime_tripadvisor_data`, `realtime_booking_com_data`, `trustpilot_company_and_reviews`, `local_rank_tracker`, `driving_directions`, `waze`, `google_maps_traffic_alerts`, `ev_charge_finder`

**Jobs & companies:** `jsearch`, `realtime_linkedin_data`, `realtime_indeed_data`, `realtime_ziprecruiter_data`, `realtime_monster_data`, `job_salary_data`, `realtime_glassdoor_data`, `realtime_crunchbase_data`

**Commerce & product:** `realtime_amazon_data`, `realtime_product_search`, `real_time_walmart_data`, `realtime_target_data`, `real_time_ebay_data`, `realtime_aliexpress_data`, `realtime_costco_data`, `realtime_bestbuy_data`, `real_time_wayfair_data`, `realtime_homedepot_data`, `realtime_lowes_data`, `realtime_books_data`, `play_store_apps`, `realtime_app_store_data`

**Real estate:** `realtime_zillow_data`, `real_time_redfin_data`

**Finance & events:** `realtime_finance_data`, `realtime_events_data`

**Contact & enrichment:** `website_contacts_scraper`, `email_search`, `realtime_similarweb_data`

**Utility:** `web_unblocker`, `realtime_github_data`, `realtime_google_patents_data`

**LLM relays:** `chatgpt`, `gemini`, `copilot`

<!-- Off since Dec 31 2026 (OPENWEBNINJA_SELF_SUBSCRIBE=1 brings it back; then 63 tools): **Access:** `subscribe` (add an API's free tier on demand) -->
**Plans:** each API needs a plan on your key (most have a free one). Choose it on the API's Pricing tab at [app.openwebninja.com](https://app.openwebninja.com).

## Development

```bash
npm run sync       # sync OpenAPI specs from S3 into openapi-cache/ (needs AWS creds)
npm run generate   # regenerate src/generated/manifest.ts from the specs
npm run build      # compile TypeScript to dist/
npm run dev        # run the server over stdio (tsx, no build)
npm run inspect    # launch the MCP Inspector against the server
npx tsx test/smoke.ts   # smoke test: list tools + validation + request path
npm run dev:http        # run the hosted (Streamable HTTP) server locally on http://localhost:8787/mcp
npm run test:http       # unit tests of the hosted server: routing, key forms, 401/405, log redaction
MCP_URL=https://mcp.openwebninja.com OPENWEBNINJA_API_KEY=... npx tsx test/remote.ts   # live end-to-end test of a deployment (real calls)
```

The hosted server is the same tools and request code behind a different entry point: `src/http.ts` (a Web-standard `Request -> Response` handler, stateless, one MCP server per request bound to that request's key), `src/lambda.ts` (AWS Lambda adapter) and `src/http-local.ts` (local Node server). It is deployed with `npm run deploy:hosted` (AWS credentials required): `hosted/template.yaml` describes the Lambda, the API Gateway REST API and the custom domain.

The pipeline is: OpenAPI specs (`openapi-cache/`) -> `scripts/generate.ts` -> `src/generated/manifest.ts` -> tools registered at runtime in `src/server.ts`. To add or update an API, re-sync the specs and regenerate; no hand-written per-tool code is needed (only the curated descriptions in `src/lib/descriptions.ts`).
