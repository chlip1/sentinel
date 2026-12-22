#!/bin/zsh
# Makes sure dist/ is built from the current sources, for bin/sentinel and bin/self-restart.
# Installs dependencies when package-lock.json changed, rebuilds when a source is newer than dist/BUILD.
#
# Exit codes: 0 = dist/ is current, 2 = the build failed but the previous dist/ is still there, 1 = nothing to run.
DIR="${0:A:h:h}"
source "$DIR/scripts/locale.sh"
cd "$DIR" || exit 1

if [[ ! -f node_modules/.package-lock.json || package-lock.json -nt node_modules/.package-lock.json ]]; then
  echo "$T_INSTALLING"
  npm install --no-audit --no-fund --loglevel=error || echo "$T_INSTALL_FAILED"
fi

stale=1
if [[ -f dist/BUILD ]]; then
  stale=0
  [[ -n "$(find packages shared scripts package.json package-lock.json tsconfig.base.json -newer dist/BUILD \
    -not -path '*/node_modules/*' -not -path '*/tests/*' -not -path 'packages/desktop/*' -type f -print -quit 2>/dev/null)" ]] && stale=1
fi
(( stale )) || exit 0

echo "$T_BUILDING"
node scripts/build.mjs && exit 0
[[ -f dist/server/index.js ]] && { echo "$T_BUILD_FAILED_OLD_KEPT"; exit 2; }
echo "$T_BUILD_FAILED_NOTHING_LEFT"
exit 1
