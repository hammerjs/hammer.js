# Releasing Hammer.js

This guide documents how to cut and publish a release of `hammerjs` from `master` or a version release branch (`<X>.<Y>` / `<X>.<Y>.<Z>`, e.g. `2.1.0`) safely.

Distribution artifacts (`hammer.js`, `hammer.mjs`, `hammer.node.mjs`, `hammer.min.js`, `hammer.min.js.map`, `hammer.min.mjs`, `hammer.min.mjs.map`) are **not** committed to git. Instead, publishing a GitHub Release automatically triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which builds, verifies, attaches the distribution files as GitHub Release assets, and publishes the package to npm with provenance via OIDC Trusted Publishing.

## Prerequisites

- **Node.js `^22.13 || ^24 || >=26`** (odd majors such as 23/25 are excluded by Vitest; Node 24 LTS is used in CI; required for ESLint and running the Vitest Browser Mode suite via Playwright)
- Maintain/release access to `hammerjs/hammer.js` on GitHub
- One-time setup of **npm Trusted Publishing (OIDC)** on [`hammerjs` package settings](https://www.npmjs.com/package/hammerjs/access) (no long-lived `NPM_TOKEN` secret required):
  - **Publisher:** GitHub Actions
  - **Organization or user:** `hammerjs`
  - **Repository:** `hammer.js`
  - **Workflow filename:** `release.yml`
  - **Environment name:** *(leave blank)*

## SemVer Policy (`2.x`)

`hammerjs` has millions of weekly installs running against the `2.x` API and UMD distribution bundles:

- **Minor & patch releases (`2.x`)** must keep the public `2.x` API and observable instance properties backwards-compatible (do not `_`-prefix existing `2.x` properties or enable UglifyJS `mangle.properties` on `2.x`), add no new runtime `dependencies`, and emit strictly ES5 output in `hammer.js` / `hammer.min.js` (with an ES2015 module wrapper in `hammer.mjs` / `hammer.min.mjs` / `hammer.node.mjs`). Any deliberate minor-release default or internal behavioral changes (such as `2.1.0`'s LSQ1 velocity tracker, `Swipe` defaults, directed `requireFailure()`, or pairwise blocking replacing `session.curRecognizer`) must be explicitly highlighted under `CHANGELOG.md` migration notes.
- The published npm tarball ships `CHANGELOG.md`, `hammer.js`, `hammer.mjs`, `hammer.node.mjs`, `hammer.min.js`, `hammer.min.js.map`, `hammer.min.mjs`, `hammer.min.mjs.map`, and `src/` (built automatically via `"prepack": "npm run dist"`).

---

## 1. Prepare Release Branch

`release.yml` requires the tagged commit to be reachable from `origin/master` or a version release branch matching `origin/<X>.<Y>` / `origin/<X>.<Y>.<Z>` (for example, `2.1.0`). Make sure all intended PRs are merged and the [GitHub Actions CI workflow](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml) is green on the target branch, then sync locally and verify a clean install, build, lint, typecheck, and test run:

```bash
git checkout master   # or release branch, e.g. 2.1.0
git pull origin HEAD
git status # must be clean

npm ci --ignore-scripts
npm audit      # verify 0 vulnerabilities
npm run build  # builds dist/test bundles, runs ESLint, tsc --noEmit, publint, and Vitest (node + browser + legacy touch)
npm pack --dry-run --ignore-scripts
```

---

## 2. Bump Version and Update Changelog

1. Update the version in `package.json` and `package-lock.json` without creating a git tag yet (replace `X.Y.Z`, e.g. `2.1.0`):
   ```bash
   npm version X.Y.Z --no-git-tag-version
   ```
2. Add a new `### X.Y.Z, YYYY-MM-DD` section at the top of `CHANGELOG.md` summarizing the changes and linking relevant PRs/commits.
3. *(Optional)* Update version references in `README.md` if needed.
4. Commit and push to the target release branch (or merge via a release PR):
   ```bash
   git add package.json package-lock.json CHANGELOG.md
   # Include README.md if updated
   git commit -m "chore(release): vX.Y.Z"
   git push origin HEAD
   ```
5. Wait for the [GitHub Actions CI workflow](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml) to pass on the target branch.

---

## 3. Publish via GitHub Release (Automated)

Open https://github.com/hammerjs/hammer.js/releases/new:

- **Tag:** `vX.Y.Z` (must match `"version"` in `package.json` — the release workflow verifies this and aborts on mismatch)
- **Target:** `master` (or the matching version release branch, e.g. `2.1.0`)
- **Title:** `vX.Y.Z`
- **Description:** Copy the `X.Y.Z` entry from `CHANGELOG.md`.
- **Pre-release:** Check **"Set as a pre-release"** (or use a semver prerelease tag like `vX.Y.Z-rc.1`) to publish to the npm `next` dist-tag instead of `latest`.

Click **Publish release**. GitHub Actions ([`release.yml`](.github/workflows/release.yml)) will automatically:

1. Verify `vX.Y.Z` matches `package.json`'s `"version"` and is contained on `origin/master` or a version release branch.
2. Run `npm ci --ignore-scripts`, `npm audit --audit-level=moderate`, install Playwright browsers (`npx --no-install playwright`), set `SOURCE_DATE_EPOCH` from the tagged commit timestamp, and run `npm run build` (including ESLint, `tsc --noEmit`, and `publint`) across Chromium, Firefox, and WebKit.
3. Verify `hammer.js`, `hammer.mjs`, `hammer.node.mjs`, `hammer.min.js`, `hammer.min.js.map`, `hammer.min.mjs`, `hammer.min.mjs.map`, exact version banners, embedded `Hammer.VERSION`, pack `hammerjs-X.Y.Z.tgz`, and record the combined SHA-256 digest.
4. Check out the exact commit SHA (`github.sha`) in `publish`, re-verify the downloaded dist + tarball SHA-256 digest, and upload the 7 dist files directly to the GitHub Release as downloadable assets.
5. Publish the verified `hammerjs-X.Y.Z.tgz` tarball to npm with `--provenance --ignore-scripts` via OIDC Trusted Publishing (`latest`, or `next` for prereleases).

Confirm the live release after the workflow finishes (and after promoting a prerelease line to a final `latest` release, clean up or advance the `next` dist-tag):

```bash
npm view hammerjs version dist-tags dist.tarball
# After publishing a final release following RCs:
npm dist-tag rm hammerjs next   # or: npm dist-tag add hammerjs@X.Y.Z next
```

---

## 4. Manual Publish Fallback

If you ever need to publish manually from a local machine (with npm 2FA):

```bash
npm run build
npm publish --dry-run --ignore-scripts
npm publish --ignore-scripts # or: npm publish --ignore-scripts --tag next
```

---

## 5. Emergency Rollback

npm blocks `npm unpublish` for widely depended-on packages. If a published version has a regression, immediately roll back the `latest` dist-tag to the previous known-good version (`PREV`) and deprecate the broken release:

```bash
npm dist-tag add hammerjs@PREV latest
npm deprecate hammerjs@X.Y.Z "Regressed — please use PREV or a newer patch release"
```
