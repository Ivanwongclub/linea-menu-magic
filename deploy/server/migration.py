"""Explicit, cumulative, backward-compatible SQL releases only."""
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
# Never glob the whole SQL history. No seeds, artwork imports or cleanup scripts.
BASELINE = [
    '20261216140000_product_processing_rules',
    '20261216142000_private_artwork',
    '20261216150000_private_catalogues',
    '20261216170000_artwork_products',
    '20261216190000_artwork_processing',
    '20261217220000_artwork_releases',
    '20261217230000_artwork_queue',
]
TRIAL_RPC = '20261220100000_editor_trials'
FUNCTIONS = [TRIAL_RPC, '20261222010000_joint_trial_size', '20261222020000_multi_face_trial']
FOLLOWUPS = '20261222040000_sales_followups'
FILES = [*BASELINE, *FUNCTIONS, '20261222030000_sales_inbox', FOLLOWUPS, '20261222050000_artwork_structures', '20261222060000_structure_templates', '20261222070000_structure_history', '20261222080000_batch_structure']
CATALOGUE = [
    '20261224010000_catalogue_links',
    '20261224020000_catalogue_privacy',
    '20261224030000_private_product_media',
    '20261224040000_history_scope',
    '20261224041000_member_logo_paths',
    '20261224042000_history_attachments',
    '20261224050000_product_workbook',
    '20261224060000_editor_product_metadata',
    '20261224070000_import_history',
    '20261227070000_artwork_card_defaults',
    '20261228080000_member_list_quote_lines',
    '20261229080000_part_types_order_progress',
    '20261230080000_sales_order_queue',
    '20261231080000_production_rules_shipments',
    '20261231120000_design_production_check',
    '20261231150000_production_batch_proof',
    '20261231180000_design_signoff',
]
CHECK = """
DO $checks$
BEGIN
 IF to_regprocedure('public.take_artwork()') IS NULL
    OR to_regprocedure('public.editor_trials()') IS NULL
    OR to_regprocedure('public.editor_surfaces()') IS NULL
    OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.artwork_intakes'::regclass
                   AND tgname='queue_artwork' AND tgenabled IN ('O','A'))
    OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname='winc_converter' AND NOT rolcanlogin)
    OR (SELECT count(*) FROM storage.buckets WHERE id IN ('artwork-originals','editor-surfaces') AND public IS FALSE) <> 2
 THEN RAISE EXCEPTION 'Missing processing prerequisites'; END IF;
 IF has_function_privilege('anon','public.take_artwork()','execute')
    OR has_function_privilege('authenticated','public.take_artwork()','execute')
    OR NOT has_function_privilege('winc_converter','public.take_artwork()','execute')
    OR has_function_privilege('winc_converter','public.release_artwork(text[],integer[],text,text,text[])','execute')
 THEN RAISE EXCEPTION 'Worker grants mismatch'; END IF;
END $checks$;
"""


def plan(baseline, catalogue=True):
    if baseline not in ('existing', 'pre-artwork'):
        raise ValueError('Set an audited baseline')
    sql = ["""SET LOCAL ROLE postgres;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='90s';
DO $$ BEGIN
 IF NOT pg_try_advisory_xact_lock(947020186) THEN RAISE EXCEPTION 'Deployment busy'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS winc_deploy;
REVOKE ALL ON SCHEMA winc_deploy FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS winc_deploy.history(
 name text PRIMARY KEY, digest text NOT NULL, adopted boolean NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON winc_deploy.history FROM PUBLIC,anon,authenticated;
"""]
    for name in FILES + (CATALOGUE if catalogue else []):
        raw = (ROOT / 'supabase/migrations' / (name + '.sql')).read_bytes()
        digest = sha256(raw).hexdigest()
        source = raw.decode()
        if name in CATALOGUE:
            source = re.sub(r"(?im)^create policy [a-z_]+ on (?:public[.]artwork_processing|storage[.]objects) [^;]+;", lambda m: "RESET ROLE;" + chr(10) + m[0] + chr(10) + "SET LOCAL ROLE postgres;", source)
        tables = re.findall(r'(?im)^create table public\.([a-z_]+)', source)
        if not tables and name not in CATALOGUE and name not in FUNCTIONS and name not in (FOLLOWUPS, '20261222080000_batch_structure'):
            raise ValueError(name)
        sql.append(f"""
DO $$ BEGIN
 IF EXISTS(SELECT FROM winc_deploy.history WHERE name='{name}' AND digest<>'{digest}')
 THEN RAISE EXCEPTION 'SQL checksum drift: {name}'; END IF;
END $$;
SELECT NOT EXISTS(SELECT FROM winc_deploy.history WHERE name='{name}') AS pending \\gset
\\if :pending
""")
        adopt = baseline == 'existing' and name in BASELINE
        if not adopt:
            grant = 'grant winc_converter to authenticator,supabase_storage_admin;'
            sql.append(source.replace(grant, 'RESET ROLE;\n'+grant+'\nSET LOCAL ROLE postgres;'))
        sql.append(f"INSERT INTO winc_deploy.history(name,digest,adopted) VALUES ('{name}','{digest}',{str(adopt).lower()});\n\\endif")
        for table in tables:
            sql.append(f"""DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.{table}'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'Missing RLS: {table}'; END IF;
END $$;""")
    sql.extend([CHECK, "NOTIFY pgrst,'reload schema';"])
    return '\n'.join(sql)
