# Finances

A personal finance platform for one user. It syncs from Monarch, adds specific LLM suggestions, and runs a small LLM-managed stock sleeve on a weekly cadence with human approval.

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
- CI runs lint, typecheck, tests and build. Pull requests from this repo get Cloudflare preview URLs once the Cloudflare secrets are set.
- Merge with `scripts/merge-pr.sh <n>`. It refuses unless checks are green.
- Release Please keeps `CHANGELOG.md` and the version.
