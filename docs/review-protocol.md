# Review protocol

The owner decides taste. Agents check everything else, and no agent grades its own work.

## Freeze
No new features merge until the gate runs. Fixes, the Chase confirm repair and the gate itself continue. Open feature PRs wait for a verifier PASS.

## Figures live in core
Every number shown is computed in `packages/core`, including sums, differences, rounding and which rows count. Web and iOS only lay out and format what core returns. A boundary test fails on money math in `apps/web`. Its allowlist of old files only shrinks.

## Per feature
Every subagent runs on Sonnet.

1. **Spec.** Product Vision writes `private/specs/<feature>.md`:
   - checks written as "when X, then Y", each one visible in a browser
   - a definition table per figure, with every place the figure must match
   - user paths, step by step
   - hard cases: empty, pending, refund, transfer, long name, zero, huge, phone, keyboard, WebKit
   - speed budgets: 100, 200 and 300 ms
   - taste questions, marked as such
2. **Holdout tests.** A fresh agent that has only the spec writes acceptance tests into `holdout/<feature>/` of the private `BryceCapuano2020/finances-verify` repo and pushes them. Builders never read or edit them.
3. **Build.** Builders work in worktrees, one partition each, with at most 3 writers. Core table tests come first. No builder edits holdout tests, gate files, or a test to make it pass.
4. **Verify.** A fresh cloud session gets the spec, the diff and a preview, and never the builders' notes or transcripts. It starts in `finances` with `finances-verify` attached and runs `verify.sh <sha> <feature>` there: the check, then core, API and e2e holdouts in both browsers. The full e2e suite and speed budgets are left to the merge. It also runs:
   - the holdout tests
   - every path on desktop 1440 and phone 390, in Chromium and WebKit
   - a capped break-it pass

   It pushes `verdicts/<sha>.md` to `finances-verify`, with PASS or FAIL per check and the SHA.
4b. **UX review.** On every major change (a new screen, a room layout, a flow, or a data-changing control), Product Vision runs a fresh Sonnet UX reviewer on a preview of the PR.
   - The preview is a local `vite preview` with demo data. A Cloudflare preview version shares production data.
   - The reviewer walks the common paths at 1440 and 390, in Chromium and WebKit.
   - It checks against the spec, any mocks and the owner's rules.
   - It runs again on main after the merge.
   - Bugs go back as fix items. Taste goes to the owner's queue and does not block.
5. **Fix.** Each FAIL goes back as a specific item. A new SHA needs a new verifier. After 3 rounds it goes to Product Vision.
6. **Gate.** `scripts/merge-pr.sh --ready` tests every ready PR in one batch. It merges a PR only when:
   - the verdict is PASS for the head SHA
   - the holdout tests pass
   - no test was deleted, skipped or loosened without approval
7. **Taste.** Product Vision sends taste questions to the owner in batches, with screenshots. Nothing else waits on the owner.
8. **Nightly.** A cloud scheduled task runs every feature's holdouts against `main` at 3 AM and pushes `verdicts/nightly-<date>.md` to `finances-verify`. A failure there is a regression and gets fixed first. `scripts/flaky.sh` lists the e2e tests that flaked or failed in merge runs, and the top ones get fixed. Read-only checks also run on production: a UX sweep, a Monarch tie-out and an observability error read. New issues become specs.

## Mechanics
- Verdict file: `verdicts/<head-sha>.md` in `finances-verify`, or `<git-common-dir>/merge-logs/verdicts/<head-sha>.md` for a local verifier, with a line reading exactly `Verdict: PASS` or `Verdict: FAIL`.
- Holdouts: `holdout/<feature>/` in `finances-verify`. `merge-pr.sh` syncs that repo into `<git-common-dir>/finances-verify` and falls back to `<git-common-dir>/holdout/`. `*.e2e.ts` files run from `apps/web/e2e/holdout/<feature>/`, so imports start with `../../`, and each sets its browser and viewport with `test.use`.
- A PR names its feature with a `feature:<name>` label or a `Feature: <name>` line in its body.
- Every PR needs a verdict, fixes and scripts-only changes included. Nothing skips it. A PR that changes gate files or test counts merges on the same PASS. The verifier fails one that loosens a check, skips a test or lets more merge without a test.
- Local verifier browser runs go through `scripts/verify-slot.sh <command>`, which allows 2 at a time. Cloud verifiers need no slot.
- Only the holdout author writes holdouts, and only a verifier writes verdicts. The gate cannot tell who wrote a file, so this rule is on the agents.

## Owner touchpoints
- taste batches
- daily check-ins
- each production deploy
