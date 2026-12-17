import fs from "node:fs/promises";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import path from "node:path";
import pool from "./config/database";
import { transaction } from "./core";
export const tables = [
  "centers",
  "users",
  "slots",
  "appointments",
  "records",
  "audit_logs",
  "departments",
  "clinical_details",
  "notifications",
  "center_settings",
  "clinical_access_grants",
  "doctor_departments",
  "doctor_availability",
  "doctor_leaves",
  "sessions",
  "subscription_plans",
  "center_subscriptions",
  "payment_transactions",
  "medical_records",
  "medical_visits",
  "diagnoses",
  "prescriptions",
  "prescription_items",
  "vital_signs",
  "patient_allergies",
  "patient_medical_history",
  "medical_reports",
  "medical_documents",
  "visit_drafts",
  "visit_amendments",
  "subscription_invoices",
  "subscription_history",
  "sent_reminders",
  "schema_migrations",
] as const;
function key() {
  const v = process.env.BACKUP_KEY;
  if (!v || v.startsWith("replace_") || v.length < 16)
    throw Error(
      "Set BACKUP_KEY (16+ characters); keep it separately from backup",
    );
  return v;
}
export async function backup(file: string) {
  const password = key();
  const data = await transaction(async (c) => {
    await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result: Record<string, unknown[]> = {};
    for (const table of tables)
      result[table] = (await c.query(`SELECT * FROM ${table}`)).rows;
    return {
      format: "amroniya-v4",
      created_at: new Date().toISOString(),
      tables: result,
    };
  });
  const salt = randomBytes(16),
    iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", scryptSync(password, salt, 32), iv),
    body = Buffer.concat([
      cipher.update(JSON.stringify(data), "utf8"),
      cipher.final(),
    ]);
  await fs.writeFile(
    file,
    Buffer.concat([Buffer.from("AMR4"), salt, iv, cipher.getAuthTag(), body]),
    { flag: "wx", mode: 0o600 },
  );
  return data;
}
export async function restore(file: string, confirm: string) {
  if (confirm !== process.env.DB_NAME)
    throw Error("Restore requires --confirm=<target DB_NAME>");
  const raw = await fs.readFile(file);
  if (raw.subarray(0, 4).toString() !== "AMR4")
    throw Error("Unsupported backup");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    scryptSync(key(), raw.subarray(4, 20), 32),
    raw.subarray(20, 32),
  );
  decipher.setAuthTag(raw.subarray(32, 48));
  const data = JSON.parse(
    Buffer.concat([
      decipher.update(raw.subarray(48)),
      decipher.final(),
    ]).toString(),
    (_k, v) =>
      v?.type === "Buffer" && Array.isArray(v.data) ? Buffer.from(v.data) : v,
  );
  if (
    data.format !== "amroniya-v4" ||
    tables.some((t) => !Array.isArray(data.tables?.[t]))
  )
    throw Error("Invalid backup");
  await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(720041)");
    if (
      (
        await c.query(
          "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' LIMIT 1",
        )
      ).rowCount
    )
      throw Error(
        "Restore target must be an EMPTY database. Existing data was not changed.",
      );
    for (const name of ["schema.sql", "v2.sql", "v4.sql", "v5.sql", "v6.sql"])
      await c.query(
        await fs.readFile(
          path.resolve(__dirname, "../../database", name),
          "utf8",
        ),
      );
    await c.query(
      "CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())",
    );
    await c.query("TRUNCATE subscription_plans RESTART IDENTITY CASCADE");
    for (const table of tables) {
      for (const row of data.tables[table]) {
        const columns = Object.keys(row);
        if (columns.some((k) => !/^\w+$/.test(k)))
          throw Error("Invalid column");
        await c.query(
          `INSERT INTO ${table} (${columns.map((k) => '"' + k + '"').join(",")}) VALUES(${columns.map((_, i) => "$" + (i + 1)).join(",")})`,
          columns.map((k) => row[k]),
        );
      }
      const seq = (
        await c.query(
          "SELECT pg_get_serial_sequence($1,'id') AS name WHERE EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name='id')",
          [table],
        )
      ).rows[0]?.name;
      if (seq)
        await c.query(
          `SELECT setval($1,coalesce((SELECT max(id) FROM ${table}),1),EXISTS(SELECT 1 FROM ${table}))`,
          [seq],
        );
    }
  });
}
if (require.main === module) {
  const [command, file, confirmation] = process.argv.slice(2);
  (async () => {
    if (!file)
      throw Error(
        "Usage: backup.ts backup FILE | restore FILE --confirm=EMPTY_DB_NAME",
      );
    if (command === "backup") await backup(file);
    else if (command === "restore")
      await restore(file, confirmation?.replace(/^--confirm=/, "") || "");
    else throw Error("Unknown command");
    console.log(command + " complete");
  })()
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
