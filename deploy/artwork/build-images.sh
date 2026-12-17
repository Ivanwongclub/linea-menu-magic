#!/bin/sh
# Run from the root of a clean release staging directory on the UAT host.
set -eu
tag=${1:?release tag}
case "$tag" in *[!0-9a-f]*) exit 1;; esac
test ! -e dist
docker run --rm --memory=3g --cpus=1.5 -v "$PWD:/app" -w /app node:24-alpine sh -ec 'npm ci --no-audit --no-fund; node deploy/artwork/build.mjs; npm run build'
mkdir queue-build
cp worker.mjs deploy/artwork/Dockerfile queue-build/
cp public/fonts/poppins-semibold.typeface.json queue-build/font.json
docker build -t "wincyc-converter:$tag" queue-build
test ! -e dist/display
docker cp wincyc-uat-frontend-1:/usr/share/nginx/html/display dist/
node_count=$(grep -o '"key"' dist/display/index.json | wc -l)
test "$node_count" -eq 78
# Keep the host's runtime configuration and web server. Replace the static tree.
base=$(docker inspect -f '{{.Config.Image}}' wincyc-uat-frontend-1)
docker build -t "wincyc-uat:$tag" -f - dist <<DOCKER
FROM $base
RUN rm -rf /usr/share/nginx/html
COPY . /usr/share/nginx/html/
DOCKER
