Screen text and layout shared by web and iOS. Every figure comes from `@finances/core`.
Print a view with Node 24 from the repo root: `node packages/views/scripts/print-view.ts <household.json> <yyyy-mm-dd> <view> ['<params json>']`. The household file has the shape of `/api/snapshot`.

## Older and longer reads

A view that needs rows the app has not loaded returns `longer: { from }`. Fetch `/api/snapshot?from=<from>&to=<today>` and pass the reply as the `longer` param, or the string `"failed"`. Until then the view leaves out what would be wrong without those rows.

## Screen views

| View | Params | Reads | Differs from web on purpose |
| --- | --- | --- | --- |
| `budget` | `month, opened, keep, historyFrom` | `historyFrom` from the snapshot reply | No category chooser, trend hover, comparison text on chips or bills link. Groups stay while a suggestion is open. |
| `budgetSuggest` | `month, draft` | none | Returns lines and errors. The app saves. |
| `schedule` | `longer` | longer, two years, when rows are older than the snapshot | Category icons stand for logos. No offers or warnings until the longer read arrives. |
| `scheduleDraft` | `id, base, draft, longer` | as `schedule` | No validation messages. |
| `bill` | `id, month` | none | none |
| `wealth` | `range, showHidden, investmentRange, demo, data, nowMs` | net worth, account history, banks, logos and investments, listed in `reads` | Chart and table arrive together. |
| `account` | `id, all, demo, data, nowMs` | changes for the account, `context.older` when `all` | `all` stands for the All transactions link. History is not folded. Demo history is empty. |
