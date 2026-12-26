# iOS app

A native SwiftUI app that runs the same TypeScript logic as the web app. Only the screens differ.

## How logic is shared

The web app loads one raw `Snapshot` from `/api/snapshot` and computes every figure on the client with `packages/core`. The iOS app does the same thing on the phone.

- `packages/bridge` exposes a small facade over core: JSON in, JSON out. esbuild bundles it into one file, `packages/bridge/dist/shared.js`. The iOS app references that file as a bundle resource.
- The app runs that file in JavaScriptCore, off the main thread. No Swift port of finance logic.
- The bundle and `packages/bridge/golden/*.json` are generated, never committed. Run `npm run build:bridge -w @finances/bridge` and `UPDATE_GOLDEN=1 npm test -w @finances/bridge` before an iOS build.
- Swift tests decode every golden file and run it through the real bundle, so the Swift `Codable` types cannot drift from the TypeScript ones. The bridge tests run in `npm test`. Nothing runs the Swift tests or builds the app on a pull request since #891. Step 1 below brings that back on GitHub.
- Money stays integer cents. Formatting goes through core so both apps print the same text.
- Pure view logic that lives in `apps/web/src/lib` moves to `packages/views`. Web and iOS both import it from there. 80 of the 94 files have no browser code today. It holds layout and wording only. Every figure stays in `packages/core`, and the test that forbids money math in `apps/web` covers `packages/views` from its first commit.
- The snapshot is sent to the runtime once and stays there. A screen asks for its view and gets display text back, so the whole snapshot is not encoded again on every call.

## Layout

```
packages/core            pure domain (exists)
packages/views           pure view models shared by web and iOS (step 1)
packages/bridge          facade, bundle build, golden fixtures
apps/ios/FinancesKit     Swift package: API client, Keychain, snapshot cache, JS runtime, models
apps/ios/Finances        SwiftUI app target, screens only
```

`FinancesKit` is a plain Swift package, so most of its tests run with `swift test` on the Mac. The app target stays thin. The Xcode project uses synchronized folders to keep `project.pbxproj` small.

## Platform

- iOS 18 and up, Swift 6, SwiftUI, Swift Charts.
- Native look: SF Pro, system lists, sheets and swipe actions, gold accent. Charts follow the web's chart language.
- Auth: a Cloudflare Access service token in the Keychain, sent as `CF-Access-Client-Id` and `CF-Access-Client-Secret`. Access turns it into the JWT the API already checks.
- Demo mode runs on the bundled demo snapshot with no network, like `?demo` on web.
- The last snapshot is cached on disk. The app opens on it, then refreshes.
- Signing: the owner's free Apple team for now. No push, no TestFlight.

## Parity

The target is near 1:1 with web: the same rooms, pages, figures, actions and Undo. The Covered table in `docs/mcp-parity.md` lists what web does. Each row gets an iPhone screen and a test, or a written reason in the table below.

| Web | iPhone |
| --- | --- |
| Hover tips | Tap or drag on the chart |
| Keyboard shortcuts and the command palette | Search, swipe actions and long press menus |
| Side panels | Sheets |
| Multi select with shift click | Edit mode |
| Drag to reorder | The system reorder control |
| Linking and repairing a bank | Opens the web page. The native flow needs Associated Domains and a paid Apple account |

Push, widgets and sign-in for a second user come after parity.

### Not on the iPhone

`packages/bridge/src/parity` reads the web app and the iPhone app. It fails when web has a room, a kind of page, a Display preference or a write that the iPhone lacks and this table does not name. It fails too when a row is no longer a gap. A reason starts with "To build." or "Not planned.".

It cannot see a new section, figure, filter, button or reading on a screen that both apps have. Older months and holdings by account are such gaps. Check those against `docs/mcp-parity.md`.

