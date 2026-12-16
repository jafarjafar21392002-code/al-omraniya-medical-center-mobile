import bcrypt from "bcryptjs";
import pool from "./config/database";
import { migrate } from "./migrate";
import { transaction } from "./core";

// Fictional data for the academic demonstration. Every name, phone number and
// e-mail below is invented. Running the script again is safe: existing
// accounts keep their passwords and nothing is deleted.
const doctors = [
  {
    name: "د. ليلى حمد",
    email: "doctor.demo@amroniya.local",
    specialty: "طب الأسرة",
    phone: "0000-100-001",
    bio: "طبيبة أسرة (شخصية خيالية للعرض الجامعي). Family physician — fictional demo profile.",
  },
  {
    name: "د. رامي علي",
    email: "cardio.demo@amroniya.local",
    specialty: "القلب",
    phone: "0000-100-002",
    bio: "اختصاصي أمراض القلب (شخصية خيالية). Cardiologist — fictional demo profile.",
  },
  {
    name: "د. هالة سليمان",
    email: "pediatrics.demo@amroniya.local",
    specialty: "طب الأطفال",
    phone: "0000-100-003",
    bio: "اختصاصية طب الأطفال (شخصية خيالية). Paediatrician — fictional demo profile.",
  },
  {
    name: "د. يوسف ناصر",
    email: "derm.demo@amroniya.local",
    specialty: "الجلدية",
    phone: "0000-100-004",
    bio: "اختصاصي الأمراض الجلدية (شخصية خيالية). Dermatologist — fictional demo profile.",
  },
];
const patients = [
  { name: "مريض تجريبي", email: "patient.demo@amroniya.local", phone: "0000-200-001" },
  { name: "مريضة تجريبية ثانية", email: "patient2.demo@amroniya.local", phone: "0000-200-002" },
];
const times = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"];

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
    await c.query(
      "INSERT INTO center_settings(center_id,phone,address) VALUES($1,$2,$3) ON CONFLICT(center_id) DO UPDATE SET phone=CASE WHEN center_settings.phone='' THEN excluded.phone ELSE center_settings.phone END,address=CASE WHEN center_settings.address='' THEN excluded.address ELSE center_settings.address END",
      [
        center.id,
        "0000-000-000",
        "عنوان خيالي للعرض الجامعي — Fictional address for the academic demo",
      ],
    );
    const tz =
      (
        await c.query(
          "SELECT timezone FROM center_settings WHERE center_id=$1",
          [center.id],
        )
      ).rows[0]?.timezone || "Asia/Damascus";
    const ids: Record<string, number> = {};
    for (const d of doctors) {
      const u = (
        await c.query(
          "INSERT INTO users(center_id,name,email,password_hash,role,specialty,phone,bio) VALUES($1,$2,$3,$4,'doctor',$5,$6,$7) ON CONFLICT(email) DO UPDATE SET specialty=excluded.specialty,phone=excluded.phone,bio=excluded.bio RETURNING id",
          [center.id, d.name, d.email, hash, d.specialty, d.phone, d.bio],
        )
      ).rows[0];
      ids[d.email] = u.id;
      const dep = (
        await c.query(
          "INSERT INTO departments(center_id,name) VALUES($1,$2) ON CONFLICT(center_id,name) DO UPDATE SET name=excluded.name RETURNING id",
          [center.id, d.specialty],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO doctor_departments VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [center.id, u.id, dep.id],
      );
      await c.query("SELECT pg_advisory_xact_lock($1)", [u.id]);
      // Six 30-minute slots each morning for the next seven days, in the
      // center's time zone, skipping any time that would overlap an existing slot.
      await c.query(
        "INSERT INTO slots(center_id,doctor_id,starts_at) SELECT $1,$2,t FROM generate_series(1,7) d CROSS JOIN unnest($3::time[]) h CROSS JOIN LATERAL (SELECT ((date_trunc('day',now() AT TIME ZONE $4)+d*interval '1 day'+h) AT TIME ZONE $4) AS t) x WHERE NOT EXISTS(SELECT 1 FROM slots s WHERE s.doctor_id=$2 AND s.starts_at<t+interval '30 minutes' AND s.starts_at+s.duration_minutes*interval '1 minute'>t) ON CONFLICT DO NOTHING",
        [center.id, u.id, times, tz],
      );
    }
    for (const p of patients) {
      ids[p.email] = (
        await c.query(
          "INSERT INTO users(center_id,name,email,password_hash,role,phone) VALUES($1,$2,$3,$4,'patient',$5) ON CONFLICT(email) DO UPDATE SET phone=excluded.phone RETURNING id",
          [center.id, p.name, p.email, hash, p.phone],
        )
      ).rows[0].id;
    }
    // Two sample bookings for the first patient, only when they have none upcoming.
    const patient = ids["patient.demo@amroniya.local"];
    const upcoming = (
      await c.query(
        "SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.patient_id=$1 AND a.status IN ('booked','confirmed') AND s.starts_at>now()",
        [patient],
      )
    ).rowCount;
    if (!upcoming)
      for (const [email, nth, status] of [
        ["doctor.demo@amroniya.local", 0, "booked"],
        ["cardio.demo@amroniya.local", 8, "confirmed"],
      ] as const) {
        const slot = (
          await c.query(
            "SELECT s.id FROM slots s WHERE s.doctor_id=$1 AND s.active AND s.starts_at>now() AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.slot_id=s.id AND a.status<>'cancelled') ORDER BY s.starts_at OFFSET $2 LIMIT 1",
            [ids[email], nth],
          )
        ).rows[0];
        if (slot)
          await c.query(
            "INSERT INTO appointments(center_id,slot_id,patient_id,status) VALUES($1,$2,$3,$4)",
            [center.id, slot.id, patient, status],
          );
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
