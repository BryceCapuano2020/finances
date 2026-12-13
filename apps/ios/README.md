# Finances for iOS

A SwiftUI app that runs the same TypeScript logic as the web app. The logic ships as `packages/bridge/dist/shared.js` and runs in JavaScriptCore. Only the screens are Swift. See `docs/ios.md` for the plan.

## Layout

- `FinancesKit` is a Swift package. It holds the models, the JavaScriptCore runtime, the API client, the Keychain store and the snapshot cache.
- `Finances` is the app target. It holds screens only.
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

## Run

1. Open `apps/ios/Finances.xcodeproj` in Xcode.
2. In Signing and Capabilities, pick your personal team. The bundle id is `dev.finances.app`. Change it if Apple says it is taken.
3. Pick a simulator or your iPhone and press Run.
4. Open Settings. Turn on Demo to use the bundled demo snapshot with no network.
5. For live data, paste the API base URL and a Cloudflare Access service token. The token stays in the Keychain.

Apps signed with a free team expire after seven days on a device. Run again from Xcode to renew.
