# Project rules

- Maintainability is the top goal. Prefer the simplest design that a newcomer can read, with small files, clear names and tests next to code.

- Product choices belong to the owner. Ask with the interview tool. Logged answers live in `docs/decisions.md`.
- Never commit real financial data. Real observations go in `private/`, which git ignores. Fixtures use synthetic values.
- `packages/core` stays pure: no Cloudflare, fetch or DOM. Apps depend on core, never the reverse.
- Money is integer cents.
- Production deploys need the owner's yes each time. Preview uploads on pull requests are fine.
- Branch protection is unavailable on this plan. Merge only through `scripts/merge-pr.sh`.
- Workstreams own disjoint paths. See `docs/ownership.md`.
- Check everything with `npx -y -p node@24 -- npm run check`.
- Shared helpers live in one place: dates and money formatting in `packages/core`, request parsing in `apps/api/src/parse.ts`, OAuth rows in `apps/api/src/db/oauth-store.ts`. Use them, don't copy them.
- UI work is not done until you have used it in a browser (hover, click, type, resize) and the Playwright suite in `apps/web/e2e` covers the interaction. CI runs it on every PR.
