# Tool contract version 4

2026-12-25, lead, by docs/adr/0001-objects-commands-and-agents.md, which asks for a new version when an output breaks.

- An average an assistant reads is `null` when it cannot be told, never 0. So is a gap or drift against one.
- The tool contract goes from version 3 to 4 for it.
- The version is a snapshot in the repo. Nothing reads it at run time.
- Replaces: version 3 as the fixed version.
