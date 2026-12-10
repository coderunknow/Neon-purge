# GitHub Pages Deployment — Recovery & Rollback Procedure

## Overview

**Current state (2026-12-10):** the repository owner keeps GitHub Pages
**disabled**. Production is served by Vercel: the Vercel project `neon-purge` is
linked to this repository with production branch `main`, and Vercel also builds
PR previews. Until Pages is enabled, the Pages workflow records a notice and
skips its deploy job; the workflow remains green.

**Which host serves production after Pages is re-enabled is an owner decision.**
This repository does not set it. Whether Vercel production continues is not
established here. Verify which host is live before any rollback.

**Rollback for the Vercel production host is not covered by this repository.**
The Vercel steps need owner-provided instructions; they are not inferred here.

The Pages procedure below applies **only if GitHub Pages is enabled**
(Settings → Pages → Source: GitHub Actions). When it is enabled, production
deployment occurs **only**
after all CI quality gates pass (smoke checks, the jsdom unit suite, build,
version consistency, npm audit, Playwright E2E across Chromium/Firefox/WebKit +
mobile/tablet). See docs/TESTING.md for the current counts.

## Deployment Flow

1. PR merges to `main` → CI workflow runs on `push`
2. CI succeeds → `pages.yml` triggers on `workflow_run`
3. `pages.yml` re-verifies quality gates locally, builds `dist/`,
   uploads to Pages via `upload-pages-artifact` + `deploy-pages`
4. When Pages is enabled, the post-deployment smoke test validates HTTP 200 +
   asset loading on the live Pages URL; when disabled, the deploy and smoke-test
   jobs are skipped.

## Rollback Procedure

### Option A: Revert the commit (recommended)

If a merged commit to `main` introduces a production-breaking issue:

1. **Revert the commit** on `main`:
   ```bash
   git revert <bad-commit-sha>
   git push origin main
   ```
2. CI runs on the revert commit → if green and Pages is enabled, `pages.yml`
   deploys the reverted build to Pages. If Pages remains disabled, that workflow
   skips; Vercel rollback is managed separately by the owner.
3. If Pages deployed, verify the live site at the Pages URL.

### Option B: Manual redeploy of a known-good commit

If reverting is not possible and you need to redeploy a specific known-good
commit:

1. Fetch the latest `main`:
   ```bash
   git fetch origin main
   ```
2. Create a **new commit on top of `main`** that undoes only the change that
   broke the deploy. Do **not** `git push origin <sha>:main`: GitHub rejects that
   as a non-fast-forward push whenever `<sha>` is not a descendant of `main`, and
   `--force` is a bad idea on a protected deploy branch.

   Also do **not** restore the whole tree from the known-good commit
   (`git restore --source=<sha> -- .`). That reverts every fix landed since that
   commit and deletes any file added after it — including unrelated work — and CI
   will happily deploy the result. Restore only the paths you actually need:

   ```bash
   git checkout origin/main -B pages-rollback
   # Preferred: invert exactly the commit that broke the deploy.
   git revert --no-edit <bad-sha>
   # Or, if the damage is confined to specific paths, restore just those:
   git restore --source=<known-good-sha> --staged --worktree -- index.html
   git commit -m "chore(pages): restore index.html from <known-good-sha>"
   git push origin pages-rollback:main
   ```

   This produces a fast-forward commit that GitHub accepts, and history is kept
   so the rollback can itself be reverted. Open it as a PR if `main` is
   protected, so CI gates it like any other change.
3. CI runs → `pages.yml` deploys only when CI is green and Pages is enabled. With Pages disabled, the workflow posts a notice and skips deployment.

### Option C: Manual workflow_dispatch

If the `workflow_run` trigger fails (e.g., CI passed but Pages didn't
deploy), use the manual dispatch from the GitHub Actions tab:

1. Go to: Actions → "Deploy to GitHub Pages" → "Run workflow"
2. Select branch: `main`
3. Click "Run workflow"
4. If Pages is enabled, `pages.yml` re-verifies quality gates and deploys; otherwise it records the disabled state and skips.

## Verification After Deploy

After any GitHub Pages deployment, confirm the Pages site below (these checks do not verify Vercel):

```bash
# 1. Entry point responds
curl -s -o /dev/null -w "%{http_code}" https://<user>.github.io/Neon-purge/

# 2. Assets load
curl -s -o /dev/null -w "%{http_code}" https://<user>.github.io/Neon-purge/Assets/Favela%20Cyberware.m4a

# 3. .nojekyll is present (prevents Jekyll processing)
curl -s -o /dev/null -w "%{http_code}" https://<user>.github.io/Neon-purge/.nojekyll
```

## Settings to Confirm (One-Time, in GitHub Repo Settings)

- **Optional: Settings → Pages → Build and deployment → Source**: `GitHub Actions`

  Enable this only if the owner chooses GitHub Pages as an additional or replacement
  host. While it is disabled, the workflow posts a notice and skips deployment rather
  than invoking `actions/deploy-pages`. Confirm the setting from the CLI:

  ```bash
  gh api repos/<owner>/<repo>/pages   # 404 => Pages is NOT enabled
  ```

- **Settings → Actions → General → Workflow permissions**: `Read and write`
  (required by `actions/deploy-pages@v4`)
- No `CNAME` file in the repository (project-site hosting, no custom domain)

## What to Do If Deploy Fails

| Symptom | Likely Cause | Action |
|---------|-------------|--------|
| `pages.yml` doesn't trigger | CI workflow not named "CI" | Check `.github/workflows/ci.yml` `name:` field |
| **Deploy step fails with `Failed to create deployment (status: 404)` after a positive preflight** | Pages was disabled or changed between preflight and deploy | Re-check Settings → Pages → Source = `GitHub Actions`, then re-run the workflow. A 404 seen by preflight is treated as the expected disabled state and skips the deploy. |
| Deploy succeeds but site shows 404 | `.nojekyll` missing | Build writes `.nojekyll` to `dist/`; verify build step ran |
| Deploy succeeds but assets 404 | Wrong base path | All asset references are relative; no base path needed |
| Post-deployment smoke test fails | Pages propagation delay | Wait 1-2 minutes, re-run `workflow_dispatch` |
| `npm audit` finds vulnerabilities | Dependency issue | Fix dependencies, merge fix, CI will re-deploy |

## Never Do

- **Never** commit `dist/` to the repository (it is gitignored)
- **Never** commit `index.zip` or build artifacts
- **Never** deploy directly from a branch other than `main`
- **Never** skip the post-deployment smoke test for an enabled Pages deployment
- **Never** create a GitHub Release tag before PR #4 merges (per user constraints)
