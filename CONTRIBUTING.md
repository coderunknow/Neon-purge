# Contributing to NEON PURGE

Thanks for helping improve NEON PURGE.

## Local setup

1. Clone the repo and enter it: `git clone https://github.com/coderunknow/Neon-purge.git && cd Neon-purge`
2. Serve the game: `python3 -m http.server 8080`
3. Open `http://localhost:8080`

## Contribution flow

1. Open or pick an issue (`good first issue` for first-time contributors)
2. Keep changes focused and scoped
3. Test the affected gameplay/UI flow locally
4. Submit a PR with a clear summary and short video/GIF when possible

## What maintainers prioritize

- Gameplay feel and clarity
- Performance and responsiveness
- Mobile and desktop usability
- Bug fixes with reproducible steps

## Pull request checklist

- [ ] I tested my changes locally
- [ ] `node tests/smoke.mjs` passes (CI runs it too)
- [ ] I documented behavior changes (if any)
- [ ] I kept unrelated changes out of this PR
- [ ] I included screenshots/GIF for UI/gameplay changes

## Response expectations

- Initial maintainer response target: within 72 hours
- If no response after 7 days, comment again on the thread
