import test from "node:test";
import assert from "node:assert/strict";
import { assertIsolatedStackEndpoints, configureIsolatedStack, requireIsolatedStackConfig } from "../lib/stack-config.mjs";

const baseConfig = `project_id = "linea-local"\n\n[functions.demo]\nverify_jwt = true\n`;

test("isolated Supabase config keeps a unique project ID and assigns separate service ports", () => {
  const configured = configureIsolatedStack(baseConfig, { projectId: "wincyc-e2e-test", portBase: 55420 });
  assert.match(configured, /^project_id = "wincyc-e2e-test"/);
  for (const [section, port] of [["api", 55421], ["db", 55422], ["studio", 55423], ["inbucket", 55424], ["analytics", 55427], ["db.pooler", 55429]]) {
    assert.match(configured, new RegExp(`\\[${section.replaceAll(".", "\\.")}\\][\\s\\S]*?port = ${port}(?:\\n|$)`));
  }
  assert.match(configured, /\[functions\.demo\]\nverify_jwt = true/);
});

test("isolated config updates existing port values rather than duplicating keys", () => {
  const config = `project_id = "linea-local"\n[api]\nport = 54321\n[db]\nport = 54322\n`;
  const configured = configureIsolatedStack(config, { projectId: "wincyc-e2e-test", portBase: 55420 });
  assert.equal((configured.match(/^\[api\]$/gm) ?? []).length, 1);
  assert.equal((configured.match(/^\[db\]$/gm) ?? []).length, 1);
  assert.match(configured, /\[api\]\nport = 55421/);
  assert.match(configured, /\[db\]\nport = 55422/);
});

test("isolated config refuses unsafe identity and port inputs", () => {
  assert.throws(() => configureIsolatedStack(baseConfig, { projectId: "linea-local", portBase: 55420 }), /must differ/);
  assert.throws(() => configureIsolatedStack(baseConfig, { projectId: "Unsafe", portBase: 55420 }), /lowercase project slug/);
  assert.throws(() => configureIsolatedStack(baseConfig, { projectId: "wincyc-e2e-test", portBase: 65530 }), /valid TCP range/);
});

test("database reset guard rejects endpoints that do not match the isolated ports", () => {
  const matching = { API_URL: "http://127.0.0.1:55421", DB_URL: "postgresql://local@127.0.0.1:55422/postgres" };
  assert.doesNotThrow(() => assertIsolatedStackEndpoints(matching, { projectId: "wincyc-e2e-test", portBase: 55420 }));
  assert.throws(() => assertIsolatedStackEndpoints(matching, {}), /explicit E2E project ID and port base are required/);
  assert.throws(() => assertIsolatedStackEndpoints({ ...matching, DB_URL: "postgresql://local@127.0.0.1:54322/postgres" }, { projectId: "wincyc-e2e-test", portBase: 55420 }), /Refusing database reset/);
});

test("manual E2E lifecycle refuses missing or malformed isolation inputs", () => {
  assert.throws(() => requireIsolatedStackConfig({}), /set E2E_PROJECT_ID and E2E_PORT_BASE explicitly/);
  assert.throws(() => requireIsolatedStackConfig({ E2E_PROJECT_ID: "wincyc-e2e-test", E2E_PORT_BASE: "not-a-port" }), /valid TCP range/);
  assert.deepEqual(requireIsolatedStackConfig({ E2E_PROJECT_ID: "wincyc-e2e-test", E2E_PORT_BASE: "55420" }), { projectId: "wincyc-e2e-test", portBase: 55420 });
});
