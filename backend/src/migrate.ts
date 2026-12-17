import fs from "node:fs";
import path from "node:path";
import pool from "./config/database";
export async function migrate() {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(720041)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())",
    );
    for (const name of ["schema.sql", "v2.sql", "v4.sql", "v5.sql", "v6.sql"]) {
      if (
        (await c.query("SELECT 1 FROM schema_migrations WHERE name=$1", [name]))
          .rowCount
      )
        continue;
      await c.query(
        fs.readFileSync(
          path.resolve(__dirname, "../../database", name),
          "utf8",
        ),
      );
      await c.query("INSERT INTO schema_migrations(name) VALUES($1)", [name]);
    }
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
if (require.main === module)
  migrate()
    .then(() => console.log("Migrations complete"))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
