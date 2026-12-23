#!/usr/bin/env bash
set -euo pipefail

if [ $# -eq 0 ]; then
  echo "usage: apps/ios/scripts/preview.sh <screen>..." >&2
  echo "example: apps/ios/scripts/preview.sh spending/overview spending/transactions/first settings/rules" >&2
  exit 64
fi

repo=$(cd "$(dirname "$0")/../../.." && pwd)
device_name=${PREVIEW_DEVICE:-Finances Preview}
device_type=${PREVIEW_DEVICE_TYPE:-iPhone 17}
settle=${PREVIEW_SETTLE_SECONDS:-4}
derived=${TMPDIR:-/tmp}/finances-preview
app=$derived/Build/Products/Debug-iphonesimulator/Finances.app

udid=$(xcrun simctl list devices available | grep -F "$device_name (" | head -1 | grep -oE '[0-9A-F-]{36}' || true)
if [ -z "$udid" ]; then
  udid=$(xcrun simctl create "$device_name" "$device_type")
fi
xcrun simctl bootstatus "$udid" -b >/dev/null

if [ ! -f "$repo/packages/bridge/dist/shared.js" ]; then
  (cd "$repo" && npm run build:bridge -w @finances/bridge >/dev/null)
fi
xcodebuild build -quiet -project "$repo/apps/ios/Finances.xcodeproj" -scheme Finances \
  -destination "platform=iOS Simulator,id=$udid" -derivedDataPath "$derived"
xcrun simctl install "$udid" "$app"

for spec in "$@"; do
  IFS=+ read -ra parts <<<"$spec"
  screen=${parts[0]}
  args=()
  for part in "${parts[@]:1}"; do args+=("-${part%%=*}" "${part#*=}"); done
  out=$repo/private/preview-ios/${spec//[+=]/-}
  mkdir -p "$out"
  for variant in light:light:large dark:dark:large large:light:extra-extra-extra-large; do
    IFS=: read -r name appearance size <<<"$variant"
    xcrun simctl terminate "$udid" dev.finances.app 2>/dev/null || true
    xcrun simctl ui "$udid" appearance "$appearance"
    xcrun simctl ui "$udid" content_size "$size"
    xcrun simctl launch "$udid" dev.finances.app -demo YES -screen "$screen" ${args[@]+"${args[@]}"} >/dev/null
    sleep "$settle"
    xcrun simctl io "$udid" screenshot "$out/$name.png" >/dev/null 2>&1
    echo "$out/$name.png"
  done
done
