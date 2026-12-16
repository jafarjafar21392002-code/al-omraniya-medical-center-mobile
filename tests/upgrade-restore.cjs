const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomUUID } = require("node:crypto");
require("../backend/node_modules/dotenv").config({
  path: path.resolve(__dirname, "../backend/.env"),
  quiet: true,
});
if (!process.env.DB_NAME?.includes("test"))
  throw Error("Use a disposable test database");
const { Pool } = require("../backend/node_modules/pg");
const snapshotKey = randomUUID();
const connection = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
};
const admin = new Pool(connection);
const tag = randomUUID().slice(0, 8),
  legacy = "amr_legacy_test_" + tag,
  target = "amr_restore_test_" + tag,
  v2db = "amr_v2_test_" + tag;
const root = path.resolve(__dirname, ".."),
  file = path.join(os.tmpdir(), tag + ".amr");
function cli(script, args, db, good = true) {
  const x = spawnSync(
    process.execPath,
    [path.join(root, "backend", "dist", script + ".js"), ...args],
    {
      env: { ...process.env, DB_NAME: db, BACKUP_KEY: snapshotKey },
      encoding: "utf8",
    },
  );
  if (good) assert.equal(x.status, 0, x.stderr + x.stdout);
  else assert.notEqual(x.status, 0);
  return x;
}
test("V1/V2 non-destructive upgrade and encrypted restore", async (t) => {
  let old, restored, v2;
  try {
    await admin.query(`CREATE DATABASE ${legacy}`);
    await admin.query(`CREATE DATABASE ${target}`);
    old = new Pool({
      ...process.env,
      database: legacy,
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });
    restored = new Pool({
      database: target,
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });
    await t.test("Prepare original V1 schema with existing data", async () => {
      await old.query(
        fs.readFileSync(path.join(root, "database/schema.sql"), "utf8"),
      );
      await old.query(
        "INSERT INTO centers(name) VALUES('Existing center'); INSERT INTO users(center_id,name,email,password_hash,role) VALUES(1,'Existing patient','existing@test.local','old-hash','patient'),(1,'Existing doctor','doctor@test.local','old-hash','doctor'); INSERT INTO slots(center_id,doctor_id,starts_at) VALUES(1,2,'2026-01-01T10:00:00Z'); INSERT INTO appointments(center_id,slot_id,patient_id,status) VALUES(1,1,1,'completed'); INSERT INTO records(center_id,appointment_id,notes) VALUES(1,1,'LEGACY EXACT TEXT فارسی عربي');",
      );
    });
    await t.test(
      "V1 -> current adds schema without changing rows",
      async () => {
        cli("migrate", [], legacy);
        assert.equal(
          (await old.query("SELECT notes FROM records WHERE id=1")).rows[0]
            .notes,
          "LEGACY EXACT TEXT فارسی عربي",
        );
        assert.equal(
          (
            await old.query(
              "SELECT notes FROM medical_visits WHERE legacy_record_id=1",
            )
          ).rows[0].notes,
          "LEGACY EXACT TEXT فارسی عربي",
        );
        assert.equal(
          (await old.query("SELECT password_hash FROM users WHERE id=1"))
            .rows[0].password_hash,
          "old-hash",
        );
      },
    );
    await t.test(
      "V2 clinical text backfill on independent fixture",
      async () => {
        await admin.query(`CREATE DATABASE ${v2db}`);
        v2 = new Pool({ ...connection, database: v2db });
        for (const name of ["schema.sql", "v2.sql"])
          await v2.query(
            fs.readFileSync(path.join(root, "database", name), "utf8"),
          );
        await v2.query(
          "INSERT INTO centers(name) VALUES('V2 center'); INSERT INTO users(center_id,name,email,password_hash,role) VALUES(1,'P','p@test.local','old','patient'),(1,'D','d@test.local','old','doctor'); INSERT INTO slots(center_id,doctor_id,starts_at) VALUES(1,2,'2026-01-01T10:00:00Z'); INSERT INTO appointments(center_id,slot_id,patient_id,status) VALUES(1,1,1,'completed'); INSERT INTO records(center_id,appointment_id,notes) VALUES(1,1,'V2 notes'); INSERT INTO clinical_details(record_id,diagnosis,prescription,vitals,report,published) VALUES(1,'legacy diagnosis','legacy rx','legacy vitals','unpublished',false)",
        );
        cli("migrate", [], v2db);
        assert.equal(
          (await v2.query("SELECT description FROM diagnoses")).rows[0]
            .description,
          "legacy diagnosis",
        );
        assert.equal(
          (await v2.query("SELECT notes FROM prescriptions")).rows[0].notes,
          "legacy rx",
        );
        assert.equal(
          (await v2.query("SELECT legacy_text FROM vital_signs")).rows[0]
            .legacy_text,
          "legacy vitals",
        );
        assert.equal(
          (await v2.query("SELECT status FROM medical_reports")).rows[0].status,
          "draft",
        );
      },
    );
    await t.test(
      "Backup encrypted; restore to empty DB preserves rows and sequences",
      async () => {
        cli("backup", ["backup", file], legacy);
        assert(!fs.readFileSync(file).includes(Buffer.from("LEGACY EXACT")));
        cli("backup", ["restore", file, "--confirm=" + target], target);
        for (const table of [
          "users",
          "appointments",
          "records",
          "medical_visits",
          "clinical_details",
        ])
          assert.deepEqual(
            (await restored.query("SELECT * FROM " + table + " ORDER BY 1"))
              .rows,
            (await old.query("SELECT * FROM " + table + " ORDER BY 1")).rows,
          );
        const id = (
          await restored.query(
            "INSERT INTO centers(name,slug) VALUES('After restore','after') RETURNING id",
          )
        ).rows[0].id;
        assert.equal(id, 2);
      },
    );
    await t.test("Restore refuses nonempty target and wrong key", async () => {
      cli("backup", ["restore", file, "--confirm=" + target], target, false);
      assert.equal(
        (await restored.query("SELECT count(*) FROM users")).rows[0].count,
        "2",
      );
      const x = spawnSync(
        process.execPath,
        [
          path.join(root, "backend/dist/backup.js"),
          "restore",
          file,
          "--confirm=" + target,
        ],
        {
          env: {
            ...process.env,
            DB_NAME: target,
            BACKUP_KEY: randomUUID(),
          },
          encoding: "utf8",
        },
      );
      assert.notEqual(x.status, 0);
    });
    await t.test("Migration can run again after restore", async () => {
      cli("migrate", [], target);
      assert.equal(
        (await restored.query("SELECT count(*) FROM medical_visits")).rows[0]
          .count,
        "1",
      );
    });
  } finally {
    await old?.end();
    await restored?.end();
    await v2?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${legacy} WITH (FORCE)`);
    await admin.query(`DROP DATABASE IF EXISTS ${target} WITH (FORCE)`);
    await admin.query(`DROP DATABASE IF EXISTS ${v2db} WITH (FORCE)`);
    await admin.end();
    fs.rmSync(file, { force: true });
  }
});
