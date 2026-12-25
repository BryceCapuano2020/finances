# Unnamed holding

2026-12-25, lead. Pull request #1394.

- A holding with no ticker and no name reads "Unnamed holding" on screen and in `get_holdings`. A second one reads "Unnamed holding 2".
- The export keeps the bank's id for it as `security_id`, so two unnamed ones can be told apart. `get_holdings` has no id field.
- Replaces: the bank's id as a name.
