#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
if [[ ! -f ../dist/index.html ]]; then
  (cd .. && npm run build)
fi
exec node entry.cjs install
