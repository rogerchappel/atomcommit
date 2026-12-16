import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const packDir = mkdtempSync(join(tmpdir(), 'atomcommit-package-smoke-'));
let packed;
try {
  packed = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', packDir], { encoding: 'utf8' }))[0];
} finally {
  rmSync(packDir, { recursive: true, force: true });
}
const contents = new Set(packed.files.map(({ path }) => normalize(path)));
const required = new Set([
  'fixtures/README.md',
  'fixtures/setup-mixed-changes.sh',
  'docs/README.md',
  'examples/mixed-plan.json',
  'examples/mixed-plan.md',
]);

function addEntry(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid package ${label} entry: ${JSON.stringify(value)}`);
  }
  const portable = value.replace(/\\/g, '/').replace(/^\.\//, '');
  const path = normalize(portable);
  if (portable.startsWith('/') || /^[A-Za-z]:/.test(portable) || path === '..' || path.startsWith('../') || path.split(/[\\/]+/).includes('..')) {
    throw new Error(`Package ${label} entry must stay inside the package: ${value}`);
  }
  required.add(path);
}

if (pkg.main !== undefined) addEntry(pkg.main, 'main');
for (const [name, target] of Object.entries(pkg.bin ?? {})) addEntry(target, `bin.${name}`);
function collectExports(value, label = 'exports') {
  if (typeof value === 'string') addEntry(value, label);
  else if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, target] of Object.entries(value)) collectExports(target, `${label}.${key}`);
  }
}
collectExports(pkg.exports);

const missing = [...required].filter((path) => !contents.has(path));
if (missing.length) {
  console.error(`npm pack is missing declared package entries: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`Verified ${required.size} required package path(s), including declared entry points, in npm pack output.`);
}
