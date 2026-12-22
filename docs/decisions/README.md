# Decisions

Each new decision is its own file in this folder, so two pull requests never edit the same lines. Older decisions stay in `../decisions.md`. Nobody adds to that file.

Name the file `YYYY-MM-DD-topic.md`, for example `2026-12-21-day-totals.md`:

```markdown
# Day totals

2026-12-21, owner. Issue #123.

- A day total is the sum of the rows shown under it.
- Replaces: "Day totals round on their own" in `../decisions.md`.
```

- The second line says who decided: the owner, or a logged rule such as Monarch parity.
- Add a `Replaces` line only when the decision changes an older one. The newer decision wins.
- Search both places before changing what a screen shows: `grep -rin "day total" docs/decisions*`.
