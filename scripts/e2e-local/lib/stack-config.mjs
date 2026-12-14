const ISOLATED_PORT_OFFSETS = {
  api: 1,
  db: 2,
  studio: 3,
  inbucket: 4,
  analytics: 7,
  pooler: 9,
};

export function requireIsolatedStackConfig(env = process.env) {
  const projectId = env.E2E_PROJECT_ID;
  const portBaseText = env.E2E_PORT_BASE;
  if (!projectId || !portBaseText) {
    throw new Error("Refusing to start, reset, or stop E2E Supabase: set E2E_PROJECT_ID and E2E_PORT_BASE explicitly");
  }
  if (!/^[a-z][a-z0-9-]{2,48}$/.test(projectId)) throw new Error("E2E_PROJECT_ID must be a lowercase project slug");
  const portBase = Number(portBaseText);
  if (!Number.isInteger(portBase) || portBase < 1024 || portBase + Math.max(...Object.values(ISOLATED_PORT_OFFSETS)) > 65535) {
    throw new Error("E2E_PORT_BASE must leave all isolated service ports in the valid TCP range");
  }
  return { projectId, portBase };
}

function setTomlSectionValue(source, section, key, value) {
  const lines = source.split(/\r?\n/);
  const header = `[${section}]`;
  let start = lines.findIndex((line) => line.trim() === header);
  if (start < 0) {
    while (lines.length && lines.at(-1) === "") lines.pop();
    lines.push("", header, `${key} = ${value}`);
    return `${lines.join("\n")}\n`;
  }

  let end = lines.findIndex((line, index) => index > start && /^\s*\[[^\]]+\]\s*$/.test(line));
  if (end < 0) end = lines.length;
  const setting = new RegExp(`^\\s*${key}\\s*=`);
  const existing = lines.findIndex((line, index) => index > start && index < end && setting.test(line));
  if (existing >= 0) lines[existing] = `${key} = ${value}`;
  else lines.splice(end, 0, `${key} = ${value}`);
  return `${lines.join("\n").replace(/\n*$/, "")}\n`;
}

/** Apply explicit, isolated Supabase identity and host-port overrides. */
export function configureIsolatedStack(source, { projectId, portBase }) {
  if (typeof projectId !== "string" || !/^[a-z][a-z0-9-]{2,48}$/.test(projectId)) {
    throw new Error("E2E_PROJECT_ID must be a lowercase project slug");
  }
  const configuredId = source.match(/^project_id\s*=\s*"([^"]+)"\s*$/m)?.[1];
  if (!configuredId) throw new Error("Supabase config has no project_id");
  if (projectId === configuredId) throw new Error("E2E_PROJECT_ID must differ from the repository project_id");
  if (!Number.isInteger(portBase) || portBase < 1024 || portBase + Math.max(...Object.values(ISOLATED_PORT_OFFSETS)) > 65535) {
    throw new Error("E2E_PORT_BASE must leave all isolated service ports in the valid TCP range");
  }

  let result = source.replace(/^project_id\s*=\s*"[^"]+"\s*$/m, `project_id = "${projectId}"`);
  const entries = [
    ["api", ISOLATED_PORT_OFFSETS.api],
    ["db", ISOLATED_PORT_OFFSETS.db],
    ["studio", ISOLATED_PORT_OFFSETS.studio],
    ["inbucket", ISOLATED_PORT_OFFSETS.inbucket],
    ["analytics", ISOLATED_PORT_OFFSETS.analytics],
    ["db.pooler", ISOLATED_PORT_OFFSETS.pooler],
  ];
  for (const [section, offset] of entries) result = setTomlSectionValue(result, section, "port", portBase + offset);
  return result;
}

/** Validate actual CLI status before the harness runs its destructive db reset. */
export function assertIsolatedStackEndpoints(status, { projectId, portBase }) {
  if (!projectId || portBase == null) {
    throw new Error("Refusing database reset: explicit E2E project ID and port base are required");
  }
  if (status.API_URL !== `http://127.0.0.1:${portBase + ISOLATED_PORT_OFFSETS.api}` ||
      !status.DB_URL?.includes(`:${portBase + ISOLATED_PORT_OFFSETS.db}/`)) {
    throw new Error(`Refusing database reset: Supabase endpoints do not match isolated project ${projectId}`);
  }
}
