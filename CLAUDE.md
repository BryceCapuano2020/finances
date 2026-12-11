# Project rules

- Maintainability is the top goal. Prefer the simplest design that a newcomer can read, with small files, clear names and tests next to code.

- Product choices belong to the owner. Ask with the interview tool. Logged answers live in `docs/decisions.md`.
- Never commit real financial data. Real observations go in `private/`, which git ignores. Fixtures use synthetic values.
- `packages/core` stays pure: no Cloudflare, fetch or DOM. Apps depend on core, never the reverse.
- Money is integer cents.
- Production deploys need the owner's yes each time. Preview uploads on pull requests are fine.
- Branch protection is unavailable on this plan. Merge only through `scripts/merge-pr.sh`.
- Workstreams own disjoint paths. See `docs/ownership.md`.
