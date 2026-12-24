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
create table public.designs(id uuid primary key,owner_id uuid,draft_recipe jsonb,name text,product_id uuid,draft_updated_at timestamptz);
create table public.design_versions(design_id uuid,recipe jsonb);
create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage,auth to authenticated,anon;
grant select,insert on storage.objects to authenticated,anon;
SQL
# Minimal fixture covers the original artwork schema. Catalogue releases require full Supabase.
generate(){ python3 -B -c "from migration import plan; print(plan('$1', catalogue=False))"; }
generate pre-artwork > "$d/plan"
if (cat "$d/plan"; echo 'SELECT 1/0;') | db -f - 2>"$d/error";then exit 1;fi
grep 'division by zero' "$d/error" || { tail "$d/error"; exit 1; }
test "$(db -c "select to_regclass('public.artwork_jobs') is null")" = t
db -f "$d/plan"
db -f "$d/plan"
generate existing | db -f -
test "$(db -c 'select count(*) from winc_deploy.history')" = 16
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
db -f - <<'SQL'
insert into artwork_jobs(fingerprint,family,edition,state,report)
  select fingerprint,'trial',1,'done','{"note":"private","trial":{"engine":1,"size":24,"face":"front","logo":24,"combined":true}}' from artwork_intakes;
insert into artwork_releases(fingerprint,model_key,layers,chunks,stage)
  select fingerprint,'1111111111111111',array[12],array[repeat('d',64)],'approved' from artwork_intakes;
insert into storage.objects(bucket_id,name) values('editor-surfaces',repeat('d',64));
insert into designs values(gen_random_uuid(),auth.uid(),'{"artwork_key":"1111111111111111"}');
do $$ begin
  assert editor_trials()='{}'::jsonb;
  assert save_artwork_structure('1111111111111111',1,0,'[{"name":"Loop","indices":[0]}]')=1;
  begin
    perform save_artwork_structure('1111111111111111',1,0,null);
    raise exception 'Stale write accepted';
  exception when raise_exception then assert sqlerrm='Structure changed'; end;
  begin
    perform save_artwork_structure('1111111111111111',1,1,'[{"name":"Loop","indices":[0,0]}]');
    raise exception 'Duplicate accepted';
  exception when raise_exception then assert sqlerrm='Each part must occur exactly once'; end;
  perform release_artwork(array[repeat('b',64)],array[1],'publish');
  assert editor_trials()#>>'{1111111111111111,size}'='24' and editor_trials()::text !~ 'private';
end $$;
set local role authenticated;
insert into artwork_processing values('1111111111111111','draft',1,
  '{"version":2,"margin":0.5,"minText":1,"sizeMm":32,"areas":[],"trial":{"engine":1,"extent":32,"size":0,"face":"","logo":0,"combined":false,"multiFaces":"top/bottom"}}');
do $$ begin assert editor_trials()#>>'{1111111111111111,size}'='24'; end $$;
insert into artwork_processing select model_key,'live',1,rules from artwork_processing;
do $$ begin
  assert editor_trials()#>>'{1111111111111111,extent}'='32';
  assert editor_trials()#>>'{1111111111111111,multiFaces}'='top/bottom';
  perform release_artwork(array[repeat('b',64)],array[2],'withdraw');
  assert editor_trials()='{}'::jsonb and editor_surfaces()='[]'::jsonb;
  assert saved_surface('1111111111111111')->>'key'='1111111111111111';
end $$;
reset role;
delete from artwork_operators;
set local role anon;
do $$ begin
  assert editor_trials()='{}'::jsonb;
  assert not exists(select from artwork_processing where stage='draft');
  assert artwork_structure('1111111111111111') is null;
  assert not has_function_privilege('anon','public.save_artwork_structure(text,integer,integer,jsonb)','EXECUTE');
end $$;
SQL
echo 'Trial privacy, draft isolation, publication, withdrawal and pinned design passed'

