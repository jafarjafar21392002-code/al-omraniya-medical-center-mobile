import bcrypt from "bcryptjs";
import pool from "./config/database";
import { migrate } from "./migrate";
import { transaction } from "./core";
async function seed() {
  const password = process.env.DEMO_PASSWORD;
  if (
    !password ||
    password.length < 12 ||
    Buffer.byteLength(password, "utf8") > 72
  )
    throw Error(
      "Set DEMO_PASSWORD (12+ characters). Synthetic accounts only; existing passwords never change.",
    );
  await migrate();
  const hash = await bcrypt.hash(password, 12);
  await transaction(async (c) => {
    const center = (
      await c.query("SELECT id FROM centers WHERE name='Al Amroniya'")
    ).rows[0];
    if (!center) throw Error("Run setup first");
    for (const [name, email, role, specialty] of [
      ["د. ليلى حمد", "doctor.demo@amroniya.local", "doctor", "طب الأسرة"],
      ["د. رامي علي", "cardio.demo@amroniya.local", "doctor", "القلب"],
      ["مريض تجريبي", "patient.demo@amroniya.local", "patient", ""],
    ]) {
      const u = (
        await c.query(
          "INSERT INTO users(center_id,name,email,password_hash,role,specialty) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id",
          [center.id, name, email, hash, role, specialty],
        )
      ).rows[0];
      if (role === "doctor") {
        const d = (
          await c.query(
            "INSERT INTO departments(center_id,name) VALUES($1,$2) ON CONFLICT(center_id,name) DO UPDATE SET name=excluded.name RETURNING id",
            [center.id, specialty],
          )
        ).rows[0];
        await c.query(
          "INSERT INTO doctor_departments VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [center.id, u.id, d.id],
        );
        await c.query("SELECT pg_advisory_xact_lock($1)", [u.id]);
        await c.query(
          "INSERT INTO slots(center_id,doctor_id,starts_at) SELECT $1,$2,t FROM generate_series(date_trunc('day',now())+interval '1 day 9 hours',date_trunc('day',now())+interval '5 days 9 hours',interval '1 day') t WHERE NOT EXISTS(SELECT 1 FROM slots s WHERE s.doctor_id=$2 AND s.starts_at<t+interval '30 minutes' AND s.starts_at+duration_minutes*interval '1 minute'>t) ON CONFLICT DO NOTHING",
          [center.id, u.id],
        );
      }
    }
  });
  console.log("Synthetic demo accounts ready. Existing passwords unchanged.");
}
seed()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
