import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildPlan, collectGitDiff, main, parseNameStatus, parseNumstat, renderMarkdown } from '../src/index.js';

test('exported parsers handle empty input', () => {
  assert.deepEqual(parseNameStatus(''), []);
  assert.equal(parseNumstat('').size, 0);
});

test('buildPlan applies defaults, sorts output, and leaves inputs untouched', () => {
  const changes = [
    { path: 'z.txt', status: 'A', statusDetail: 'A', statusLabel: 'added', source: 'untracked' },
    { path: 'a.txt', status: 'M', statusDetail: 'M', statusLabel: 'modified', source: 'unstaged' },
  ];
  const original = structuredClone(changes);
  const plan = buildPlan(changes);
  assert.deepEqual(changes, original);
  assert.deepEqual(plan.commits.flatMap(({ files }) => files.map(({ path }) => path)), ['a.txt', 'z.txt']);
  assert.match(renderMarkdown(plan), /Files changed: 2/);
});

test('repository API reports missing repository and reads untracked changes', () => {
  const outside = mkdtempSync(join(tmpdir(), 'atomcommit-api-outside-'));
  assert.equal(collectGitDiff(outside), null);
  assert.equal(main([], outside), 1);

  const cwd = mkdtempSync(join(tmpdir(), 'atomcommit-api-repo-'));
  execFileSync('git', ['init', '-q'], { cwd });
  mkdirSync(join(cwd, 'src'));
  writeFileSync(join(cwd, 'src/new.js'), 'export {}\n');
  const plan = collectGitDiff(cwd);
  assert.equal(plan.summary.filesChanged, 1);
  assert.equal(plan.commits[0].files[0].path, 'src/new.js');
});
