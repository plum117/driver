# AGENTS.md

Entry point for coding agents in this repo. See [.agents/README.md](.agents/README.md)
for available skills — read a skill's `SKILL.md` when its description matches
the task, don't duplicate its rules here.

No tool-specific agent config is committed beside `.agents/` — permissions,
hooks, and other per-tool settings (e.g. `.claude/`) stay personal and local,
never added to this repo. A thin adapter file like `CLAUDE.md` is the one
exception: it only points here, it doesn't hold its own copy of these rules.

## Repo map

pnpm workspace, no lerna/nx. The three browser driver packages are independent —
no shared dependencies between them, no monorepo-wide version to keep in sync:

```
packages/node-edgedriver     Edge driver binary manager    → npm: edgedriver
packages/node-geckodriver    Firefox driver binary manager → npm: geckodriver
packages/node-safaridriver   Safari driver manager         → npm: safaridriver
packages/e2e                 real-browser e2e tests for all three
packages/mobilecli-driver    Mobilecli engine: WebdriverIO commands on mobile devices through mobilecli → npm: @wdio/mobilecli-driver
packages/mobilecli-service   starts the mobilecli server for a test run → npm: @wdio/mobilecli-service
scripts/                     shared build helpers (e.g. copy-cjs-pkg.mjs)
```

Each published package has its own `.release-it.json`, `package.json` version,
and `.npmignore`.

The two mobilecli packages differ from the browser drivers: they are scoped,
ESM-only (no `dist/cjs`), type-checked with `strict`, and they do not download
or start a driver binary. WebdriverIO loads the driver through
`automationProtocol: '@wdio/mobilecli-driver'`. The service imports the driver,
so build the driver first (`pnpm run build` does). The user docs of the engine
are in `packages/mobilecli-driver/docs`, and webdriver.io shows them from
there: change them in the same pull request as the driver.
`packages/mobilecli-driver/PLAN.md` has the design and what is still open.

## Setup

Node from [`.nvmrc`](.nvmrc) (24), pnpm pinned in `package.json#packageManager`.

```sh
.agents/setup    # install + build, then stamp HEAD; re-run after HEAD moves
.agents/resume   # read-only: Node, pnpm, packages/*/dist and the stamp are current
```

`.agents/setup` runs `pnpm install --frozen-lockfile` and `pnpm run build`
(`tsc -b` per package + the CJS step in `scripts/copy-cjs-pkg.mjs`).

`src/` edits aren't visible to tests or `postinstall` until rebuilt — use
`pnpm run watch` (all packages) or `pnpm --filter <pkg> run watch` (one).

## Test selection

Don't default to `pnpm run checks:all` — it's lint + unit + e2e for every
package. Prefer the smallest proof:

| Change | Run |
|---|---|
| One package | `pnpm --filter <pkg> test` (that package's lint + unit) — `<pkg>` is the npm name (`edgedriver`, `geckodriver`, `safaridriver`, `@wdio/mobilecli-driver`, `@wdio/mobilecli-service`, `e2e`), not the directory name |
| Root config, `scripts/`, or more than one package | `pnpm run test:lint`, then `pnpm test` |
| Driver launch / real browser behavior | `pnpm run test:e2e` — needs real Edge/Firefox/Safari installed; headless, on macOS/Linux/Windows in CI |
| `packages/mobilecli-driver/src/support.ts` | `pnpm --filter @wdio/mobilecli-driver run docs:generate`, then that package's test: its `test:docs` step fails when `docs/support.json` or the table in `docs/commands.md` is out of date |
| What the mobilecli packages do on a device | No e2e here: CI has no emulator or simulator. A run on a device, see the [verify-driver](.agents/skills/verify-driver/SKILL.md) skill |

These runs keep the code healthy. To prove that a feature or fix works, follow
the [verify-driver](.agents/skills/verify-driver/SKILL.md) skill before you
call the work done.

Lint is oxlint ([`.oxlintrc.json`](.oxlintrc.json)), not eslint —
`@stylistic/eslint-plugin` is only pulled in as an oxlint plugin. Husky lints the
staged JS/TS files pre-commit and runs `pnpm test` pre-push; don't bypass
either with `--no-verify`.

## Do not hand-edit

| Path | Changed by |
|---|---|
| `packages/*/dist/` | `pnpm run build` |
| `pnpm-lock.yaml` | `pnpm install` / `pnpm update` |
| `version` in `packages/*/package.json` | the version PR of "Prepare Release"; its merge publishes that version |
| `packages/node-geckodriver/CHANGELOG.md` | nothing: frozen history; release notes live in GitHub releases |
| `packages/mobilecli-driver/docs/support.json`, and the table between the `supported-commands` lines in `docs/commands.md` | `pnpm --filter @wdio/mobilecli-driver run docs:generate`, from `src/support.ts` |

## CI

[ci.yml](.github/workflows/ci.yml) runs lint, unit and e2e on macOS, Linux and
Windows. Pull requests run the latest Node 24 only; the required checks are
`build (<os>, 24)` and EasyCLA. A push to `main` runs the `engines` floor of
each line instead (22.23.4, 24.22.1, 26.12.1), so a floor break shows up only
after the merge: check that run.

## Releases

Two workflows, and no step pushes a commit to `main`, so no bot token or
GitHub App is needed:

1. "Prepare Release"
   ([prepare-release.yml](.github/workflows/prepare-release.yml)), started by
   hand, bumps the `package.json` of each selected package and opens a version PR
   (body from [release-pr-body.md](.github/release-pr-body.md)). A PR that
   `GITHUB_TOKEN` opens starts no workflow, so it starts `ci.yml` itself with
   `workflow_dispatch`.
2. "NPM Publish" ([release.yml](.github/workflows/release.yml)) starts on the
   merge, on that exact commit, and releases each package whose version this
   commit changed and that has no `<driver>@<version>` tag yet
   (`@wdio/mobilecli-driver@<version>` and `@wdio/mobilecli-service@<version>`
   for the mobilecli packages). A package that the commit adds is not
   released. It waits for
   one approval of the `release` environment (`project-publishers`), then
   publishes with npm trusted publishing, tags, and creates the GitHub
   release. The publish job uses the `npm` environment (only `main`, no
   reviewers). Keep the file name: the npm trusted publisher of each package
   is bound to `release.yml`. When an npm owner also sets the environment
   `npm` there, only this job on `main` can publish.

Each publish step skips itself when it is already done, so "Re-run failed
jobs" is the recovery. Follow the
[driver-release](.agents/skills/driver-release/SKILL.md) skill.

## Working agreement

Commit messages, PR descriptions, code comments, and how to stage changes:
see the [concise-writing](.agents/skills/concise-writing/SKILL.md) skill —
same "why, not what" rule across all of it.
