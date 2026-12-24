import { transaction } from "./connection.mjs";

const password = process.env.DB_APP_PASSWORD;
if (!password || password === process.env.DB_PASSWORD || !/^[a-zA-Z0-9._~-]+$/.test(password)) {
  throw new Error("Set a distinct, URL-safe DB_APP_PASSWORD.");
}

await transaction(async (client) => {
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('asasakay.migrations'))`;
  const [role] = await client.$queryRaw`
    SELECT shobj_description(oid, 'pg_authid') AS description, rolsuper
    FROM pg_roles WHERE rolname = 'asasakay_app'
  `;
  if (!role) {
    // CREATE ROLE cannot bind parameters directly. Scope the secret to this transaction.
    await client.$executeRaw`SELECT set_config('asasakay.app_password', ${password}, true)`;
    await client.$executeRaw`
      DO $$
      BEGIN
        EXECUTE format('CREATE ROLE asasakay_app LOGIN PASSWORD %L', current_setting('asasakay.app_password'));
        COMMENT ON ROLE asasakay_app IS 'AsaSakay runtime';
      END $$`;
  } else if (role.rolsuper || role.description !== "AsaSakay runtime") {
    throw new Error("Refusing to change an existing unmanaged asasakay_app role.");
  }
});
