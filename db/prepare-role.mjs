import { transaction } from "./connection.mjs";

const roles = [
  ["asasakay_app", "AsaSakay runtime", process.env.DB_APP_PASSWORD],
  ["asasakay_admin", "AsaSakay admin runtime", process.env.DB_ADMIN_PASSWORD],
];
const passwords = new Set([process.env.DB_PASSWORD]);
for (const [name, , password] of roles) {
  if (!password || passwords.has(password) || !/^[a-zA-Z0-9._~-]+$/.test(password)) {
    throw new Error(`Set a distinct, URL-safe database password for ${name}.`);
  }
  passwords.add(password);
}

await transaction(async (client) => {
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('asasakay.migrations'))`;
  for (const [name, description, password] of roles) {
    const [role] = await client.$queryRaw`
      SELECT shobj_description(oid, 'pg_authid') AS description, rolsuper
      FROM pg_roles WHERE rolname = ${name}
    `;
    if (role) {
      if (role.rolsuper || role.description !== description) {
        throw new Error(`Refusing to use an unmanaged ${name} role.`);
      }
      continue;
    }
    // CREATE ROLE cannot bind parameters. Scope settings to this transaction.
    await client.$executeRaw`SELECT set_config('asasakay.role', ${name}, true),
      set_config('asasakay.description', ${description}, true),
      set_config('asasakay.password', ${password}, true)`;
    await client.$executeRaw`
      DO $$
      DECLARE runtime_role text := current_setting('asasakay.role');
      BEGIN
        EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L', runtime_role, current_setting('asasakay.password'));
        EXECUTE format('COMMENT ON ROLE %I IS %L', runtime_role, current_setting('asasakay.description'));
      END $$`;
  }
});
