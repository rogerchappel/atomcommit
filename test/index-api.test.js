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

test('parseNameStatus preserves paths in NUL-delimited rename and copy records', () => {
  const changes = parseNameStatus(
    'R100\0old file name.txt\0new file name.txt\0C075\0source file.txt\0copied file.txt\0',
    'staged',
  );

  assert.deepEqual(changes.map(({ path, previousPath, status, statusDetail, source }) => ({
    path, previousPath, status, statusDetail, source,
  })), [
    { path: 'new file name.txt', previousPath: 'old file name.txt', status: 'R', statusDetail: 'R100', source: 'staged' },
    { path: 'copied file.txt', previousPath: 'source file.txt', status: 'C', statusDetail: 'C075', source: 'staged' },
  ]);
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
