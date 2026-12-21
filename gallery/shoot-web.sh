#!/usr/bin/env bash
# Takes the web shot of every gallery story with Playwright, against the web
# demo (web/demo/gallery.html). See README.md.
#
#   gallery/shoot-web.sh [out-dir] [story…]      default: gallery/shots
#
# HALYARD_THEME=<name> shoots in a demo theme (atlas, or a file in
# web/demo/themes/); HALYARD_COLOR_SCHEME=dark shoots in dark.
#
# Needs `npm ci` in web/ and `npx playwright install chromium`.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
out=${1:-$here/shots}
mkdir -p "$out" && out=$(cd "$out" && pwd)
shift || true
work=$(mktemp -d "${TMPDIR:-/tmp}/halyard-gallery.XXXXXX")
export TZ=UTC

pids=()
cleanup() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

(cd "$here" && go build -o "$work/gallery" .)
"$work/gallery" serve -addr 127.0.0.1:0 -url-file "$work/url" -fixtures "$root/fixtures" &
pids+=($!)
for _ in $(seq 100); do [ -s "$work/url" ] && break; sleep 0.1; done
base=$(cat "$work/url")

port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
(cd "$root/web" && VITE_HALYARD_URL="$base" exec npx vite --config demo/vite.config.ts --host 127.0.0.1 --port "$port" --strictPort) \
  >"$work/vite.log" 2>&1 &
pids+=($!)
for _ in $(seq 100); do curl -fs "http://127.0.0.1:$port/gallery.html" >/dev/null && break; sleep 0.2; done

(cd "$root/web" && node demo/shoot-gallery.mjs "http://127.0.0.1:$port" "$base/stories.json" "$out/web" "$@")
