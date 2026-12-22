#!/bin/zsh
# Captures an older Sentinel (a git ref, default the last version before TypeScript) and this checkout, each on a
# fresh isolated instance, then compares them. Desktop and phone run side by side, each on its own copy of both
# versions; within one device both versions use the same data folder, so paths on the screen are the same.
#
#   e2e/compare-versions.sh [base-ref] [checkout-with-uncommitted-web-changes]
#
# The second argument works only with a base from before TypeScript. SENTINEL_E2E_WORK and SENTINEL_E2E_PORT move
# the work folder and the ports (the port and the next 19 are used).
set -e
HERE="${0:A:h}"
ROOT="${HERE:h}"
REF="${1:-36a3c8b}"
WORK="${SENTINEL_E2E_WORK:-/tmp/sentinel-e2e}"
PORT="${SENTINEL_E2E_PORT:-7880}"
mkdir -p "$WORK"
rm -rf "$WORK/base-root" "$WORK/roots" "$WORK/shots" "$WORK/diff"
mkdir -p "$WORK/base-root" "$WORK/roots"
git -C "$ROOT" archive "$REF" | tar -x -C "$WORK/base-root"
cp -Rc "$ROOT/node_modules" "$WORK/base-root/node_modules"
if [[ -f "$WORK/base-root/scripts/build.mjs" ]]; then
  BASE_ARGS=()
  (cd "$WORK/base-root" && node scripts/build.mjs --no-check) &
else
  BASE_ARGS=(--entry server/index.mjs --legacy)
  [[ -n "$2" ]] && cp -R "$2/web/." "$WORK/base-root/web/"
fi
(cd "$ROOT" && node scripts/build.mjs --no-check) &
wait

copy_of() {
  mkdir -p "$2"
  for f in "$1"/*(N); do [[ "${f:t}" == (data|config.local.json) ]] || cp -Rc "$f" "$2/"; done
}

run() {
  local device=$1 name=$2 port=$3 root="$WORK/roots/$2-$1"; shift 3
  local log="$WORK/$name-$device.log"
  node "$HERE/instance.mjs" --root "$root" --port "$port" --work "$WORK/instance-$device" "$@" > "$log" 2>&1 &
  local pid=$!
  for i in {1..60}; do grep -q READY "$log" 2>/dev/null && break; sleep 0.5; done
  node "$HERE/capture.mjs" --url "http://127.0.0.1:$port" --out "$WORK/shots/$name" --device "$device"
  kill $pid; wait $pid 2>/dev/null || true
}

both() {
  run "$1" base "$2" "${BASE_ARGS[@]}"
  run "$1" new "$(($2 + 5))"
}

for device in desktop phone; do
  copy_of "$WORK/base-root" "$WORK/roots/base-$device"
  copy_of "$ROOT" "$WORK/roots/new-$device"
done
both desktop "$PORT" &
desktop=$!
both phone "$((PORT + 10))" &
phone=$!
wait $desktop
wait $phone
node "$HERE/compare.mjs" "$WORK/shots/base" "$WORK/shots/new" --diff-out "$WORK/diff"
