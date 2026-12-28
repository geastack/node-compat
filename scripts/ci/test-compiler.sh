#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
for step in install build verify; do
  bash "$here/node-compat/hono-hello/$step.sh"
done
