#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -z "${1:-}" ]; then
  echo "Usage: ./scripts/restore.sh backups/clouddeploy-YYYYMMDD-HHMMSS.archive"
  exit 1
fi
if [ ! -f "$1" ]; then
  echo "Archive not found: $1" >&2
  exit 1
fi
set -a
[ -f .env ] && . ./.env
set +a
docker cp "$1" clouddeploy-mongo:/tmp/restore.archive
docker exec clouddeploy-mongo mongorestore \
  -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --db clouddeploy --drop --archive=/tmp/restore.archive
docker exec clouddeploy-mongo rm -f /tmp/restore.archive
echo "Restore done from $1"
