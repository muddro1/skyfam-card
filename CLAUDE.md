# SkyFam card

The card is one file, `dist/skyfam-card.js` (no build step). Tests: `npm test` (Playwright, see `test/`).

## Before every commit

1. Run `npm test`; it must pass.
2. Review the uncommitted diff with **both** `/code-review` and `/ponytail:ponytail-review`, each in its own new agent (run them in parallel). The agents report only: they don't edit, commit or post.
3. Fix what they find (or tell the user why a finding is skipped), re-run `npm test`, then commit.

Skip step 2 only for docs-only or CHANGELOG-only commits.

## Releases

Work on `dev`. Ship betas as `vX.Y.Z-beta.N` HACS pre-releases (`SKYFAM_VERSION` at the top of the card). Bump the version only for the first change after the previous one was pushed: unpushed commits keep the same version. A full release goes to `main` only after the user approves it; CHANGELOG notes are added then.
