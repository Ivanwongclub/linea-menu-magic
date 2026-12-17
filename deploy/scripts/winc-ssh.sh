#!/usr/bin/env bash
# Run from the IT workstation. Use an existing SSH alias and verified host key.
# bash winc-ssh.sh HOST /absolute/server/repo
# bash winc-ssh.sh HOST /absolute/server/repo stage FULL_MAIN_COMMIT
# bash winc-ssh.sh HOST /absolute/server/repo deploy FULL_MAIN_COMMIT
# "deploy" requires the IT-owned executable /usr/local/libexec/winc-deploy.
# Contract: receive staged source directory and full SHA, return nonzero on failure.
# The site-specific executable must enforce its own approvals and health checks.
set -euo pipefail
usage() {
  echo "Usage: bash $0 SSH_ALIAS /server/repo [check | stage SHA | deploy SHA]" >&2
  exit 2
}
[[ $# -ge 2 && $# -le 4 ]] || usage
host=$1 repo=$2 action=${3:-check} sha=${4:-none}
[[ $host =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*(@[A-Za-z0-9][A-Za-z0-9_.-]*)?$ ]] || usage
[[ $repo =~ ^/[A-Za-z0-9_./-]+$ && /$repo/ != */../* ]] || usage
case "$action" in
  check) [[ $# -le 3 ]] || usage ;;
  stage|deploy) [[ $# -eq 4 && $sha =~ ^[0-9a-f]{40}$ ]] || usage ;;
  *) usage ;;
esac
ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ForwardAgent=no \
  -o ClearAllForwardings=yes -o ConnectTimeout=15 "$host" \
  "bash -s -- $repo $action $sha" <<'REMOTE'
set -euo pipefail
umask 077
export GIT_TERMINAL_PROMPT=0
cd -- "$1" || exit 3
action=$2 sha=$3
hook=/usr/local/libexec/winc-deploy
printf 'platform=%s architecture=%s\n' "$(uname -s)" "$(uname -m)"
df -Pk . | awk 'END {print "checkout_available_KiB=" $4}'
for f in compose.yaml deploy/compose.env deploy/artwork/worker.ts public/display/index.json "$hook"; do
  if [[ -f $f ]]; then echo "$f present"; else echo "$f absent"; fi
done
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then
  echo 'docker=accessible'
  docker compose version --short 2>/dev/null || echo 'compose=unavailable'
else
  echo 'docker=unavailable or permission denied'
fi
if ! git rev-parse --verify HEAD 2>/dev/null; then
  echo 'No readable Git checkout. Ask IT for the source path or an offline delivery route.' >&2
  exit 3
fi
if [[ $action == check ]]; then
  echo 'Inventory only. No deployment performed.'
  exit 0
fi
[[ $(git rev-parse --show-prefix) == "" ]] || { echo 'Use checkout root' >&2; exit 4; }
# Validate the client-approved revision against origin/main without updating the live worktree.
tip=$(git ls-remote --exit-code origin refs/heads/main | cut -f1)
[[ $tip == "$sha" ]] || { echo 'Approved SHA differs from origin/main' >&2; exit 4; }
base=$HOME/.winc-releases
[[ ! -L $base ]] || exit 5
mkdir -p "$base"
[[ -O $base && $(stat -c %a "$base") == 700 ]] || { echo 'Private Linux release directory required' >&2; exit 5; }
release=$base/$sha
if [[ $action == stage ]]; then
  [[ ! -e $release && ! -L $release ]] || { echo 'Release already staged' >&2; exit 5; }
  temp=$(mktemp -d "$base/.stage.XXXXXXXX")
  trap 'rm -rf -- "$temp"' EXIT
  git fetch --no-tags --no-write-fetch-head --refmap= --no-recurse-submodules origin "$sha"
  git cat-file -e "$sha^{commit}"
  mkdir "$temp/source"
  git archive "$sha" -- src public docs/project deploy supabase scripts \
    package.json package-lock.json index.html Makefile deploy.sh migrate-artwork.sh cleanup-legacy.sh prepare-site.sh compose.yaml .dockerignore \
    'tsconfig*.json' vite.config.ts postcss.config.js tailwind.config.ts \
    ':(exclude)deploy/keys' ':(exclude,glob)**/.env*' ':(exclude,glob)**/*.env' \
    ':(exclude,glob)**/*.pem' ':(exclude,glob)**/*.cer' | tar -xf - -C "$temp/source"
  git show "$sha:deploy/supabase/upstream/.env.example" > "$temp/source/deploy/supabase/upstream/.env.example"
  for f in package.json deploy/artwork/worker.ts supabase/migrations/20261217230000_artwork_queue.sql; do
    [[ -f $temp/source/$f ]] || { echo "Missing $f" >&2; exit 6; }
  done
  printf '%s\n' "$sha" > "$temp/commit"
  mv -T "$temp" "$release"
  trap - EXIT
  echo "Staged $sha privately. Live services unchanged."
  exit 0
fi
[[ ! -L $release && -d $release/source && ! -L $release/source && -f $release/commit && $(cat "$release/commit") == "$sha" ]] || {
  echo 'Stage the approved release first' >&2; exit 7;
}
[[ -x $hook && -f $hook ]] || { echo 'IT deployment hook not installed. No switch performed.' >&2; exit 8; }
exec "$hook" "$release/source" "$sha"
REMOTE
