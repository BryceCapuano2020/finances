# Finances for iOS

A SwiftUI app that runs the same TypeScript logic as the web app. The logic ships as `packages/bridge/dist/shared.js` and runs in JavaScriptCore. Only the screens are Swift. See `docs/ios.md` for the plan.

## Layout

- `FinancesKit` is a Swift package. It holds the view types, the JavaScriptCore runtime, the API client, the Keychain store, the snapshot cache, `AppStore`, `PeriodState` and the chip tones.
- `Finances` is the app target. `App` holds navigation, `Kit` holds shared views, and each screen lives in `Screens/<Screen>`.
- The JavaScript side keeps the whole snapshot. Swift passes the response of `/api/snapshot` to `Finances.open` as text, then asks `Finances.view(name, params)` for one screen at a time. Swift has no model of the snapshot.
- `AppStore` keeps a revision number. It goes up when the held data changes, and screens reload their view with `.loading(_:from:with:)`.
- An edit goes through `Finances.edit`, which changes the held snapshot and returns the request to send. `AppStore` sends writes one at a time, then confirms or reverts them. Demo edits stay on the device.
- Views are registered in `packages/bridge/src/views/index.ts`.

## Build the shared logic

The app bundles `packages/bridge/dist/shared.js`. Build it first from the repository root.

```bash
npm run build:bridge -w @finances/bridge
```

## Test

Package tests run on the Mac against the real bundle, so build it first. Golden tests also need `UPDATE_GOLDEN=1 npm test -w @finances/bridge`, and skip without it.

```bash
cd apps/ios/FinancesKit && swift test
```

The same tests run on an iPhone simulator.

```bash
cd apps/ios/FinancesKit && xcodebuild test -scheme FinancesKit -destination 'platform=iOS Simulator,name=iPhone 17'
```

The app target builds with the same destination.

```bash
xcodebuild build -project apps/ios/Finances.xcodeproj -scheme Finances -destination 'platform=iOS Simulator,name=iPhone 17'
```

## Preview

Launch arguments open any screen on demo data with no taps.

- `-demo YES` turns on Demo.
- `-screen <tab>/<page>` opens a page, for example `spending/transactions`, `budget` or `settings/rules`.
- Add `/first` to open the first row's detail, for example `spending/transactions/first`.
- `-tab <id>` picks a tab: `spending`, `review`, `budget`, `wealth` or `settings`.

`scripts/preview.sh` boots a simulator named Finances Preview, builds and installs the app, and saves a light, a dark and a large text screenshot per screen in `private/preview-ios/<screen>/`. Add `,key=value` to pass a launch argument, and `,size=narrow` to use a 375 pt phone.

- Overview takes `period`, `steps`, `day`, `point`, `section`, `over`, `chart`, `compare` and `tap=categories`.
- Transactions takes `txSearch`, `txGroup=category`, `txOpen=first|split|payback`, `txBottom=YES`, `txFilters=YES`, `txNeedsReview=YES`, `txUndo=YES`, `txSelect=YES` (with `txPick=3` rows picked and `txAct=reviewed|tag|category`), `txSplitting=YES` (the split editor), `txSaved=YES` (applies a saved filter) and `sample=YES`, which adds a split row and a long name to demo data. `add=open|filled|refused` opens the sheet that adds a charge by hand.
- Review takes `reviewState=payback|done|undo|review`.
- Wealth takes `wealthRange`, `wealthPoint`, `wealthScroll=chart|investments|<group>`, `wealthTable=YES`, `wealthHide=<account id>`, `wealthRename=YES`, `account=<id>` and `accountRename=YES`.
- `only=light` in `preview.sh` skips the dark and large text pictures.
- Cash flow, `spending/cashflow`, takes `period`, `steps`, `projected`, `flowCompare`, `flowTable`, `flowAll` and `flowNode=<node id>`.
- `merchant=<name>`, with `%20` for a space in `preview.sh`, opens a merchant page and takes `merchantState=weekly|rename|excluded|bottom`. `category=<id>` opens a category page and takes `categorySheet=edit|merge|delete|bottom`.
- `prefer` turns Display options on at launch, for example `prefer=gapShading,accent=blue`.
- Categories takes `categoryState=add|edit|merge|undo`.
- Rules takes `ruleState=editor|new|unused|reorder`, for example `settings/rules,ruleState=editor`.
- Activity takes `activityState=expanded|skipped|paused|undone|filtered`.
- Connections takes `connState=review|linking|duplicates|accounts`.
- `firstRun=empty|waiting` shows the first run that a new person sees.

```bash
apps/ios/scripts/preview.sh spending/overview,period=year spending/transactions,txOpen=split,sample=YES review,reviewState=done
```

## Run

1. Open `apps/ios/Finances.xcodeproj` in Xcode.
2. In Signing and Capabilities, pick your personal team. The bundle id is `dev.finances.app`. Change it if Apple says it is taken.
3. Pick a simulator or your iPhone and press Run.
4. Open the Settings tab. Turn on Demo to use the bundled demo snapshot with no network.
5. For live data, paste the API base URL and a Cloudflare Access service token. The token stays in the Keychain.

Apps signed with a free team expire after seven days on a device. Run again from Xcode to renew.

## Measure

```bash
MEASURE=1 npx vitest run --root packages/bridge src/measure --disableConsoleIntercept
```

It opens a synthetic year in the `jsc` helper with the fast compiler off and prints processor time.
