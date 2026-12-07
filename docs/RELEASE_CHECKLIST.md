# Release Checklist

## Before release

- [ ] Confirm core gameplay loop works (start, combat, death/restart)
- [ ] Confirm pause/shop/craft/stats panels are functional
- [ ] Confirm no critical regressions on mobile layout
- [ ] Prepare concise release summary and highlights

## Release execution

- [ ] Tag version consistently (e.g., `v0.4.0`)
- [ ] Publish GitHub release using `.github/release-template.md`
- [ ] Package the playable build (`zip -r neon-purge-vX.Y.Z.zip index.html Assets/`) and **attach the zip to the GitHub Release** — never commit zip artifacts to the repo (they are gitignored; committing them duplicates `index.html` + `Assets/` and doubles clone size)
- [ ] Link any high-priority known issues/workarounds

## After release

- [ ] Share release in target communities
- [ ] Capture traffic/star/fork delta in growth tracker
- [ ] Open follow-up issues from community feedback
