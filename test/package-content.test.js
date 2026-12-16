import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const repo = process.cwd();
const checkerSource = readFileSync(join(repo, 'scripts/check-package-content.js'), 'utf8');
const packageJson = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));

function runChecker(t, pkg) {
  const temp = mkdtempSync(join(tmpdir(), 'atomcommit-package-content-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  writeFileSync(join(temp, 'package.json'), JSON.stringify(pkg));
  mkdirSync(join(temp, 'scripts'));
  writeFileSync(join(temp, 'scripts/check-package-content.js'), checkerSource);
  mkdirSync(join(temp, 'src'));
  writeFileSync(join(temp, 'src/index.js'), 'export {};\n');
  mkdirSync(join(temp, 'fixtures'));
  writeFileSync(join(temp, 'fixtures/README.md'), 'Fixture docs.\n');
  writeFileSync(join(temp, 'fixtures/setup-mixed-changes.sh'), '#!/bin/sh\n');
  mkdirSync(join(temp, 'docs'));
  writeFileSync(join(temp, 'docs/README.md'), 'Docs.\n');
  mkdirSync(join(temp, 'examples'));
  writeFileSync(join(temp, 'examples/mixed-plan.json'), '{}\n');
  writeFileSync(join(temp, 'examples/mixed-plan.md'), '# Example\n');
  const result = spawnSync(process.execPath, [join(temp, 'scripts/check-package-content.js')], { cwd: temp, encoding: 'utf8' });
  return result;
}

test('package content checker accepts declared main, bin, and exports in the npm archive', (t) => {
  const result = runChecker(t, packageJson);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Verified 6 required package path/);
});

test('package content checker accepts the required fixture and documentation paths', (t) => {
  const result = runChecker(t, packageJson);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Verified .*required package path/);
});

test('package content checker rejects a required path missing from the npm archive', (t) => {
  const pkg = { ...packageJson, files: ['src', 'fixtures/setup-mixed-changes.sh', 'docs/README.md'] };
  const result = runChecker(t, pkg);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /npm pack is missing declared package entries: fixtures\/README\.md/);
});

test('package content checker rejects a main target missing from the npm archive', (t) => {
  const pkg = { ...packageJson, main: './src/missing.js', bin: {}, exports: {} };
  const result = runChecker(t, pkg);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /npm pack is missing declared package entries: src\/missing\.js/);
});

test('package content checker rejects a main target excluded from the package', (t) => {
  const pkg = { ...packageJson, main: './missing-main.js', bin: {}, exports: {} };
  const result = runChecker(t, pkg);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /npm pack is missing declared package entries: missing-main\.js/);
});

test('package content checker rejects a declared bin target that does not exist', (t) => {
  const pkg = { ...packageJson, bin: { atomcommit: './src/missing.js' }, main: undefined, exports: {} };
  const result = runChecker(t, pkg);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /npm pack is missing declared package entries: src\/missing\.js/);
});

test('package content checker rejects a declared entry excluded from the package', (t) => {
  const pkg = { ...packageJson, bin: {}, main: undefined, exports: { '.': './missing-entry.js' } };
  const result = runChecker(t, pkg);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /npm pack is missing declared package entries: missing-entry\.js/);
});

test('package content checker rejects package entry paths outside the package', (t) => {
  const pkg = { ...packageJson, bin: { atomcommit: '../outside.js' }, main: undefined, exports: {} };
  const result = runChecker(t, pkg);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must stay inside the package/);
});

test('package content checker rejects internal traversal after normalization', (t) => {
  const pkg = { ...packageJson, bin: { atomcommit: 'src/../../outside.js' }, main: undefined, exports: {} };
  const result = runChecker(t, pkg);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must stay inside the package/);
});

test('package content checker rejects Windows-style traversal on every platform', (t) => {
  const pkg = { ...packageJson, bin: { atomcommit: 'src\\..\\..\\outside.js' }, main: undefined, exports: {} };
  const result = runChecker(t, pkg);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must stay inside the package/);
});

test('package content checker accepts valid nested paths using either separator', (t) => {
  const pkg = { ...packageJson, main: undefined, bin: {}, exports: { '.': 'src\\index.js' } };
  const result = runChecker(t, pkg);
  assert.equal(result.status, 0, result.stderr);
});

test('packed atomcommit executable reports a deterministic empty plan', (t) => {
  const packed = spawnSync('npm', ['pack', '--json'], { cwd: repo, encoding: 'utf8' });
  assert.equal(packed.status, 0, packed.stderr);
  const { filename } = JSON.parse(packed.stdout)[0];
  const temp = mkdtempSync(join(tmpdir(), 'atomcommit-packed-cli-'));
  t.after(() => {
    rmSync(temp, { recursive: true, force: true });
    rmSync(join(repo, filename), { force: true });
  });
  const archive = join(repo, filename);
  const extract = spawnSync('tar', ['-xzf', archive, '-C', temp], { encoding: 'utf8' });
  assert.equal(extract.status, 0, extract.stderr);
  const fixture = join(temp, 'fixture');
  mkdirSync(fixture);
  const init = spawnSync('git', ['init', '-q'], { cwd: fixture, encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  const executable = join(temp, 'package', 'src', 'index.js');
  const run = spawnSync(process.execPath, [executable], { cwd: fixture, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /# Atomic Commit Plan/);
  assert.match(run.stdout, /Files changed: 0/);
  assert.match(run.stdout, /No local diff detected\./);
  assert.equal(run.stderr, '');
});

test('npm archive includes intended fixtures and documentation but excludes repository-only content', () => {
  const result = spawnSync('npm', ['pack', '--dry-run', '--json'], { cwd: repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const archiveFiles = new Set(JSON.parse(result.stdout)[0].files.map(({ path }) => path));

  for (const path of [
    'README.md', 'LICENSE', 'SECURITY.md', 'CONTRIBUTING.md', 'CHANGELOG.md',
    'CODE_OF_CONDUCT.md', 'fixtures/README.md', 'fixtures/setup-mixed-changes.sh',
    'ROADMAP.md', 'docs/ORCHESTRATION.md', 'docs/PRD.md', 'docs/README.md',
    'docs/TASKS.md', 'docs/orchestration.json', 'docs/release-readiness.md',
  ]) {
    assert.ok(archiveFiles.has(path), `expected published package to include ${path}`);
  }

  for (const path of [
    'AGENTS.md', 'test/package-content.test.js', 'scripts/check-package-content.js', 'package-lock.json',
  ]) {
    assert.ok(!archiveFiles.has(path), `expected published package to exclude ${path}`);
  }
});
