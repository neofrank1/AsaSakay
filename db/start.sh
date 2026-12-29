#!/bin/sh
set -eu

# The dependencies volume belongs to Compose. Reinstall after lockfile or runtime changes.
key=$( { sha256sum package.json package-lock.json; node -p 'process.version + process.arch'; npm --version; } | sha256sum)
stamp=node_modules/.compose-install
if [ ! -x node_modules/.bin/next ] || [ ! -x node_modules/.bin/prisma ] ||
   [ "$(cat "$stamp" 2>/dev/null || true)" != "$key" ]; then
  npm ci --prefer-offline --include=optional --ignore-scripts --no-audit
  printf '%s\n' "$key" > "$stamp"
fi

# Prisma downloads its engine separately from npm on a cold start.
attempt=1
until npm run db:generate; do
  if [ "$attempt" -ge 4 ]; then exit 1; fi
  sleep "$((attempt * 3))"
  attempt=$((attempt + 1))
done
exec npm run db:migrate
