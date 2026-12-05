#!/usr/bin/env bash
# Takes the macOS and iOS shots of every gallery story with a debug build of
# the Rela app (swift/RelaApp). See README.md.
#
#   gallery/shoot-apple.sh [out-dir]      default: gallery/shots
#
# Environment:
#   PLATFORMS    "macos ios" (default) or one of them
#   ONLY         story names separated by spaces; empty for all
#   DEVICE_TYPE  simulator device type, default iPhone 16 Pro
#   RUNTIME      simulator runtime id, default the newest iOS runtime
#   SKIP_BUILD   1 to use the app from an earlier run
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
out=${1:-$here/shots}
mkdir -p "$out" && out=$(cd "$out" && pwd)
platforms=${PLATFORMS:-macos ios}
only=${ONLY:-}
device_type=${DEVICE_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro}
work=$(mktemp -d "${TMPDIR:-/tmp}/halyard-gallery.XXXXXX")
derived=${DERIVED_DATA:-$work/derived}
now=2026-12-04
export TZ=UTC

server_pid=""
device=""
cleanup() {
  [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null || true
  if [ -n "$device" ]; then
    xcrun simctl shutdown "$device" >/dev/null 2>&1 || true
    xcrun simctl delete "$device" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

# The gallery server, on a free loopback port.
(cd "$here" && go build -o "$work/gallery" .)
"$work/gallery" serve -addr 127.0.0.1:0 -url-file "$work/url" -fixtures "$root/fixtures" &
server_pid=$!
for _ in $(seq 100); do [ -s "$work/url" ] && break; sleep 0.1; done
base=$(cat "$work/url")
curl -fsS "$base/stories.json" | jq -r '.[] | [.name, .base, .path] | @tsv' >"$work/stories.tsv"

wanted() { [ -z "$only" ] || [[ " $only " == *" $1 "* ]]; }

# Stable shots: one window size, light, English, no restored state.
app_args=(-AppleLanguages '(en)' -AppleLocale en_US -ApplePersistenceIgnoreState YES -NSQuitAlwaysKeepsWindows NO)

if [ "${SKIP_BUILD:-}" != 1 ]; then
  (cd "$root/swift/RelaApp" && xcodegen generate --quiet)
fi
build() { # scheme destination
  [ "${SKIP_BUILD:-}" = 1 ] && return
  xcodebuild -quiet -project "$root/swift/RelaApp/RelaApp.xcodeproj" -scheme "$1" -configuration Debug \
    -destination "$2" -derivedDataPath "$derived" build
}

if [[ " $platforms " == *" macos "* ]]; then
  build RelaApp-macOS 'platform=macOS'
  app="$derived/Build/Products/Debug/Rela.app/Contents/MacOS/Rela"
  mkdir -p "$out/macos"
  echo "macOS $(sw_vers -productVersion), $(xcodebuild -version | head -1)" >"$out/macos/ENV"
  while IFS=$'\t' read -r name sbase path; do
    wanted "$name" || continue
    rm -f "$out/macos/$name.png"
    status=0
    HALYARD_URL="$base$sbase" HALYARD_PATH="$path" HALYARD_NOW="$now" HALYARD_SNAPSHOT_CROP=detail \
      HALYARD_SNAPSHOT="$out/macos/$name.png" "$app" "${app_args[@]}" >/dev/null 2>"$work/app.log" ||
      status=$?
    case $status in
      0) ;;
      3) echo "::warning::macos $name: the window did not settle" >&2 ;;
      *) cat "$work/app.log" >&2; echo "macos $name: the app failed" >&2; exit 1 ;;
    esac
    [ -s "$out/macos/$name.png" ] || { echo "macos $name: no picture" >&2; exit 1; }
    echo "macos $name"
  done <"$work/stories.tsv"
fi

if [[ " $platforms " == *" ios "* ]]; then
  build RelaApp-iOS 'generic/platform=iOS Simulator'
  app="$derived/Build/Products/Debug-iphonesimulator/Rela.app"
  bundle=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")
  runtime=${RUNTIME:-$(xcrun simctl list runtimes -j | jq -r '[.runtimes[] | select(.platform == "iOS" and .isAvailable)] | last | .identifier')}
  device=$(xcrun simctl create halyard-gallery "$device_type" "$runtime")
  xcrun simctl boot "$device"
  xcrun simctl bootstatus "$device" -b >/dev/null
  xcrun simctl ui "$device" appearance light
  xcrun simctl status_bar "$device" override --time 9:41 --batteryState charged --batteryLevel 100 \
    --cellularMode active --cellularBars 4 --wifiBars 3 --operatorName ""
  xcrun simctl install "$device" "$app"
  mkdir -p "$out/ios"
  echo "${runtime##*.}, ${device_type##*.}, $(xcodebuild -version | head -1)" >"$out/ios/ENV"
  while IFS=$'\t' read -r name sbase path; do
    wanted "$name" || continue
    SIMCTL_CHILD_HALYARD_URL="$base$sbase" SIMCTL_CHILD_HALYARD_PATH="$path" SIMCTL_CHILD_HALYARD_NOW="$now" \
      SIMCTL_CHILD_TZ=UTC xcrun simctl launch --terminate-running-process "$device" "$bundle" "${app_args[@]}" >/dev/null
    # Wait until three screenshots in a row, a second apart, match, after at
    # least three seconds: lists settle their scroll position and large
    # titles late.
    sleep 3
    prev="$work/prev.png"
    cur="$work/cur.png"
    xcrun simctl io "$device" screenshot "$prev" >/dev/null 2>&1
    same=0
    for _ in $(seq 30); do
      sleep 1
      xcrun simctl io "$device" screenshot "$cur" >/dev/null 2>&1
      if cmp -s "$prev" "$cur"; then same=$((same + 1)); else same=0; fi
      mv "$cur" "$prev"
      [ "$same" -ge 2 ] && break
    done
    # A page with a running animation never settles. Keep its last picture
    # and say so; it may then show as changed without a code change.
    [ "$same" -ge 2 ] || echo "::warning::ios $name: the screen did not settle" >&2
    mv "$prev" "$out/ios/$name.png"
    echo "ios $name"
  done <"$work/stories.tsv"
fi
