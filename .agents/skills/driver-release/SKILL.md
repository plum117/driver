---
name: driver-release
description: >-
  Release edgedriver, geckodriver, safaridriver, @wdio/mobilecli-driver or
  @wdio/mobilecli-service to npm with "Prepare Release", the version PR and
  "NPM Publish", and follow up in webdriverio. Use when picking a release
  type, preparing, approving or checking a release, or when a fix must reach
  WebdriverIO 9.
metadata:
  internal: true
---

# Release a driver package

"Prepare Release"
([prepare-release.yml](../../../.github/workflows/prepare-release.yml)) bumps
`package.json` and opens a version PR. Its merge starts "NPM Publish"
([release.yml](../../../.github/workflows/release.yml)), which waits for a
`release` approval, then publishes with npm trusted publishing (OIDC), tags
`<driver>@<version>` on the merge commit (`@wdio/mobilecli-driver@<version>`
and `@wdio/mobilecli-service@<version>` for the mobilecli packages), and
creates the GitHub release.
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
- No `release/*` PR is open, and each `package.json` version has its
  `<driver>@<version>` tag. "Prepare Release" stops if not: approve or re-run
  the waiting "NPM Publish" run first.

## 3. Prepare, review, merge

1. Run "Prepare Release" with the chosen `releaseType`, and `driver: all`
   (only packages changed since their last tag) or one driver.
2. In the version PR, read the versions and the release notes preview. To
   stop, close the PR and delete its branch; nothing is published.
3. Squash merge it when the `build (<os>, 24)` checks pass.

## 4. Approve, then check

1. In the newest "NPM Publish" run, click **Review deployments**, select
   `release`, and approve. Only a `project-publishers` member can approve.
2. If a job fails, click **Re-run failed jobs**: each step skips itself when
   it is already done.

For each released package:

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

## The mobilecli packages

`@wdio/mobilecli-driver` and `@wdio/mobilecli-service` are released with the
same workflows. What differs from the browser drivers:

- **First release:** `driver: all` skips a mobilecli package that has no tag
  yet, so that a release of a browser driver does not publish it. Run "Prepare
  Release" once per package, by name, the driver first. The merge of the pull
  request that adds a package does not publish it. Before the first release,
  npm needs a trusted publisher for the package (this repo, `release.yml`,
  environment `npm`): without one the publish step fails.
- **Order:** the driver first, then the service. `driver: all` keeps that
  order. The service has the driver as an optional peer dependency: when a
  driver release leaves the range of `peerDependencies` in
  `packages/mobilecli-service/package.json`, widen it in the same pull request
  as the change that needs it.
- **Release type:** both are in beta on `0.x`. A change that breaks a test or
  a config is a `minor`, anything else a `patch`. `@wdio/*`, `webdriver` and
  `webdriverio` follow the WebdriverIO major: a new one is a breaking change.
- **Check:** `npm view @wdio/mobilecli-driver@<version> version engines dependencies`,
  and for the service also `peerDependencies`: no range may say `workspace:`.
- **Docs on webdriver.io:** after a driver release, open a webdriverio PR that
  sets `docsSha` in `infra/docs/src/mobilecliDocs.ts` to the release commit.
  webdriver.io shows the pages of `packages/mobilecli-driver/docs` and the
  support list `docs/support.json` of that commit, so a docs change is not
  live before this. The page of the service is its README on `main`.
- WebdriverIO does not depend on these packages, so step 5 does not apply.

## WebdriverIO 9 fixes

WebdriverIO 9 uses edgedriver and geckodriver 6.x / 7.x and safaridriver
1.x / 2.x. The workflow checks out `main` only, so a 6.x / 7.x release needs a
maintenance branch from the last `<driver>@6.*` / `@7.*` tag and a workflow
that releases that branch. Ask a maintainer before you create either.
