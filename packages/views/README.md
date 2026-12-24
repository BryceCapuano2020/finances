Screen text and layout shared by web and iOS. Every figure comes from `@finances/core`.
Print a view with Node 24 from the repo root: `node packages/views/scripts/print-view.ts <household.json> <yyyy-mm-dd> <view> ['<params json>']`. The household file has the shape of `/api/snapshot`.

## Older and longer reads

A view that needs rows the app has not loaded returns `longer: { from }`. Fetch `/api/snapshot?from=<from>&to=<today>` and pass the reply as the `longer` param, or the string `"failed"`. Until then the view leaves out what would be wrong without those rows.

## Screen views

| View | Params | Reads | Differs from web on purpose |
| --- | --- | --- | --- |
| `budget` | `month, opened, keep, historyFrom` | `historyFrom` from the snapshot reply | No category chooser, trend hover, comparison text on chips or bills link. Groups stay while a suggestion is open. |
| `budgetSuggest` | `month, draft` | none | Returns lines and errors. The app saves `suggestedLines().written`. |
| `schedule` | `longer` | longer, two years, when rows are older than the snapshot | Category icons stand for logos. No offers or warnings until the longer read arrives. |
| `scheduleDraft` | `id, base, draft, longer` | as `schedule` | No validation messages. The app saves `inputOf(draftFrom(draft), row, today)`. |
| `bill` | `id, month` | none | none |
| `wealth` | `range, showHidden, investmentRange, demo, data, nowMs` | net worth, account history, banks, logos and investments, listed in `reads` | Chart and table arrive together. |
| `account` | `id, all, demo, data, nowMs` | changes for the account, `context.older` when `all` | `all` stands for the All transactions link. History is not folded. Demo history is empty. |
| `activity` | `connection, demo, ops, pages, skipped, banks, connections` | changes, banks, connections | No endless scroll or new row highlight. |
| `activityResult` | `status, kind, message, body, done, demo, ops` | the undo reply | Passes the message on. The app asks before a sync undo drops edits, as web does. |
| `ruleList` | none | none | No reordering or Clean up. |
| `ruleEditor` | `id, draft, shown, all` | none | Returns the form and preview. The app saves and deletes. |
| `categories` | none | none | Grouped rows stand for table columns. |
| `categoryEditor` | `id, name, group` | none | none |
| `connections` | `demo, failed, now, items, duplicates, syncs` | banks, duplicates, sync status | The app supplies Add and Refresh. |
| `duplicates` | `duplicates, choices, demo, failed` | duplicates | none |
| `linkReview` | `itemId, items, preview, link, picks, unchecked, failed, demo` | link preview and link state | The app polls. |
| `display` | none | none | The app writes the preference. |
| `agentCap` | `text` | none | Returns the cap text only. |
| `agents` | `demo, body, caps, nowMs` | connections | No server address, activity link, revoke undo, or loading state. |
| `syncStatus` | `demo, items, syncs, nowMs` | banks, sync status | none |
| `cashFlow` | `p, period, projected, compare, all, open, selected, sort, width, longer` | longer, when a panel lists rows before the snapshot | No tooltips. |
| `merchantPage` | `id, rhythm` | `context.older` | Visit rows lead with the date. Adds visits, an always categorize offer, a rename target and a not found state. No This visit or History, which `objectHistory` serves. Shows the average's figure on the chart, which web does not. |
| `categoryPage` | `id, month, longer` | longer, when top merchants lack rows | The average is named once, at its chart line. No History, edit, delete, merged redirect, logos in top lists or chart scrub. A charge partly paid back shows "Paid back" and its net, which web does not. |
| `categoryDraft` | `draft` | none | Returns whether the draft is taken or valid. |
| `objectHistory` | `kind, id, page` | changes for the object | No folding, loading state or demo changes. |

