#!/bin/sh
# Starts Design Tools on a local dev server. Installs dependencies the first time.
set -e
cd "$(dirname "$0")/.."
command -v node >/dev/null 2>&1 || { echo "Design Tools needs Node.js 20 or newer: https://nodejs.org" >&2; exit 1; }
[ -d node_modules ] || npm install --no-audit --no-fund
exec npm run dev -- "$@"
