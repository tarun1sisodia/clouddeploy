#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
TAG="${1:-$(git rev-parse --short HEAD)}"
CURRENT=""
[ -f .deployed-tag ] && CURRENT=$(cat .deployed-tag)
echo "Deploying image tag: $TAG"
IMAGE_TAG="$TAG" docker compose build app
IMAGE_TAG="$TAG" docker compose up -d
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf http://127.0.0.1:3000/health > /dev/null; then
    [ -n "$CURRENT" ] && echo "$CURRENT" > .previous-tag
    echo "$TAG" > .deployed-tag
    echo "Deploy OK, health check passed: $TAG"
    exit 0
  fi
  sleep 3
done
echo "Health check failed, rolling back"
if [ -n "$CURRENT" ]; then
  IMAGE_TAG="$CURRENT" docker compose up -d
  echo "Rolled back to: $CURRENT"
fi
exit 1
