# Project rules

- Maintainability is the top goal. Prefer the simplest design that a newcomer can read, with small files, clear names and tests next to code.

- Product choices belong to the owner. Ask with the interview tool. Log each answer as its own file in `docs/decisions/`. Older answers stay in `docs/decisions.md`, which nobody adds to.
- Never commit real financial data. Real observations go in `private/`, which git ignores. Fixtures use synthetic values.
- `packages/core` stays pure: no Cloudflare, fetch or DOM. Apps depend on core, never the reverse.
- Money is integer cents.
- Figures live in core. Every number shown is computed in `packages/core`, including sums, differences, rounding and which rows count. Web and iOS only lay out and format. A boundary test fails on money math in `apps/web`.
- Daily deploys go out at 7 AM without asking when the nightly tests pass. Anything else needs the owner's yes. Preview uploads on pull requests are fine.
- Merge only through `scripts/merge-pr.sh <n>`: it merges the PR with main in a clean worktree, runs the check and Playwright side by side (30 minute limit), posts a `local-ci` status, then squash-merges. One merge runs at a time, so merge in batches: `scripts/merge-pr.sh --ready` tests every open PR that passes the gate together, merges them, and repeats until a round merges nothing. It waits while the machine is overloaded. GitHub's CI run tests every ready PR. A PR whose run at its head is red, missing or incomplete is held. A batch that changes only source, e2e tests, migrations or docs merges on GitHub's green run plus its hidden checks. Every other batch, and every batch that is not green there, runs in full on the lane. A run that hits the time limit with no failing test never turns a PASS into a FAIL. Regular audits run a batch in both places. Two audits in a row that give no comparison pause GitHub's say until one finishes and agrees.
- Every PR merges on a verifier PASS at its head, including PRs that change gate files (scripts, hooks, workflows, lint, type and build config, package.json scripts). No owner approval is needed. Verifiers fail a gate change that loosens a check, skips a test or lets more merge without a test. Use `--dry-run` to test. Logs and traces land in the git dir under `merge-logs`.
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

## Builders

Correctness:

- A figure bug starts as a failing test in `packages/core`, in `rows-add-up.property.test.ts` when it fits. A fix with no failing test first is not done.
- Before changing what a screen shows, search both places with `grep -rin <topic> docs/decisions*` and quote the matching line in the PR.
- Before marking a PR ready, have a fresh subagent that did not write it try to break it with messy data, and fix what it finds. Say in the PR body what it tried.
- Changing an existing test's expected value or assertion needs one line in the PR body saying why. Never merge or delete tests in a fix PR. The merge gate holds such PRs for the owner.
- One transaction or category shows the same figure everywhere. Before pushing, open the change in demo mode and compare the list, the panel, search and the related view.

Speed to merge:

- One issue per PR, under about 300 lines, with a conventional commit title such as `fix(core): ...`. The gate refuses other titles.
- One builder per area. Before starting, list the files open PRs change with `gh pr list --json number,files`. If one changes the same source file, build on its branch or take other work.
- Rebase on main right before pushing, then run the check and only the e2e files you touched.
- Time budgets live only in tests tagged `@timing`, which the default run skips. Wait on a condition, never sleep.
- Gate files (scripts, config, `package.json` scripts) go in their own PR, never in a product PR.

Big changes:

- A change over about 400 lines, or one that moves a figure to a new source, lands as separate PRs: prepare, switch, clean up. The size is a warning and never blocks a PR.
- Prepare adds code that nothing uses yet. Its body has the line `Step: prepare`. It changes no figure, and any changed figure is a FAIL.
- Switch moves the figure on every screen at once, in the smallest PR that can do it.
- Clean up deletes the old code. Open its issue when the switch PR opens, so the old path does not stay.
- Other work builds on the prepare PRs. It does not wait for the switch.
- A PR that changes a figure on purpose names it in its body, for example `Figures: networth.change, budget.total`. The names are networth.current, networth.change, networth.chart, budget.total, budget.rows, bills.total, bills.rows, cashflow.total, cashflow.expected-income, cashflow.rows, cashflow.year, categories.month, categories.year, overview.spending, schedule.carried, schedule.entries, pages.category and pages.merchant. Write names only, never amounts.
- Open a PR as ready, with the `needs-lead` label while it has to wait, so GitHub tests every push. Read that run before asking for a verdict. A PR whose run is red or missing gets no PASS.

App speed:

- A change to list rendering, Review or first load runs the matching `@timing` tests before and after with `E2E_TIMING=1`, and puts both numbers in the PR.

Lean code:

- No size limit fails the build. `npm run build -w @finances/web` prints the sizes. A web PR puts the total and first-load size before and after in its body, and says what took the room when the total grows more than 5 kB.
- Search for an existing component, helper, style or query before writing one, and name in the PR what you reused.
- Add no dependency, option, prop or wrapper that nothing uses yet. Delete what the change makes unused in the same PR.
- A new screen or panel loads when it opens. Nothing new joins the first load.
- After the tests pass, read the diff once only to cut lines, then run the tests again. Never cut a test, a check or an error path to get smaller.
