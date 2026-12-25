# Tool contract version 3

2026-12-24, lead, by docs/adr/0001-objects-commands-and-agents.md, which asks for a new version when an output breaks. PR #1353.

- An unknown balance is `null`, never 0, in `list_accounts` and `get_net_worth`.
- The tool contract goes from version 2 to 3 for it.
- The version is a snapshot in the repo. Nothing reads it at run time.
- `cash_cents` in `get_holdings` is `null` when it is not known. It is under version 3 and needs no version 4.
- Replaces: version 2 as the fixed version.
