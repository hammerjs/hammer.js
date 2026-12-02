# Releasing Hammer.js

This guide documents how to cut and publish a release of `hammerjs` from `master` (or a version release branch) safely.

Distribution artifacts (`dist/`) are **not** committed to git. Instead, publishing a GitHub Release automatically triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which builds, verifies SHA-256 digests, attaches the distribution files as GitHub Release assets, and publishes the package to npm with provenance via OIDC Trusted Publishing.

## Prerequisites

- **Node.js >= 22.18.0** (Node 24 is used in CI; required for `tsdown`, `oxlint`, TypeScript 7, and Vitest Browser Mode via Playwright across Chromium, Firefox, and WebKit)
- Maintain/release access to `hammerjs/hammer.js` on GitHub
- One-time setup of **npm Trusted Publishing (OIDC)** on [`hammerjs` package settings](https://www.npmjs.com/package/hammerjs/access) (no long-lived `NPM_TOKEN` secret required):
  - **Publisher:** GitHub Actions
  - **Organization or user:** `hammerjs`
  - **Repository:** `hammer.js`
  - **Workflow filename:** `release.yml`
  - **Environment name:** *(leave blank)*

## SemVer Policy (`3.x`)

`hammerjs@3.x` targets **Baseline Widely available** browsers (`Chrome >= 111`, `Edge >= 111`, `Firefox >= 114`, `Safari >= 16.4`, `iOS >= 16.4`) using TypeScript source, pure ESM (`"type": "module"`), native Pointer Events, and native CSS `touch-action`:

- **Minor & patch releases (`3.x`)** must be strictly backwards-compatible: no breaking API or TypeScript declaration changes, no behavioral regressions in recognizer semantics, no new runtime `dependencies`, and **ES2022** output in `dist/index.js`, `dist/hammer.global.js`, and `dist/hammer.global.min.js`.
- The published npm tarball ships `dist/` (`index.js`, `index.js.map`, `index.d.ts`, `hammer.global.js`, `hammer.global.js.map`, `hammer.global.min.js`, `hammer.global.min.js.map`, `hammer.global.d.ts`), `CHANGELOG.md`, and `MIGRATION.md` (built automatically via `"prepack": "npm run dist"`).
- Legacy ES5 / Touch+Mouse fallback maintenance remains on the `2.x` line; `release.yml` automatically publishes lower-major maintenance releases under `legacy-<major>` so they cannot overwrite `latest`.

---

## 1. Prepare the Release Branch

Make sure all intended PRs are merged and the [GitHub Actions CI workflow](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml) is green, then sync locally and verify a clean install, typecheck, lint, build, and test run:

```bash
git checkout master
git pull origin master
git status # must be clean

rm -rf node_modules
npm ci
npx playwright install chromium firefox webkit
npm audit --audit-level=moderate
VITEST_BROWSERS=chromium,firefox,webkit npm run build  # lint, dist, typecheck, publint, and Vitest (Node + Chromium, Firefox, WebKit)
npm pack --dry-run --ignore-scripts
```

---

## 2. Bump Version and Update Changelog

1. Update the version in `package.json` and `package-lock.json` without creating a git tag yet (replace `X.Y.Z`, e.g. `3.0.0`):
   ```bash
   npm version X.Y.Z --no-git-tag-version
   ```
2. Add a new `### X.Y.Z, YYYY-MM-DD` section at the top of `CHANGELOG.md` summarizing the changes and linking relevant PRs/commits.
3. *(Optional)* Update version references in `README.md` if needed.
4. Commit and push (or merge via a release PR):
   ```bash
   git add package.json package-lock.json CHANGELOG.md
   # Include README.md if updated
   git commit -m "chore(release): vX.Y.Z"
   git push origin master
   ```
5. Wait for the [GitHub Actions CI workflow](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml) to pass.

---

## 3. Publish via GitHub Release (Automated)

Open https://github.com/hammerjs/hammer.js/releases/new:

- **Tag:** `vX.Y.Z` (must match `"version"` in `package.json` — the release workflow verifies this and aborts on mismatch)
- **Target:** `master` (or the release branch, e.g. `3.0.0`)
- **Title:** `vX.Y.Z`
- **Description:** Copy the `X.Y.Z` entry from `CHANGELOG.md`.
- **Pre-release:** Check **"Set as a pre-release"** (or use a semver prerelease tag like `v3.0.0-alpha.1`) to publish to the npm `next` dist-tag instead of `latest`.

Click **Publish release**. GitHub Actions ([`release.yml`](.github/workflows/release.yml)) will automatically:

1. Verify `vX.Y.Z` matches `package.json`'s `"version"` and commit ancestry.
2. Run `npm ci`, `npm audit --audit-level=moderate`, `npx playwright install --with-deps chromium firefox webkit`, and `npm run build` (`lint`, `dist`, `typecheck`, `publint`, and Vitest across Node, Chromium, Firefox, and WebKit).
3. Verify all `dist/` artifacts, embedded version banners, `.d.ts` declarations, and compute a cross-job SHA-256 digest.
4. Re-verify the SHA-256 digest in the `publish` job, upload `dist/index.js`, `dist/index.d.ts`, `dist/hammer.global.js`, `dist/hammer.global.min.js`, `dist/hammer.global.min.js.map`, and `dist/hammer.global.d.ts` as GitHub Release assets.
5. Publish `hammerjs@X.Y.Z` to npm with `--provenance` via OIDC Trusted Publishing (`latest`, `next` for prereleases, or `legacy-<major>` for maintenance majors).

Confirm the live release after the workflow finishes:

```bash
npm view hammerjs version dist-tags dist.tarball
```

---

## 4. Manual Publish Fallback

If you ever need to publish manually from a local machine (with npm 2FA):

```bash
VITEST_BROWSERS=chromium,firefox,webkit npm run build
npm publish --dry-run
npm publish # or: npm publish --tag next (use --tag legacy-<major> for lower-major maintenance releases)
```

---

## 5. Emergency Rollback

npm blocks `npm unpublish` for widely depended-on packages. If a published version has a regression, immediately roll back the `latest` dist-tag to the previous known-good version (`PREV`) and deprecate the broken release:

```bash
npm dist-tag add hammerjs@PREV latest
npm deprecate hammerjs@X.Y.Z "Regressed — please use PREV or a newer patch release"
```
