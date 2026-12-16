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
2. **Holdout tests.** A fresh agent that has only the spec writes acceptance tests into `<git-common-dir>/holdout/<feature>/`. Builders never read or edit them.
3. **Build.** Builders work in worktrees, one partition each, with at most 3 writers. Core table tests come first. No builder edits holdout tests, gate files, or a test to make it pass.
4. **Verify.** A fresh agent gets the spec, the diff and a preview, and never the builders' notes or transcripts. It runs:
   - the holdout tests
   - every path on desktop 1440 and phone 390, in Chromium and WebKit
   - a capped break-it pass

   It writes `<git-common-dir>/merge-logs/verdicts/<sha>.md`, with PASS or FAIL per check, screenshots, and the SHA.
4b. **UX review.** On every major change (a new screen, a room layout, a flow, or a data-changing control), Product Vision runs a fresh Sonnet UX reviewer on a preview of the PR.
   - The preview is a local `vite preview` with demo data. A Cloudflare preview version shares production data.
   - The reviewer walks the common paths at 1440 and 390, in Chromium and WebKit.
   - It checks against the spec, any mocks and the owner's rules.
   - It runs again on main after the merge.
   - Bugs go back as fix items. Taste goes to the owner's queue and does not block.
5. **Fix.** Each FAIL goes back as a specific item. A new SHA needs a new verifier. After 3 rounds it goes to Product Vision.
6. **Gate.** `scripts/merge-pr.sh` merges only when:
   - the verdict is PASS for the head SHA
   - the holdout tests pass
   - no test was deleted, skipped or loosened without approval
7. **Taste.** Product Vision sends taste questions to the owner in batches, with screenshots. Nothing else waits on the owner.
8. **Nightly.** Read-only checks run on production: a UX sweep, a Monarch tie-out and an observability error read. New issues become specs.

## Mechanics
- Verdict file: `<git-common-dir>/merge-logs/verdicts/<head-sha>.md`, with a line reading exactly `Verdict: PASS` or `Verdict: FAIL`.
- Holdouts: `<git-common-dir>/holdout/<feature>/*.e2e.ts`. They run from `apps/web/e2e/holdout/<feature>/`, so imports start with `../../`, and each sets its browser and viewport with `test.use`.
- A PR names its feature with a `feature:<name>` label or a `Feature: <name>` line in its body.
- Every PR that touches `apps/` or `packages/` needs a verdict, fixes included. Nothing skips it. `--owner-approved` clears only gate-file changes and weakened tests.
- Verifier browser runs go through `scripts/verify-slot.sh <command>`, which allows 2 at a time.
- Only the holdout author writes holdouts, and only a verifier writes verdicts. The gate cannot tell who wrote a file, so this rule is on the agents.

## Owner touchpoints
- taste batches
- gate-file approvals
- each production deploy
