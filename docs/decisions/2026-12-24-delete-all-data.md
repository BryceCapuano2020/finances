# Delete all data

2026-12-24, default from the roadmap item "Production grade, delete all data". The owner has not seen the screen yet.

- Settings, Data can delete everything the app holds. It cannot be undone.
- "Cannot be undone" is true for the app. Cloudflare can restore the database for up to 30 days (7 on its free plan), and exports made earlier stay where they were saved. The screen says the first behind Details.
- It asks the person to type DELETE. This is the one exception to "Destructive and bulk actions show an Undo toast instead of a confirm or a native dialog" in `../decisions.md`, because nothing is left to undo from.
- The dialog offers the JSON export before the delete.
- Every bank is unlinked at Plaid, then the assistant sign-in store (`OAUTH_KV`) is emptied, then the rows go. A bank Plaid refuses stops the delete until the person tries again or leaves that bank linked.
- Assistants cannot do this. It is a deliberate exception to assistants doing what the app does: text from banks reaches them, so no tool may delete everything.
- Only a person signed in to the web app can call it. A service token is refused.
- It keeps the benchmark prices and the delete's own locks and time stamp. Neither holds anything about the person.
