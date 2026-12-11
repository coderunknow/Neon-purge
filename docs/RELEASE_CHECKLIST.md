# Release Checklist

## Before release

- [ ] Confirm core gameplay loop works (start, combat, death/restart)
- [ ] Confirm pause/shop/craft/stats panels are functional
- [ ] Confirm no critical regressions on mobile layout (Playwright emulation; physical devices NOT RUN for v1.0.0)
- [ ] `npm ci && npm run smoke && npm test && npm run build` all pass
- [ ] `npm audit --audit=moderate` reports 0 vulnerabilities
- [ ] Version consistent: `package.json` version == runtime `GAME_VERSION` in `index.html` == release tag
- [ ] Prepare concise release summary and highlights (see `.github/release-template.md`)

## Optional GitHub Pages publishing (disabled by owner decision)

Production is served through Vercel. Follow these steps only if the owner chooses to enable GitHub Pages as an additional or replacement host.

- [ ] Settings → Pages → Build and deployment → Source: **GitHub Actions**
- [ ] Settings → Actions → General → Workflow permissions: **Read and write** (needed by `actions/deploy-pages`)
- [ ] The production build is verified by CI *before* the `dist/` artifact is uploaded — an unverified build is never deployed
- [ ] `dist/` is gitignored and never committed; release zips are attached to the GitHub Release, never committed

## Release execution

- [ ] Tag version consistently (e.g., `v1.0.0`) — tag created only after the replacement PR has merged
- [ ] Package the playable build (`zip -r neon-purge-vX.Y.Z.zip index.html Assets/`) and **attach the zip to the GitHub Release** — never commit zip artifacts to the repo (they are gitignored; committing them duplicates `index.html` + `Assets/` and doubles clone size)
- [ ] Publish GitHub release using `.github/release-template.md`
- [ ] Link any high-priority known issues/workarounds

## After release

- [ ] Share release in target communities
- [ ] Capture traffic/star/fork delta in growth tracker
- [ ] Open follow-up issues from community feedback
