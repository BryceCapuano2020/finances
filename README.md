# Finances

A personal finance platform for one user. It syncs bank data through Plaid, categorizes it with your rules, and flags budget drift, idle cash and data cleanup.

## Layout

- `packages/core` holds pure domain logic with no platform code.
- `apps/api` is a Hono API on Cloudflare Workers.
- `apps/web` is a React and Vite app served as Worker static assets.
- `docs` holds research, product decisions and design notes.

## Develop

Requires Node 24 (see `.nvmrc`).

```bash
npm install
npm run check
```

## Workflow

- Branch from `main`, open a pull request, and use a conventional commit title.
- CI runs locally. `scripts/merge-pr.sh <n>` runs lint, typecheck, tests, build and Playwright on the pull request merged with main, then merges it. A pre-push hook runs the fast checks. GitHub Actions workflows run only by hand.
- Merge with `scripts/merge-pr.sh <n>`. It refuses unless checks are green.
- Release Please keeps `CHANGELOG.md` and the version.
