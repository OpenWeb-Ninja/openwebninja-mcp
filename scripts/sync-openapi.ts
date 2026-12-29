/**
 * Syncs the authoritative OpenAPI specs from S3 into openapi-cache/.
 * These specs are the single source of truth for the generated tool manifest.
 * Requires AWS credentials in the environment (same creds used for the API repo).
 *
 * own-x products that are not `live` in the runtime catalog (hidden / draft, e.g.
 * products Cristi has not published yet) are dropped from the cache after the
 * sync, even though their spec sits in the S3 prefix — so a regenerate never
 * exposes a hidden product as an MCP tool. This mirrors the x402 catalog
 * generator, whose source of truth for hidden/live is the same catalog.
 */
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(path.resolve(__dirname, ".."), "openapi-cache");
const S3_PREFIX = "s3://openwebninja/portal/openapi/";
const OWNX_CATALOG = "s3://openwebninja/catalog/v1/products.json";

try {
  execFileSync(
    "aws",
    ["s3", "sync", S3_PREFIX, CACHE, "--region", "us-east-1", "--delete", "--exclude", "*", "--include", "*.yaml", "--include", "*.json"],
    { stdio: "inherit" }
  );
  console.log(`Synced OpenAPI specs to ${CACHE}`);
} catch (e: any) {
  console.error("S3 sync failed. Ensure AWS credentials are set (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY).");
  process.exit(1);
}

// Drop specs of own-x products that are not live (hidden/draft) so they never
// become tools. An unreadable catalog is a hard failure, never a silent include.
const catalogTmp = path.join(tmpdir(), `ownx-catalog.${process.pid}.json`);
try {
  execFileSync("aws", ["s3", "cp", OWNX_CATALOG, catalogTmp, "--region", "us-east-1"], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  const catalog = JSON.parse(readFileSync(catalogTmp, "utf8"));
  rmSync(catalogTmp, { force: true });
  if (catalog?.schema !== "catalog.v1" || !catalog.owned || !Array.isArray(catalog.products)) {
    throw new Error("own-x catalog is not a catalog.v1 document");
  }
  const owned: Record<string, any> = catalog.owned;
  const notLive = catalog.products
    .map((p: any) => p.id)
    .filter((id: string) => owned[id] && (owned[id]?.status ?? "") !== "live");
  const removed: string[] = [];
  for (const id of notLive) {
    for (const ext of [".yaml", ".json"]) {
      const f = path.join(CACHE, id + ext);
      if (existsSync(f)) {
        rmSync(f);
        removed.push(id + ext);
      }
    }
  }
  if (removed.length) console.log(`Dropped ${removed.length} hidden/draft own-x spec(s): ${removed.join(", ")}`);
  else console.log("No hidden/draft own-x specs in the cache.");
} catch (e: any) {
  console.error(`own-x catalog read failed (${OWNX_CATALOG}): ${e.message.split("\n")[0]}`);
  console.error("Refusing to generate from a cache that may contain hidden products.");
  process.exit(1);
}
