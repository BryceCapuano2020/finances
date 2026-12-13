# iOS app

A native SwiftUI app that runs the same TypeScript logic as the web app. Only the screens differ.

## How logic is shared

The web app loads one raw `Snapshot` from `/api/snapshot` and computes every figure on the client with `packages/core`. The iOS app does the same thing on the phone.

- `packages/bridge` exposes a small facade over core: JSON in, JSON out. esbuild bundles it into one file, `packages/bridge/dist/shared.js`. The iOS app references that file as a bundle resource.
- The app runs that file in JavaScriptCore, off the main thread. No Swift port of finance logic.
- The bundle and `packages/bridge/golden/*.json` are generated, never committed. Run `npm run build:bridge -w @finances/bridge` and `UPDATE_GOLDEN=1 npm test -w @finances/bridge` before an iOS build.
- Swift tests decode every golden file and run it through the real bundle, so the Swift `Codable` types cannot drift from the TypeScript ones. `scripts/merge-pr.sh` runs both commands and `swift test` when a pull request touches `apps/ios`, `packages/core` or `packages/bridge`.
- Money stays integer cents. Formatting goes through core so both apps print the same text.
- Pure view logic that lives in `apps/web/src/lib` moves to a new `packages/views` one screen at a time, when iOS needs it. Web imports it from there.

## Layout

```
packages/core            pure domain (exists)
packages/views           pure view models shared by web and iOS (later, per screen)
packages/bridge          facade, bundle build, golden fixtures
apps/ios/FinancesKit     Swift package: API client, Keychain, snapshot cache, JS runtime, models
apps/ios/Finances        SwiftUI app target, screens only
```

`FinancesKit` is a plain Swift package, so most of its tests run with `swift test` on the Mac. The app target stays thin. The Xcode project uses synchronized folders to keep `project.pbxproj` small.

## Platform

- iOS 18 and up, Swift 6, SwiftUI, Swift Charts.
- Native look: SF Pro, system lists, sheets and swipe actions, purple accent. Charts follow the web's chart language.
- Auth: a Cloudflare Access service token in the Keychain, sent as `CF-Access-Client-Id` and `CF-Access-Client-Secret`. Access turns it into the JWT the API already checks.
- Demo mode runs on the bundled demo snapshot with no network, like `?demo` on web.
- The last snapshot is cached on disk. The app opens on it, then refreshes.
- Signing: the owner's free Apple team for now. No push, no TestFlight.

## Phases

1. Ground. Bridge facade and goldens. App shell that signs in, loads and caches the snapshot, runs `shared.js`, and shows the Spending figures and the review count in a plain native list. Demo mode. iOS tests join `scripts/merge-pr.sh`.
2. Screens, one at a time, each with a preview to the owner first. Spending and Review lead.
3. Parity with web, then push once a paid account exists.

## Known risk

`roomFigures` takes 140 to 370 ms on the demo snapshot in JavaScriptCore. iOS runs it off the main thread. Core should get faster for both apps.
