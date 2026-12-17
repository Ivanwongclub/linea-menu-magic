#!/usr/bin/env bash
# Ephemeral, socket-only PostgreSQL. Never connect to a deployed instance.
set -euo pipefail
cd "$(dirname "$0")"
d=$(mktemp -d /tmp/winc-pg.XXXXXXXX)
trap 'if [[ -e "$d/postmaster.pid" ]]; then pg_ctl -D "$d" stop || exit 1; fi; rm -rf -- "$d"' EXIT
initdb -D "$d" -U postgres -A trust >/dev/null
pg_ctl -D "$d" -o "-k $d -c listen_addresses=''" -l "$d/log" start
db(){ psql -X -qAt -h "$d" -U postgres -d postgres -v ON_ERROR_STOP=1 -1 "$@"; }
db -f - <<'SQL'
create role anon;create role authenticated;create role authenticator;create role supabase_storage_admin;
create schema storage;create schema auth;
create function auth.uid() returns uuid language sql as $$select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid$$;
create function user_is_catalogue_editor(uuid) returns boolean language sql as $$select true$$;
create function user_is_designer_staff(uuid) returns boolean language sql as $$select false$$;
create function user_has_design_share(uuid,uuid) returns boolean language sql as $$select false$$;
create table auth.users(id uuid primary key);
create table public.products(id uuid primary key,model_storage_path text,model_scale_factor float,model_scale_status text,is_public boolean);
create table public.designs(id uuid,owner_id uuid,draft_recipe jsonb);
create table public.design_versions(design_id uuid,recipe jsonb);
create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage,auth to authenticated,anon;
grant select,insert on storage.objects to authenticated,anon;
SQL
generate(){ python3 -B -c "from migration import plan; print(plan('$1'))"; }
generate pre-artwork > "$d/plan"
if (cat "$d/plan"; echo 'SELECT 1/0;') | db -f - 2>"$d/error";then exit 1;fi
grep 'division by zero' "$d/error" || { tail "$d/error"; exit 1; }
test "$(db -c "select to_regclass('public.artwork_jobs') is null")" = t
db -f "$d/plan"
db -f "$d/plan"
generate existing | db -f -
test "$(db -c 'select count(*) from winc_deploy.history')" = 7
db -c "update winc_deploy.history set digest='drift'"
if db -f "$d/plan" 2>"$d/error";then exit 1;fi
grep 'checksum drift' "$d/error"
echo 'SQL migration, failure rollback, rerun, adoption and drift checks passed'
db -c 'insert into auth.users values(auth.uid()); insert into public.artwork_operators values(auth.uid())'
python3 -B - <<'PY' > "$d/intake"
from transfer import imports
data={'catalogue':{'digest':'c'*64,'cards':[{'sha':'a'*64}]},
      'intakes':[{'fingerprint':'b'*64,'sku':'fixture','files':[{'sha':'a'*64}]}]}
print(imports(data, True))
print(imports(data, False))
PY
db -f "$d/intake"
db -f "$d/intake"
test "$(db -c 'select count(*) from public.artwork_catalogues')" = 1
test "$(db -c 'select count(*) from public.artwork_intakes')" = 1
test "$(db -c 'select count(*) from public.artwork_jobs')" = 0
test "$(db -c "select tgenabled from pg_trigger where tgname='queue_artwork'")" = O
echo 'Isolated import, repeat import, job suppression and trigger restoration passed'
python3 -B - <<'PY' | db -f -
from contextlib import redirect_stdout
import sys
from unittest.mock import Mock
from prepare import operator
site = Mock()
with redirect_stdout(sys.stderr):
    operator(site,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
print('delete from public.artwork_operators;')
print(site.sql.call_args.args[0])
PY
test "$(db -c 'select count(*) from public.artwork_operators')" = 1
