---
name: driver-release
description: >-
  Release edgedriver, geckodriver or safaridriver to npm with "Prepare
  Release", the version PR and "NPM Publish", and follow up in webdriverio.
  Use when picking a release type, preparing, approving or checking a release,
  or when a fix must reach WebdriverIO 9.
metadata:
  internal: true
---

# Release a driver package

"Prepare Release"
([prepare-release.yml](../../../.github/workflows/prepare-release.yml)) bumps
`package.json` and opens a version PR. Its merge starts "NPM Publish"
([release.yml](../../../.github/workflows/release.yml)), which waits for a
`release` approval, then publishes with npm trusted publishing (OIDC), tags
`<driver>@<version>` on the merge commit, and creates the GitHub release.
Publishing from a laptop with `npm publish` bypasses provenance; release
through the workflows only.

## 1. Pick the release type

WebdriverIO's `@wdio/utils` pins one driver major per WebdriverIO major (the
table under [Compatibility](../../../README.md#compatibility)). A new driver
major reaches WebdriverIO users only after webdriverio widens that range.

| The change | Type |
|---|---|
| Raises `engines`, narrows the `@wdio/logger` peer range, removes an export, option or env var | `major` |
| Adds an option, export or env var | `minor` |
| Fixes behavior | `patch` |

`@wdio/logger` stays a peer dependency: a second logger copy empties the
WebdriverIO log file.

## 2. Check before the run

- `main` is green on every CI job, including the push-only rows on the `engines` floors (22.23.4, 24.22.1, 26.12.1).
- Each `package.json` version has its `<driver>@<version>` tag. "Prepare
  Release" stops if not: approve or re-run the waiting "NPM Publish" run first.
- A run while its version PR is open updates that PR (it selects and bumps
  from the current `main` again); it does not open a second one.

## 3. Prepare, review, merge

1. Run "Prepare Release" with the chosen `releaseType`, and `driver: all`
   (only packages changed since their last tag) or one driver.
   It waits for a release approval, the same as "NPM Publish": click
   **Review deployments** on the run. A release needs 2 approvals.
2. In the version PR, read the versions and the release notes preview. To
   stop, close the PR and delete its branch; nothing is published.
3. If a `feat`, `fix` or breaking PR merges on `main` before the version PR,
   run "Prepare Release" again to update it.
4. Squash merge it when the `build (<os>, 24)` checks pass. These checks come
   from the CI run that "Prepare Release" starts. Do not approve the
   `pull_request` runs of the version PR ("action_required"): they make new
   checks with the same names, and the PR then waits for them.

## 4. Approve, then check

1. In the newest "NPM Publish" run, click **Review deployments**, select
   `release`, and approve. Only a `project-publishers` member can approve.
2. If a job fails, click **Re-run failed jobs**: each step skips itself when
   it is already done.

For each released package (npm can show a new version about 3 minutes after
"Published package"; an E404 just after the publish is normal):

- `npm view <driver>@<version> version engines peerDependencies`, and the
  npm page shows provenance.
- `git fetch --tags && git rev-parse <driver>@<version>^{commit}` is the
  merge commit of the version PR.
- The GitHub release exists. A `feat!` commit puts a "BREAKING CHANGES" section
  in it: edit the text so a user can act on it.

## 5. Follow up in webdriverio (major only)

After the publish, open a webdriverio PR that moves the ranges in
`packages/wdio-utils/package.json` (all three drivers) and
`packages/wdio-browser-runner/package.json` (`geckodriver`) to the new major.
Before that PR, its CI cannot install a version that is not on npm.

## WebdriverIO 9 fixes

WebdriverIO 9 uses edgedriver and geckodriver 6.x / 7.x and safaridriver
1.x / 2.x. The workflow checks out `main` only, so a 6.x / 7.x release needs a
maintenance branch from the last `<driver>@6.*` / `@7.*` tag and a workflow
that releases that branch. Ask a maintainer before you create either.
