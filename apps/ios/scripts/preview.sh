#!/usr/bin/env bash
set -euo pipefail

if [ $# -eq 0 ]; then
  echo "usage: apps/ios/scripts/preview.sh <screen>[,key=value...]..." >&2
  echo "example: apps/ios/scripts/preview.sh spending/overview spending/overview,period=year settings/rules" >&2
  exit 64
fi

repo=$(cd "$(dirname "$0")/../../.." && pwd)
device_name=${PREVIEW_DEVICE:-Finances Preview}
device_type=${PREVIEW_DEVICE_TYPE:-iPhone 17}
narrow_type=${PREVIEW_NARROW_DEVICE_TYPE:-iPhone 13 mini}
settle=${PREVIEW_SETTLE_SECONDS:-5}
derived=${TMPDIR:-/tmp}/finances-preview
app=$derived/Build/Products/Debug-iphonesimulator/Finances.app
installed=""
cut=""

device() {
  local name=$1 type=$2 udid
  udid=$(xcrun simctl list devices available | grep -F "$name (" | head -1 | grep -oE '[0-9A-F-]{36}' || true)
  if [ -z "$udid" ]; then
    udid=$(xcrun simctl create "$name" "$type")
  fi
  xcrun simctl bootstatus "$udid" -b >/dev/null
  echo "$udid"
}

build() {
  if [ ! -f "$repo/packages/bridge/dist/shared.js" ]; then
    (cd "$repo" && npm run build:bridge -w @finances/bridge >/dev/null)
  fi
  xcodebuild build -quiet -project "$repo/apps/ios/Finances.xcodeproj" -scheme Finances \
    -destination "platform=iOS Simulator,id=$1" -derivedDataPath "$derived"
}

shot() {
  local udid=$1 out=$2 look=$3 size=$4
  shift 4
  xcrun simctl ui "$udid" appearance "$look"
  xcrun simctl ui "$udid" content_size "$size"
  xcrun simctl terminate "$udid" dev.finances.app 2>/dev/null || true
  xcrun simctl launch "$udid" dev.finances.app -demo YES "$@" >/dev/null
  sleep "$settle"
  [[ " $* " != *" -txOpen "* && " $* " != *" -txFilters "* && " $* " != *" -reviewState "* && " $* " != *" -add "* ]] || sleep "$settle"
  xcrun simctl io "$udid" screenshot "$out" >/dev/null 2>&1
  local tries=0
  while [ $((tries += 1)) -le 20 ]; do
    cp "$out" "$derived/before.png"
    sleep 3
    xcrun simctl io "$udid" screenshot "$out" >/dev/null 2>&1
    [ "$(wc -c <"$out")" -lt 100000 ] || ! cmp -s "$out" "$derived/before.png" || break
  done
  echo "$out"
  if [[ " $* " == *" -screen spending/"* ]] && ! [[ " $* " =~ \ -(tx(Open|Filters|Select|Splitting)|add)\  ]]; then
    "$derived/uncut" "$out" Overview "Cash flow" Transactions || cut=yes
  fi
}

mkdir -p "$derived"
swiftc "$repo/apps/ios/scripts/uncut.swift" -o "$derived/uncut"

for spec in "$@"; do
  IFS=,+ read -ra parts <<<"$spec"
  screen=${parts[0]}
  args=(-screen "$screen")
  label=""
  narrow=""
  only=""
  for part in "${parts[@]:1}"; do
    label+="${label:+,}$part"
    if [ "$part" = size=narrow ]; then
      narrow=yes
    elif [ "$part" = only=light ]; then
      only=yes
    else
      value=${part#*=}
      args+=("-${part%%=*}" "${value//%20/ }")
    fi
  done
  if [ -n "$narrow" ]; then
    udid=$(device "$device_name Narrow" "$narrow_type")
  else
    udid=$(device "$device_name" "$device_type")
  fi
  if [[ $installed != *"$udid"* ]]; then
    build "$udid"
    xcrun simctl install "$udid" "$app"
    xcrun simctl status_bar "$udid" override --time 9:41
    xcrun simctl launch "$udid" dev.finances.app -demo YES >/dev/null
    sleep "$settle"
    installed+=" $udid"
  fi
  out=$repo/private/preview-ios/$screen
  mkdir -p "$out"
  stem=$out/${label:-screen}
  shot "$udid" "$stem.png" light large "${args[@]}"
  [ -z "$only" ] || continue
  shot "$udid" "$stem-dark.png" dark large "${args[@]}"
  shot "$udid" "$stem-large.png" light extra-extra-extra-large "${args[@]}"
done

[ -z "$cut" ] || { echo "A label on the Spending switch is cut or missing." >&2; exit 1; }
