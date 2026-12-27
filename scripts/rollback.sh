#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ ! -f .previous-tag ]; then
  echo "No previous tag recorded. Usage: IMAGE_TAG=<old-tag> docker compose up -d"
  exit 1
fi
TAG=$(cat .previous-tag)
echo "Rolling back to: $TAG"
IMAGE_TAG="$TAG" docker compose up -d
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf http://127.0.0.1:3000/health > /dev/null; then
    echo "$TAG" > .deployed-tag
    echo "Rollback OK, health check passed: $TAG"
    exit 0
  fi
  sleep 3
done
echo "Rollback health check failed, check: docker compose logs app"
exit 1
