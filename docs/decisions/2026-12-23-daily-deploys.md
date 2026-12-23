# Daily deploys need no question

2026-12-23, owner: "automatic 7 am deploys, no need for me".

- The version the nightly tested goes live at 7 AM Pacific when the nightly gate passes. Nobody asks first.
- A failure in the release checks stops it. So does a migration that changes or removes data.
- Any other production deploy, remote change or secret needs the owner's yes each time.
- A new or changed screen still needs the owner's look before it merges.
- Replaces: "Production deploys need the owner's yes each time" in `CLAUDE.md`.
