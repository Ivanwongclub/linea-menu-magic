#!/usr/bin/env bash
# Run from the deployed checkout. Never source compose.env or print secrets.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ -r deploy/compose.env ]] || { echo 'Missing deploy/compose.env on this host' >&2; exit 2; }
batch=${1:-0}
reserve=${2:-0}
[[ $batch =~ ^[0-9]{1,14}$ && $reserve =~ ^[0-9]{1,14}$ ]] || { echo 'Expected batch bytes and reserve bytes' >&2; exit 2; }
dc=(docker compose --env-file deploy/compose.env -f compose.yaml)
"${dc[@]}" config --quiet
"${dc[@]}" ps --services --status running
df -Pk .
"${dc[@]}" exec -T storage df -Pi /var/lib/storage
report=$("${dc[@]}" exec -T storage df -Pk /var/lib/storage)
printf '%s\n' "$report"
free=$(awk 'END {print $4}' <<<"$report")
[[ $free =~ ^[0-9]{1,14}$ ]] || { echo 'Cannot determine volume capacity' >&2; exit 2; }
limit=$("${dc[@]}" exec -T storage printenv FILE_SIZE_LIMIT)
[[ $limit =~ ^[0-9]+$ ]] || { echo 'Cannot determine Storage file limit' >&2; exit 2; }
printf 'storage_free_bytes=%s storage_file_limit_bytes=%s\n' "$((10#$free*1024))" "$limit"
"${dc[@]}" exec -T db psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL'
begin read only;
select to_regclass('public.product_processing_rules') is not null as regions,
       to_regclass('public.artwork_operators') is not null as operators,
       to_regclass('public.artwork_intakes') is not null as manifests,
       to_regprocedure('public.artwork_access()') is not null as access_check;
select id,public,file_size_limit from storage.buckets where id='artwork-originals';
do $$ begin
  if exists(select from storage.buckets where id='artwork-originals' and public is not false)
  then raise exception 'Originals bucket is not private'; end if;
end $$;
rollback;
SQL
if (( 10#$batch == 0 || 10#$reserve == 0 )); then
  echo 'Inventory only. Provide batch and reserve bytes for the disk test.'
elif (( 10#$free*1024 < 10#$batch + 10#$reserve )); then
  echo 'Insufficient disk capacity for batch plus reserve.' >&2
  exit 3
else
  echo 'Disk test passed. Verify quotas, backups, privacy and proxy limits separately.'
fi
