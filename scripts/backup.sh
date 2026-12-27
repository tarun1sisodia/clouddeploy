#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
set -a
[ -f .env ] && . ./.env
set +a
mkdir -p backups
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="clouddeploy-$STAMP.archive"
docker exec clouddeploy-mongo mongodump \
  -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --db clouddeploy --archive="/tmp/$FILE"
docker cp "clouddeploy-mongo:/tmp/$FILE" "./backups/$FILE"
docker exec clouddeploy-mongo rm -f "/tmp/$FILE"
echo "Backup saved: backups/$FILE"
