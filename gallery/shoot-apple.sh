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
#   IOS_SIMS     number of iOS simulators that take shots at once, default 4
#   IOS_SETTLE   seconds an iOS screen must stay the same, default 2
#   BASELINE     folder with the macos/ and ios/ shots of an earlier run; a
#                shot that matches its earlier picture byte for byte is taken
#                at once, without waiting for the screen to settle
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
out=${1:-$here/shots}
mkdir -p "$out" && out=$(cd "$out" && pwd)
platforms=${PLATFORMS:-macos ios}
only=${ONLY:-}
device_type=${DEVICE_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro}
sims=${IOS_SIMS:-4}
settle=${IOS_SETTLE:-2}
baseline=${BASELINE:-}
work=$(mktemp -d "${TMPDIR:-/tmp}/halyard-gallery.XXXXXX")
derived=${DERIVED_DATA:-$work/derived}
now=2026-12-04
export TZ=UTC

server_pid=""
prep_pid=""
cleanup() {
  [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null || true
  [ -n "$prep_pid" ] && kill "$prep_pid" 2>/dev/null || true
  [ -s "$work/devices" ] && while read -r d; do
    xcrun simctl shutdown "$d" >/dev/null 2>&1 || true
    xcrun simctl delete "$d" >/dev/null 2>&1 || true
  done <"$work/devices"
  for job in $(jobs -p); do kill "$job" 2>/dev/null || true; done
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

# A shot of an earlier run, if there is one.
earlier() { # client name
  [ -n "$baseline" ] && [ -f "$baseline/$1/$2.png" ] && echo "$baseline/$1/$2.png"
}

ms() { perl -MTime::HiRes=time -e 'printf "%d\n", time * 1000'; }

# Gets the iOS simulators ready, while the macOS shots are taken: builds the
# app, boots the simulators and installs it on each.
prepare_ios() {
  local n i dev boots=()
  n=$(wc -l <"$work/ios.tsv")
  [ "$n" -lt "$sims" ] && sims=$n
  [ "$sims" -ge 1 ] || return 0
  for i in $(seq "$sims"); do
    dev=$(xcrun simctl create "halyard-gallery-$i" "$device_type" "$runtime")
    echo "$dev" >>"$work/devices"
    (
      xcrun simctl boot "$dev"
      xcrun simctl bootstatus "$dev" -b >/dev/null
      xcrun simctl ui "$dev" appearance light
      xcrun simctl status_bar "$dev" override --time 9:41 --batteryState charged --batteryLevel 100 \
        --cellularMode active --cellularBars 4 --wifiBars 3 --operatorName ""
    ) &
    boots+=($!)
  done
  build RelaApp-iOS 'generic/platform=iOS Simulator'
  for i in "${boots[@]}"; do wait "$i"; done
  while read -r dev; do xcrun simctl install "$dev" "$ios_app" & done <"$work/devices"
  wait
}

# Takes the iOS shots of one list of stories on one simulator. A shot is
# taken when the screen matches the shot of the earlier run, or when it has
# stayed the same for $settle seconds: lists settle their scroll position
# and large titles late.
shoot_ios() { # device stories-file
  local dev=$1 cur="$2.cur.png" prev="$2.prev.png" name sbase path expect start since t ok
  while IFS=$'\t' read -r name sbase path; do
    SIMCTL_CHILD_HALYARD_URL="$base$sbase" SIMCTL_CHILD_HALYARD_PATH="$path" SIMCTL_CHILD_HALYARD_NOW="$now" \
      SIMCTL_CHILD_TZ=UTC xcrun simctl launch --terminate-running-process "$dev" "$bundle" "${app_args[@]}" >/dev/null
    expect=$(earlier ios "$name") || true
    start=$(ms)
    since=$start
    ok=0
    rm -f "$prev"
    while :; do
      xcrun simctl io "$dev" screenshot "$cur" >/dev/null 2>&1
      t=$(ms)
      if [ -n "$expect" ] && cmp -s "$cur" "$expect"; then
        ok=1
      elif [ -f "$prev" ] && cmp -s "$prev" "$cur"; then
        [ $((t - since)) -ge $((settle * 1000)) ] && ok=1
      else
        since=$t
      fi
      mv "$cur" "$prev"
      [ "$ok" = 1 ] || [ $((t - start)) -ge 30000 ] && break
      sleep 0.3
    done
    # A page with a running animation never settles. Keep its last picture
    # and say so; it may then show as changed without a code change.
    [ "$ok" = 1 ] || echo "::warning::ios $name: the screen did not settle" >&2
    mv "$prev" "$out/ios/$name.png"
    echo "ios $name"
  done <"$2"
}

if [[ " $platforms " == *" ios "* ]]; then
  ios_app="$derived/Build/Products/Debug-iphonesimulator/Rela.app"
  runtime=${RUNTIME:-$(xcrun simctl list runtimes -j | jq -r '[.runtimes[] | select(.platform == "iOS" and .isAvailable)] | last | .identifier')}
  touch "$work/devices"
  while IFS=$'\t' read -r name sbase path; do
    wanted "$name" && printf '%s\t%s\t%s\n' "$name" "$sbase" "$path"
  done <"$work/stories.tsv" >"$work/ios.tsv" || true
fi

if [[ " $platforms " == *" macos "* ]]; then
  build RelaApp-macOS 'platform=macOS'
fi
if [[ " $platforms " == *" ios "* ]]; then
  prepare_ios >"$work/prepare.log" 2>&1 &
  prep_pid=$!
fi

if [[ " $platforms " == *" macos "* ]]; then
  app="$derived/Build/Products/Debug/Rela.app/Contents/MacOS/Rela"
  mkdir -p "$out/macos"
  echo "macOS $(sw_vers -productVersion), $(xcodebuild -version | head -1)" >"$out/macos/ENV"
  while IFS=$'\t' read -r name sbase path; do
    wanted "$name" || continue
    rm -f "$out/macos/$name.png"
    status=0
    HALYARD_URL="$base$sbase" HALYARD_PATH="$path" HALYARD_NOW="$now" HALYARD_SNAPSHOT_CROP=detail \
      HALYARD_SNAPSHOT="$out/macos/$name.png" HALYARD_SNAPSHOT_EXPECT="$(earlier macos "$name" || true)" \
      "$app" "${app_args[@]}" >/dev/null 2>"$work/app.log" ||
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
  status=0
  wait "$prep_pid" || status=$?
  prep_pid=""
  [ "$status" = 0 ] || { cat "$work/prepare.log" >&2; echo "ios: getting the simulators ready failed" >&2; exit 1; }
  bundle=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$ios_app/Info.plist")
  mkdir -p "$out/ios"
  echo "${runtime##*.}, ${device_type##*.}, $(xcodebuild -version | head -1)" >"$out/ios/ENV"
  # Deal the stories out over the simulators.
  workers=()
  i=0
  while read -r dev; do
    awk -v n="$(wc -l <"$work/devices")" -v i="$i" 'NR % n == i' "$work/ios.tsv" >"$work/ios-$i.tsv"
    shoot_ios "$dev" "$work/ios-$i.tsv" &
    workers+=($!)
    i=$((i + 1))
  done <"$work/devices"
  failed=0
  for pid in "${workers[@]}"; do wait "$pid" || failed=1; done
  [ "$failed" = 0 ] || { echo "ios: a simulator failed" >&2; exit 1; }
fi
