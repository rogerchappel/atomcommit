# atomcommit

`atomcommit` is a local-first CLI that turns staged, unstaged, and ordinary untracked changes into deterministic atomic commit plans.

## Status

Early V0.1 release candidate. The planner is useful for local git diffs, but it does not stage files, create commits, push branches, or infer product intent.

## Install from a checkout

```sh
git clone https://github.com/rogerchappel/atomcommit.git
cd atomcommit
npm ci
```

The lockfile-backed `npm ci` installs the project reproducibly from a clean checkout. No third-party runtime or development dependencies are currently required. The npm package is not published yet, so the global install command below is for a future release. Until then, use the checkout-based installation above and run the CLI with `node src/index.js`.

After publication, install the CLI globally with npm:

```sh
npm install -g atomcommit
```

## Quickstart

From a checkout, generate an atomic commit plan for the current repository (from the repository root or any subdirectory):

```sh
node src/index.js plan
```

After installing the package binary, use the shorter command:

```sh
atomcommit
atomcommit plan
```

Use JSON output for automation:

```sh
atomcommit plan --json
```

Print version or help without needing to be inside a git repository:

```sh
atomcommit --version
atomcommit --help
```

## What it reads

`atomcommit` shells out only to these read-only Git commands:

- `git rev-parse --show-toplevel`
- `git diff --name-status -z`
- `git diff --cached --name-status -z`
- `git diff --numstat -z`
- `git diff --cached --numstat -z`
- `git diff --stat`
- `git diff --cached --stat`
- `git ls-files --others --exclude-standard -z`
- `git diff --no-index --numstat -- /dev/null <untracked-path>`

The first command resolves the repository root, and every later command runs from that root, so invoking `atomcommit` in any subdirectory produces the same root-relative plan as invoking it at the repository root. Outside a git repository the CLI prints `atomcommit: not a git repository` to stderr and exits `1`. The `git ls-files` query includes ordinary untracked files while respecting Git ignore rules. NUL-delimited paths preserve spaces and other special characters. The CLI remains read-only: it does not stage files, alter the index, or modify the working tree.

JSON output preserves path values exactly. In Markdown output, paths are displayed as JSON string literals inside inline code spans. Control characters therefore appear as escapes such as `\\n` and `\\t`, and the code-span fence automatically expands when a filename contains backticks, keeping every path on one unambiguous list item.

Staged and unstaged diffs are combined by logical path. If a staged rename is edited again before commit, the plan keeps the rename's original path and rename risk flag, labels it `staged + unstaged`, aggregates both sets of line changes, and counts it as one changed file.

It groups changes by repository area such as documentation, tests, source code, package metadata, and CI automation. It also flags review risks such as deletions, renames, lockfiles, large changes, binary files, and sensitive-looking paths.

## Fixture smoke

The repository includes a deterministic mixed-change fixture:

```sh
bash fixtures/setup-mixed-changes.sh /tmp/atomcommit-fixture
cd /tmp/atomcommit-fixture
node /path/to/atomcommit/src/index.js plan --json
```

The fixture covers source edits, docs, tests, workflow changes, a rename, and a deletion.

## Verification

From a clean checkout, run `npm ci` once to install from the committed lockfile, then use the repository validation script. It resolves the repository root itself, runs each available package check, and skips package-script checks only when no `package.json` exists.

```sh
npm ci
bash scripts/validate.sh
npm test
npm run check
npm run smoke
npm run package:smoke
npm run release:check
bash scripts/validate.sh
```

## Limitations

- The package is still a v0.1.0 project and its JSON shape may change before 1.0.
- Commit boundaries are structural suggestions. Humans still choose the final history.
- Sensitive-path flags are heuristics, not a secret scanner or compliance control.
- Git rename detection follows `git diff --name-status`; unusual diff settings can affect rename reporting.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Keep changes small, update the PRD or README when scope changes, and include the exact verification command in every pull request.

## Security

See [SECURITY.md](SECURITY.md). Do not include secrets, private tokens, proprietary dependency data, or sensitive logs in public issues or examples.

## License

MIT

## Release Verification

Before publishing or tagging a release, run the local verification path that matches CI:

- `npm run release:check`
- `npm run package:smoke`

The release checklist in `docs/release-readiness.md` captures the package surface, CLI bins, and reviewer notes for future release PRs.
