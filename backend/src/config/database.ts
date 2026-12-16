import dotenv from "dotenv";
import { Pool, types } from "pg";
import path from "node:path";

dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });
// DATE has no time zone. Keep it as YYYY-MM-DD across API and backups.
types.setTypeParser(1082, (value) => value);

export function databaseTLS(
  mode = process.env.DB_SSL,
  ca = process.env.DB_CA_CERT,
) {
  if (!mode || mode === "disable") return false;
  if (mode !== "verify-full")
    throw Error("DB_SSL must be verify-full or disable");
  return {
    rejectUnauthorized: true,
    ...(ca ? { ca: ca.replace(/\\n/g, "\n") } : {}),
  };
}
const pool = new Pool({
  ssl: databaseTLS(),
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error.message);
});

export async function connectDatabase(): Promise<void> {
  await pool.query("SELECT 1");
  console.log("PostgreSQL connected successfully");
}

export default pool;