# Exercise the public operations with separate guest, buyer and sales identities.
db -f - <<'SQL'
create or replace function auth.uid() returns uuid language sql as
$$select nullif(current_setting('test.uid',true),'')::uuid$$;
insert into auth.users values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into sales_staff values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Sales',true);
insert into designs(id,owner_id,draft_recipe,name) values
('cccccccc-cccc-cccc-cccc-cccccccccccc','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','{"layers":[]}','Demo');
set local role anon;
do $$
declare k uuid:=gen_random_uuid(); p jsonb:=jsonb_build_object('key',k,'name','Guest','subject','sample','message','Sample','email','guest@example.test');
ref text; t jsonb;
begin
 ref:=sales_submit(p);
 assert sales_submit(p)=ref;
 assert sales_inbox('{}')->'items'='[]'::jsonb;
 t:=sales_inbox(p)->'items'->0;
 assert t->>'ref'=ref;
 begin
   perform sales_action(jsonb_build_object('id',t->>'id','version',0,'action','message','text','forged'));
   raise exception 'Missing key allowed';
 exception when raise_exception then assert sqlerrm='Access denied'; end;
end $$;
set local role authenticated;
do $$
declare buyer text:='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'; agent text:='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
req jsonb:=jsonb_build_object('key',gen_random_uuid(),'name','Buyer','subject','quote','quantity',1500,
 'design','cccccccc-cccc-cccc-cccc-cccccccccccc','message','Quote','email','buyer@example.test');
t jsonb; a jsonb; owner jsonb;
begin
 perform set_config('test.uid',agent,true);
 begin
   perform sales_submit(req);
   raise exception 'Cross-account request allowed';
 exception when raise_exception then assert sqlerrm='Select your own saved design';end;
 perform set_config('test.uid',buyer,true);
 perform sales_submit(req);
 begin
   perform sales_inbox('{"staff":true}');
   raise exception 'Staff role bypass';
 exception when raise_exception then assert sqlerrm='Sales access required';end;
 owner:=jsonb_build_object('id',sales_inbox('{}')->'items'->0->>'id');
 a:=owner||'{"staff":true}'::jsonb;
 perform set_config('test.uid',agent,true);
 perform sales_action(a||jsonb_build_object('action','assign','owner',agent,'version',0));
 perform sales_action(a||'{"action":"note","text":"internal","version":1}'::jsonb);
 perform sales_action(a||jsonb_build_object('action','draft','price','3.20','text','terms','days',18,'currency','HKD','until',current_date+10,'version',2));
 begin
   perform sales_action(a||'{"action":"sent","version":3}'::jsonb);
   raise exception 'Unapproved quote sent';
 exception when raise_exception then assert sqlerrm='Action unavailable';end;
 perform set_config('test.uid',buyer,true);
 t:=sales_inbox(owner)->'items'->0;
 assert t->>'draft' is null and jsonb_array_length(t->'events')=1 and t->'snapshot'->>'name'='Demo';
 perform set_config('test.uid',agent,true);
 perform sales_action(a||'{"action":"approve","version":3}'::jsonb);
 perform sales_action(a||'{"action":"sent","version":4}'::jsonb);
 perform set_config('test.uid',buyer,true);
 assert (sales_inbox(owner)->'items'->0->'events'->1->'data'->>'total')::numeric=4800;
 begin
   perform sales_action(owner||'{"action":"accept","version":4}'::jsonb);
   raise exception 'Stale acceptance';
 exception when raise_exception then assert sqlerrm like 'Case changed%';end;
 perform sales_action(owner||'{"action":"decline","version":5}'::jsonb);
 assert sales_inbox(owner)->'items'->0->>'state'='declined';
end $$;
SQL
echo 'Sales receipt, ownership, private notes, approval, amount, conflict and decline passed'

db -f - <<'SQL'
-- All changes below are confined to the disposable PostgreSQL cluster.
insert into sales_cases(request_key,buyer,guest,contact,subject,message,assigned,state,draft)
select gen_random_uuid(),'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false,
 '{"name":"Followup fixture"}','quote','Followup fixture','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','sent',
 jsonb_build_object('until',(now() at time zone 'Asia/Hong_Kong')::date+case when n=1 then -1 else 2 end)
