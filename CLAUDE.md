# Project rules

- Maintainability is the top goal. Prefer the simplest design that a newcomer can read, with small files, clear names and tests next to code.

- Product choices belong to the owner. Ask with the interview tool. Logged answers live in `docs/decisions.md`.
- Never commit real financial data. Real observations go in `private/`, which git ignores. Fixtures use synthetic values.
- `packages/core` stays pure: no Cloudflare, fetch or DOM. Apps depend on core, never the reverse.
- Money is integer cents.
- Figures live in core. Every number shown is computed in `packages/core`, including sums, differences, rounding and which rows count. Web and iOS only lay out and format. A boundary test fails on money math in `apps/web`.
- Production deploys need the owner's yes each time. Preview uploads on pull requests are fine.
- CI runs locally. Merge only through `scripts/merge-pr.sh <n>`: it merges the PR with main in a clean worktree, runs the check and Playwright side by side (20 minute limit), posts a `local-ci` status, then squash-merges. One merge runs at a time, so merge in batches: `scripts/merge-pr.sh --ready` tests every open PR that passes the gate together, merges them, and repeats until a round merges nothing. It waits while the machine is overloaded. GitHub Actions workflows run only by hand.
- A PR that changes gate files (scripts, hooks, workflows, lint, type and build config, package.json scripts) is refused unless the owner approves and you pass `--owner-approved`. Use `--dry-run` to test. Logs and traces land in the git dir under `merge-logs`.
- A pre-push hook runs lint and typecheck. `npm install` wires it up.
- Workstreams own disjoint paths. See `docs/ownership.md`.
- Check everything with `npx -y -p node@24 -- npm run check`.
- Shared helpers live in one place: dates and money formatting in `packages/core`, request parsing in `apps/api/src/parse.ts`, OAuth rows in `apps/api/src/db/oauth-store.ts`. Use them, don't copy them.
- UI work is not done until you have used it in a browser (hover, click, type, resize) and the Playwright suite in `apps/web/e2e` covers the interaction. `scripts/merge-pr.sh` runs it before every merge.
- Run only the e2e files your change touches, for example `npx playwright test e2e/budget.e2e.ts`. Leave the full suite to `scripts/merge-pr.sh`. Parallel sessions running it at once overload the machine.

## Cloud lanes

- Run any command longer than 2 minutes in the background with output to a file, and wait for it to finish. Never loop on sleep and tail.
- Subagents that only run tests or rebases and report back use model haiku.
- Queue cap: with more than 15 open non-draft PRs, open no new PR. Fix FAILed, conflicting and `Moved to draft` PRs instead: fix the cause, push with `--force-with-lease`, mark ready, and say what changed.
- Before pushing, run `npx -y -p node@24 -- npm run check`. Verifiers run it on the PR merged with main and fail a PR that breaks it.
- Never ask or notify the owner: no questions, no push notifications. Put open questions in the PR or issue and move on.
- An issue that names no test you can find is not yours to guess at: comment what you searched, remove your claim, and take the next one.
