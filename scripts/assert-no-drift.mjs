/**
 * Fails (exit 1) if the generated manifest no longer matches what the current S3
 * specs + own-x catalog would produce — i.e. an API or endpoint went live (or a
 * hidden own-x product was published) and nobody re-ran sync+generate+publish.
 *
 * Run AFTER `npm run sync && npm run generate` (CI does). Compares the freshly
 * generated manifest on disk to the one committed in git, ignoring the
 * generatedAt timestamp (the only line that changes every run).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FILE = 'src/generated/manifest.ts';
const stripTs = (s) => s.replace(/"generatedAt":\s*"[^"]*"/, '"generatedAt": "<ignored>"');

const fresh = stripTs(readFileSync(FILE, 'utf8'));
let committed;
try {
  committed = stripTs(execFileSync('git', ['show', `HEAD:${FILE}`], { encoding: 'utf8', maxBuffer: 64e6 }));
} catch (e) {
  console.error('assert-no-drift: could not read committed manifest from git:', e.message.split('\n')[0]);
  process.exit(2);
}

if (fresh === committed) {
  console.log('OK: generated manifest is in sync with the live specs + own-x catalog.');
  process.exit(0);
}

// Report which API/operation keys differ, for a quick diagnosis.
const ops = (src) => {
  const i = src.indexOf('const manifest: any = ');
  const j = src.lastIndexOf('};\nexport default manifest;');
  const m = JSON.parse(src.slice(i + 'const manifest: any = '.length, j + 1));
  const set = new Set();
  for (const a of m.apis) for (const op of Object.keys(a.operations)) set.add(`${a.id}::${op}`);
  return set;
};
try {
  const f = ops(fresh), c = ops(committed);
  const added = [...f].filter((k) => !c.has(k));
  const removed = [...c].filter((k) => !f.has(k));
  console.error('DRIFT: the committed MCP manifest is stale. Re-run `npm run sync && npm run generate`, bump the version, and publish.');
  if (added.length) console.error('  live now, missing from the committed manifest:\n' + added.map((k) => '    + ' + k).join('\n'));
  if (removed.length) console.error('  in the committed manifest but no longer live:\n' + removed.map((k) => '    - ' + k).join('\n'));
  if (!added.length && !removed.length) console.error('  same operations, but their definitions changed (params / descriptions / schemas).');
} catch {
  console.error('DRIFT: the committed MCP manifest differs from a fresh generate (could not diff operation keys).');
}
process.exit(1);
