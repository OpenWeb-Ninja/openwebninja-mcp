/**
 * Credential-free drift guard (the daily CI check).
 *
 * Fetches the PUBLIC merged OpenAPI document of every live standalone OpenWeb
 * Ninja API and fails if any live operation is missing from this repo's
 * committed manifest and is not in expected-exclusions.json. The merged doc
 * already contains every live own-x product and omits the hidden ones, so a
 * newly launched API or endpoint (legacy or own-x) that the MCP has not listed
 * turns this red by itself. Reads only public HTTPS — no AWS credentials, so the
 * workflow needs no secret and really runs.
 *
 * Exit 0 = in sync. Exit 1 = drift (a live op is unlisted and unexplained).
 * Exit 2 = could not fetch the merged doc (cannot verify).
 *
 * expected-exclusions.json lists the live ops the MCP intentionally does NOT
 * expose (the SKIP_FILES: company_data / linkedin_companies_data, and the v1
 * operations superseded by v2), each with a reason. When the SKIP set changes,
 * update that file in the same change.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const MERGED_URL = 'https://openwebninja.s3.us-east-1.amazonaws.com/openapi/openwebninja-api.json';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch'];

async function fetchMerged() {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(MERGED_URL, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  console.error(`check-live-drift: could not fetch the merged spec (${MERGED_URL}): ${lastErr?.message}`);
  process.exit(2);
}

function liveOps(doc) {
  const set = new Set();
  for (const [path, ops] of Object.entries(doc.paths || {})) {
    for (const method of Object.keys(ops)) {
      if (HTTP_METHODS.includes(method)) set.add(`${method.toUpperCase()} ${path}`);
    }
  }
  return set;
}

// Operations the committed manifest exposes, as "<METHOD> <basePath><path>".
function committedOps() {
  const src = readFileSync(join(ROOT, 'src/generated/manifest.ts'), 'utf8');
  const marker = 'const manifest: any = ';
  const start = src.indexOf(marker);
  const tail = '};\nexport default manifest;';
  const end = src.lastIndexOf(tail);
  const manifest = JSON.parse(src.slice(start + marker.length, end + 1));
  const set = new Set();
  for (const api of manifest.apis) {
    for (const op of Object.values(api.operations)) {
      set.add(`${op.method || 'GET'} ${api.basePath}${op.path}`);
    }
  }
  return set;
}

const doc = await fetchMerged();
const live = liveOps(doc);
const have = committedOps();
const allow = JSON.parse(readFileSync(join(ROOT, 'expected-exclusions.json'), 'utf8'));

const missing = [...live].filter((k) => !have.has(k));
const unexpected = missing.filter((k) => !(k in allow)).sort();
const staleAllow = Object.keys(allow).filter((k) => !missing.includes(k)).sort();

console.log(`live standalone ops: ${live.size} | manifest ops: ${have.size} | expected exclusions: ${Object.keys(allow).length}`);

if (staleAllow.length) {
  console.warn('note: expected-exclusions.json lists ops the manifest now exposes (or that are no longer live) — prune them:');
  for (const k of staleAllow) console.warn(`  - ${k}`);
}

if (unexpected.length) {
  console.error(`\nDRIFT: ${unexpected.length} live operation(s) are not in the MCP manifest and not an expected exclusion.`);
  console.error('A new API or endpoint went live and the manifest was not re-synced. Fix: npm run sync && npm run');
  console.error('generate, bump the version, publish to npm and redeploy the hosted server, and commit the manifest.');
  console.error('If an op is intentionally not exposed, add it to expected-exclusions.json with a reason.\n');
  for (const k of unexpected) console.error(`  + ${k}`);
  process.exit(1);
}

console.log('OK: every live standalone operation is in the MCP manifest (or an expected exclusion).');