| Web | Reason |
| --- | --- |
| `room first-run` | To build. First run. |
| `page person` | To build. Person page. |
| `write POST api/transactions` | To build. Add a charge or income by hand. |
| `write POST api/accounts/:/balance` | To build. Set the balance of an account made by hand. |
| `write POST api/data/delete` | Not planned. Only a person signed in on the web can delete everything. |
| `preference accent` | To build. Accent color on Display. |
| `preference categoryIcons` | To build. Category icons on Display. |
| `preference compareTo` | To build. Compare with last year on Display. |
| `preference gapShading` | To build. Gap shading on Display. |
| `preference merchantSpark` | To build. Merchant trend on Display. |
| `write POST api/connections/requests/:` | Not planned. An assistant asks for access in a browser, and that page answers it. |
| `write POST api/plaid/link-token` | Not planned. Linking and repairing a bank opens the web page until a paid Apple account exists. |
| `write POST api/plaid/exchange` | Not planned. Finishes a bank link, which happens on the web page. |
| `write POST api/plaid/items/:/repaired` | Not planned. Finishes a bank repair, which happens on the web page. |
| Close by hand an imported account that bank accounts partly replaced | To build. The button and its net worth step on the account page. |
| A question before the Undo of a bank sync or link | To build. A sync pauses the bank. The iPhone undoes on one tap and asks only when edits would be lost. |

## Steps

### 1. Ground, one builder

1. GitHub runs the iOS checks on a macOS machine: the bridge build and goldens, `swift test`, an app build and one screenshot per screen. It runs when a pull request touches `apps/ios`, `packages/core`, `packages/views` or `packages/bridge`, and an iOS change needs it green to merge. If the Mac job is slower than a normal merge run, about 7 minutes, a web change does not wait for it: a red run opens an issue instead. The Linux merge run and the cloud verifiers cannot build iOS, so they read this result.
2. Bring back the branch `ios/app-frame`: tabs, shared views, the write path with Undo and `scripts/preview.sh`. Remove Goals, rename Plan to Budget. It conflicts with main in one file, `SnapshotStore.swift`.
3. Keep the snapshot in the runtime, then measure on a real iPhone with a full year of data. The bar is a screen change under 300 ms and an edit shown under 100 ms. If it misses, core gets faster before more screens are built.
4. Move the pure files from `apps/web/src/lib` to `packages/views`, with no change on web.
5. Shared parts: day grouped list, transaction row, figure strip, object page, charts, sheet, toast, empty and error states.

### 2. Look, with the owner

Overview, Transactions and Review on demo data, light and dark. The owner approves this look before the other screens start.

### 3. Screens, in parallel

Each lane owns its folder in `apps/ios/Finances/Screens` and its files in `packages/views`. At most four builders at once.

| Lane | Screens |
| --- | --- |
| Transactions | List, search, filters, saved filters, detail, edit one or many, split, link, delete, add |
| Review | Queue, suggestions, paybacks, transfers, exclude, Activity with undo and redo |
| Spending | Overview, calendar, breakdown, insights, Cash flow, merchant and category pages |
| Budget | Lines, funds, copy, Bills and paychecks, the bill page |
| Wealth | Net worth, timeline, accounts, account page, investments. Simpler than web, with short amounts during a drag (`docs/decisions/2026-12-23-iphone-wealth.md`) |
| Settings | Categories, rules, connections, matching, duplicates, display, assistants, data |

Transactions, Spending, Budget and Wealth start first. Review and Settings follow, because they reuse the transaction row and the edit forms.

### 4. Finish

- Live data on the owner's iPhone, used for a week beside web.
- Large text, VoiceOver, dark mode, small and large phones, offline start, a failed save.
- A parity test that fails when web gains a view or an action with no iPhone screen and no written reason.

## How a screen is done

- Failing tests first, on the view in `packages/views` and on the edit it sends.
- Every figure and its text comes from the shared code. A Swift file that adds, rounds or formats money fails the check.
- Goldens prove that iOS shows the same text as web for the same data.
- The builder uses the screen in a simulator: tap, type, swipe, rotate, undo. Screenshots cover light, dark and large text.
- A preview goes to the owner before the screen reaches a phone.

## Server changes

An installed app updates later than the web. Once the app is on a phone, routes it uses only gain fields. Removing or renaming one needs a release of the app first.

## Known risk

`roomFigures` takes 140 to 370 ms on the demo snapshot in JavaScriptCore. iOS runs it off the main thread. Core should get faster for both apps.
