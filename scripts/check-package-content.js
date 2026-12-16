import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const packDir = mkdtempSync(join(tmpdir(), 'atomcommit-package-smoke-'));
try {
  const packed = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', packDir], { encoding: 'utf8' }))[0];
  const contents = new Set(packed.files.map(({ path }) => normalize(path)));
  const required = new Set([
    'fixtures/README.md',
    'fixtures/setup-mixed-changes.sh',
    'docs/README.md',
    'examples/mixed-plan.json',
    'examples/mixed-plan.md',
  ]);

  function addEntry(value, label) {
    if (typeof value !== 'string' || value.length === 0) throw new Error(`Invalid package ${label} entry: ${JSON.stringify(value)}`);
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
  if (missing.length) throw new Error(`npm pack is missing declared package entries: ${missing.join(', ')}`);

  const archive = join(packDir, packed.filename);
  const installDir = join(packDir, 'installed');
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefix', installDir, archive], { stdio: 'inherit' });
  if (pkg.main !== undefined || typeof pkg.exports === 'string' || pkg.exports?.['.']) {
    const entry = typeof pkg.exports === 'string' ? pkg.exports : (pkg.exports?.['.'] ?? pkg.main);
    if (typeof entry !== 'string') throw new Error('Package root export must resolve to a string entry point.');
    const portableEntry = entry.replace(/\\/g, '/').replace(/^\.\//, '');
    const installedEntry = join(installDir, 'node_modules', pkg.name, portableEntry);
    execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(installedEntry)});`], { stdio: 'inherit' });
  }
  console.log(`Verified ${required.size} required package path(s), installed packed artifact, and imported its entry point when declared.`);
} finally {
  rmSync(packDir, { recursive: true, force: true });
}
