# Finances for iOS

A SwiftUI app that runs the same TypeScript logic as the web app. The logic ships as `packages/bridge/dist/shared.js` and runs in JavaScriptCore. Only the screens are Swift. See `docs/ios.md` for the plan.

## Layout

- `FinancesKit` is a Swift package. It holds the models, the JavaScriptCore runtime, the API client, the Keychain store, the snapshot cache, `AppStore`, `PeriodState` and the chip tones.
- `Finances` is the app target. `App` holds navigation, `Kit` holds shared views, and each screen lives in `Screens/<Screen>`.
- `AppStore.apply(_:)` is the one write path. It changes the snapshot at once, sends the request, rolls back on failure and offers Undo. Demo edits stay on the device.
- Period math runs in core through the bridge. `CoreCall.swift` is the only file that knows the call shape.
- `Finances.xcodeproj` uses synchronized folders. New files in `Finances` join the target with no project edit.

## Build the shared logic

The app bundles `packages/bridge/dist/shared.js`. Build it first from the repository root.

```bash
npm run build:bridge -w @finances/bridge
```

## Test

Package tests run on the Mac. Golden tests run when `packages/bridge/golden` and the bundle exist, and skip otherwise.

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

`scripts/preview.sh` boots a simulator named Finances Preview, builds and installs the app, and saves one screenshot per screen in `private/preview-ios/<screen>/screen.png`.

```bash
apps/ios/scripts/preview.sh spending/overview spending/transactions/first settings/rules
```

## Run

1. Open `apps/ios/Finances.xcodeproj` in Xcode.
2. In Signing and Capabilities, pick your personal team. The bundle id is `dev.finances.app`. Change it if Apple says it is taken.
3. Pick a simulator or your iPhone and press Run.
4. Open the Settings tab. Turn on Demo to use the bundled demo snapshot with no network.
5. For live data, paste the API base URL and a Cloudflare Access service token. The token stays in the Keychain.

Apps signed with a free team expire after seven days on a device. Run again from Xcode to renew.