from generate_series(1,35) n;
insert into sales_events(case_id,kind,internal,payload,created_at)
select id,'sent',false,draft,now()-interval '8 days' from sales_cases where message='Followup fixture';
set local role authenticated;
do $$
declare args jsonb:='{"search":"Followup fixture","mine":"yes","queue":"expired"}';
item jsonb; task jsonb; today date:=(now() at time zone 'Asia/Hong_Kong')::date;
begin
 perform set_config('test.uid','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
 assert sales_queue(args)->'counts'->>'late'='35';
 assert sales_queue(args)->'counts'->>'soon'='34';
 assert jsonb_array_length(sales_queue(args||'{"queue":"all","offset":30}'::jsonb)->'items')=5;
 item:=sales_queue(args)->'items'->0;
 task:=jsonb_build_object('id',item->>'id','action','schedule','version',0,'date',today);
 perform sales_followup(task);
 assert sales_queue(args)->'counts'->>'today'='1';
 assert sales_queue(args)->'items'->0->>'expiry'=(today-1)::text;
 begin
   perform sales_followup(task);
   raise exception 'stale version accepted';
 exception when raise_exception then assert sqlerrm='Case changed';end;
 perform sales_followup(task||'{"action":"complete","version":1}'::jsonb);
 assert sales_queue(args)->'items'->0->>'due' is null;
 perform set_config('test.uid','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
 assert jsonb_array_length(sales_inbox(task)->'items'->0->'events')=1;
 begin
   perform sales_queue(args);
   raise exception 'Member opened staff queue';
 exception when raise_exception then assert sqlerrm='Sales access required';end;
end $$;
SQL
echo 'Follow-up pagination, expiry, schedule, stale write, completion and privacy passed'

db -f - <<'SQL'
insert into artwork_operators(user_id) values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') on conflict do nothing;
set local role authenticated;
do $$
begin
 perform set_config('test.uid','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
 insert into structure_templates(label,source_key,category,parts,layout,profile)
 values('Series A','1111111111111111','Panels',1,'[{"name":"Plate","indices":[0]}]','[[0,0,0,2,2,2,24,12]]');
 assert (select count(*) from structure_templates)=1;
 assert apply_structure_template('abcdab0000000001',1,0,'[{"name":"Plate","indices":[0]}]',(select id from structure_templates),'Panels',false)=1;
 begin
   perform apply_structure_template('abcdab0000000001',1,0,'[{"name":"Plate","indices":[0]}]',(select id from structure_templates),'Panels',false);
   raise exception 'Overwrite';
 exception when raise_exception then assert sqlerrm='Structure changed';end;
 begin
   perform apply_structure_template('1212121212121212',1,0,'[{"name":"Plate","indices":[0]}]',(select id from structure_templates),'Panels',true);
   raise exception 'Private mismatch';
 exception when raise_exception then assert sqlerrm='Release changed';end;
 assert save_artwork_structure('abc123abcd123abc',1,0,null)=1;
 assert save_artwork_structure('abc123abcd123abc',1,1,'[{"name":"A","indices":[0]}]')=2;
 assert save_artwork_structure('abc123abcd123abc',1,2,null)=3;
 assert save_artwork_structure('abc123abcd123abc',1,3,(select groups from structure_history where model_key='abc123abcd123abc' and revision=2))=4;
 assert artwork_structure('abc123abcd123abc')->'groups'->0->>'name'='A';
 assert (select count(*) from structure_history where model_key='abc123abcd123abc')=3;
 begin
  perform save_artwork_structure('abc123abcd123abc',1,3,null);
  raise exception 'Stale write';
 exception when raise_exception then assert sqlerrm='Structure changed';end;
 assert not has_table_privilege('anon','public.structure_history','SELECT');
 assert not has_table_privilege('authenticated','public.structure_history','UPDATE');
 perform set_config('test.uid','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
 assert not exists(select from structure_templates);
 assert not exists(select from structure_history);
 begin
   perform apply_structure_template('1212121212121212',1,0,null,null,'Panels',false);
   raise exception 'Permission';
 exception when raise_exception then assert sqlerrm='Operator required';end;
 delete from structure_templates;
 assert not found;
 assert not has_table_privilege('anon','public.structure_templates','SELECT');
end $$;
SQL
echo 'Operator-only series templates and member isolation passed'
