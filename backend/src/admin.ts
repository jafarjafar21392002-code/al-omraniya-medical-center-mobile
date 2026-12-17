import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import pool from "./config/database";
import { credentials } from "./auth";
import { audit, fail, id, role, transaction } from "./core";
export const admin = Router();
admin.get("/profile", async (_q, r) => {
  const { id, name, email, phone, role, specialty, bio, language, theme } =
    r.locals.user;
  r.json([{ id, name, email, phone, role, specialty, bio, language, theme }]);
});
admin.post("/profile", async (q, r) => {
  const b = z
    .object({
      name: z.string().trim().min(2).max(100),
      phone: z.string().max(40).default(""),
      bio: z.string().max(2000).default(""),
      language: z.enum(["ar", "fa", "en"]).default("ar"),
      theme: z.enum(["light", "dark"]).default("light"),
    })
    .parse(q.body);
  await pool.query(
    "UPDATE users SET name=$1,phone=$2,bio=$3,language=$4,theme=$5 WHERE id=$6",
    [b.name, b.phone, b.bio, b.language, b.theme, r.locals.user.id],
  );
  await audit(r.locals.user, "profile_updated");
  r.json({ ok: true });
});
admin.post("/auth/logout", async (_q, r) => {
  await pool.query("UPDATE sessions SET revoked=true WHERE id=$1", [
    r.locals.sid,
  ]);
  r.json({ ok: true });
});
admin.get("/doctors", async (q, r) => {
  const u = r.locals.user;
  const search = z
    .string()
    .max(100)
    .parse(q.query.search || "");
  const department = q.query.department_id
    ? id.parse(q.query.department_id)
    : null;
  r.json(
    (
      await pool.query(
        "SELECT u.id,u.name,u.specialty,u.bio,u.phone,coalesce(array_agg(d.department_id) FILTER(WHERE d.department_id IS NOT NULL),'{}') AS department_ids FROM users u LEFT JOIN doctor_departments d ON d.center_id=u.center_id AND d.doctor_id=u.id WHERE u.center_id=$1 AND u.role='doctor' AND u.active AND (u.name ILIKE $2 OR u.specialty ILIKE $2) AND ($3::int IS NULL OR EXISTS(SELECT 1 FROM doctor_departments dd WHERE dd.doctor_id=u.id AND dd.department_id=$3)) GROUP BY u.id ORDER BY u.name",
        [u.center_id, "%" + search + "%", department],
      )
    ).rows,
  );
});
admin.get("/users", async (_q, r) => {
  role(r, "admin");
  r.json(
    (
      await pool.query(
        "SELECT id,name,email,role,specialty,phone,bio,active FROM users WHERE center_id=$1 AND role<>'superadmin' ORDER BY id",
        [r.locals.user.center_id],
      )
    ).rows,
  );
});
const createUser = credentials.extend({
  name: z.string().trim().min(2).max(100),
  role: z.enum(["patient", "doctor", "admin"]).default("doctor"),
  specialty: z.string().max(100).default(""),
});
admin.post(["/users", "/doctors"], async (q, r) => {
  role(r, "admin");
  const u = r.locals.user,
    b = createUser.parse({
      ...q.body,
      role: q.path === "/doctors" ? "doctor" : q.body.role,
    });
  const hash = await bcrypt.hash(b.password, 12);
  const result = await transaction(async (c) => {
    await c.query("SELECT id FROM centers WHERE id=$1 FOR UPDATE", [
      u.center_id,
    ]);
    const limit = (
      await c.query(
        "SELECT p.max_users,(SELECT count(*) FROM users WHERE center_id=$1) AS count FROM center_subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.center_id=$1",
        [u.center_id],
      )
    ).rows[0];
    if (Number(limit.count) >= limit.max_users) fail(409, "plan_limit");
    const x = await c.query(
      "INSERT INTO users(center_id,name,email,password_hash,role,specialty) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
      [u.center_id, b.name, b.email, hash, b.role, b.specialty],
    );
    await audit(u, "user_created", x.rows[0].id, c);
    return x.rows[0];
  });
  r.status(201).json(result);
});
admin.post("/users/:id", async (q, r) => {
  role(r, "admin");
  const b = z
    .object({
      name: z.string().trim().min(2).max(100),
      specialty: z.string().max(100).default(""),
      phone: z.string().max(40).default(""),
    })
    .parse(q.body);
  const x = await pool.query(
    "UPDATE users SET name=$1,specialty=$2,phone=$3 WHERE id=$4 AND center_id=$5 AND role<>'superadmin' RETURNING id",
    [
      b.name,
      b.specialty,
      b.phone,
      id.parse(q.params.id),
      r.locals.user.center_id,
    ],
  );
  if (!x.rowCount) fail(404, "not_found");
  await audit(r.locals.user, "user_updated", x.rows[0].id);
  r.json({ ok: true });
});
admin.post("/users/:id/status", async (q, r) => {
  role(r, "admin");
  const u = r.locals.user,
    uid = id.parse(q.params.id),
    active = z.boolean().parse(q.body.active);
  if (uid === u.id) fail(409, "self_disable");
  await transaction(async (c) => {
    await c.query("SELECT id FROM centers WHERE id=$1 FOR UPDATE", [
      u.center_id,
    ]);
    const x = (
      await c.query(
        "SELECT * FROM users WHERE center_id=$1 AND id=$2 AND role<>'superadmin'",
        [u.center_id, uid],
      )
    ).rows[0];
    if (!x) fail(404, "not_found");
    if (
      x.role === "admin" &&
      !active &&
      Number(
        (
          await c.query(
            "SELECT count(*) FROM users WHERE center_id=$1 AND role='admin' AND active",
            [u.center_id],
          )
        ).rows[0].count,
      ) <= 1
    )
      fail(409, "last_admin");
    await c.query("UPDATE users SET active=$1 WHERE id=$2", [active, uid]);
    if (!active)
      await c.query("UPDATE sessions SET revoked=true WHERE user_id=$1", [uid]);
    await audit(u, "user_status", uid, c);
  });
  r.json({ ok: true });
});
admin.get("/departments", async (_q, r) =>
  r.json(
    (
      await pool.query(
        "SELECT * FROM departments WHERE center_id=$1 ORDER BY name",
        [r.locals.user.center_id],
      )
    ).rows,
  ),
);
admin.post("/departments", async (q, r) => {
  role(r, "admin");
  const name = z.string().trim().min(2).max(100).parse(q.body.name);
  const x = await pool.query(
    "INSERT INTO departments(center_id,name) VALUES($1,$2) RETURNING id",
    [r.locals.user.center_id, name],
  );
  await audit(r.locals.user, "department_created", x.rows[0].id);
  r.status(201).json(x.rows[0]);
});
admin.post("/departments/:id", async (q, r) => {
  role(r, "admin");
  const b = z
    .object({ name: z.string().trim().min(2).max(100), active: z.boolean() })
    .parse(q.body);
  const x = await pool.query(
    "UPDATE departments SET name=$1,active=$2 WHERE center_id=$3 AND id=$4 RETURNING id",
    [b.name, b.active, r.locals.user.center_id, id.parse(q.params.id)],
  );
  if (!x.rowCount) fail(404, "not_found");
  await audit(r.locals.user, "department_updated", x.rows[0].id);
  r.json({ ok: true });
});
admin.post("/doctors/:id/departments", async (q, r) => {
  role(r, "admin");
  const u = r.locals.user,
    doctor = id.parse(q.params.id),
    ids = z.array(id).max(30).parse(q.body.department_ids);
  await transaction(async (c) => {
    if (
      !(
        await c.query(
          "SELECT 1 FROM users WHERE center_id=$1 AND id=$2 AND role='doctor'",
          [u.center_id, doctor],
        )
      ).rowCount
    )
      fail(404, "not_found");
    await c.query(
      "DELETE FROM doctor_departments WHERE center_id=$1 AND doctor_id=$2",
      [u.center_id, doctor],
    );
    for (const d of ids)
      await c.query("INSERT INTO doctor_departments VALUES($1,$2,$3)", [
        u.center_id,
        doctor,
        d,
      ]);
    await audit(u, "doctor_departments", doctor, c);
  });
  r.json({ ok: true });
});
admin.get("/stats", async (_q, r) => {
  const u = r.locals.user;
  role(r, "admin", "doctor");
  const d = u.role === "doctor" ? u.id : null;
  const row = (
    await pool.query(
      "SELECT (SELECT count(*) FROM users WHERE center_id=$1 AND role='doctor') AS doctors,(SELECT count(*) FROM users p WHERE p.center_id=$1 AND p.role='patient' AND ($2::int IS NULL OR EXISTS(SELECT 1 FROM appointments ap JOIN slots sl ON sl.id=ap.slot_id WHERE ap.center_id=$1 AND ap.patient_id=p.id AND sl.doctor_id=$2 AND ap.status<>'cancelled') OR EXISTS(SELECT 1 FROM clinical_access_grants g WHERE g.center_id=$1 AND g.patient_id=p.id AND g.doctor_id=$2 AND g.expires_at>now() AND g.revoked_at IS NULL))) AS patients,count(*) AS appointments,count(*) FILTER(WHERE a.status='completed') AS completed,count(*) FILTER(WHERE a.status='cancelled') AS cancelled,count(*) FILTER(WHERE a.status='booked' AND s.starts_at>now()) AS pending,count(*) FILTER(WHERE a.status='confirmed') AS confirmed,count(*) FILTER(WHERE a.status='no_show') AS no_show,count(*) FILTER(WHERE a.status IN ('booked','confirmed') AND s.starts_at::date=now()::date) AS today FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.center_id=$1 AND ($2::int IS NULL OR s.doctor_id=$2)",
      [u.center_id, d],
    )
  ).rows[0];
  const trend = (
    await pool.query(
      "SELECT to_char(s.starts_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,count(*)::int AS count FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.center_id=$1 AND ($2::int IS NULL OR s.doctor_id=$2) GROUP BY day ORDER BY day DESC LIMIT 14",
      [u.center_id, d],
    )
  ).rows;
  r.json([{ ...row, trend }]);
});
admin.get("/audit", async (q, r) => {
  role(r, "admin");
  const offset = z.coerce
    .number()
    .int()
    .min(0)
    .parse(q.query.offset || 0);
  r.json(
    (
      await pool.query(
        "SELECT id,actor_id,action,entity_id,created_at FROM audit_logs WHERE center_id=$1 ORDER BY id DESC LIMIT 200 OFFSET $2",
        [r.locals.user.center_id, offset],
      )
    ).rows,
  );
});
admin.get("/notifications", async (_q, r) => {
  const u = r.locals.user;
  r.json(
    (
      await pool.query(
        "SELECT id,message,is_read,created_at FROM notifications WHERE center_id=$1 AND user_id=$2 ORDER BY id DESC LIMIT 200",
        [u.center_id, u.id],
      )
    ).rows,
  );
});
admin.post("/notifications/:id/read", async (q, r) => {
  const u = r.locals.user;
  const x = await pool.query(
    "UPDATE notifications SET is_read=true WHERE center_id=$1 AND user_id=$2 AND id=$3 RETURNING id",
    [u.center_id, u.id, id.parse(q.params.id)],
  );
  if (!x.rowCount) fail(404, "not_found");
  r.json({ ok: true });
});
admin.get("/settings", async (_q, r) => {
  r.json(
    (
      await pool.query(
        "SELECT c.id,c.name,c.slug,s.phone,s.address,s.timezone FROM centers c LEFT JOIN center_settings s ON s.center_id=c.id WHERE c.id=$1",
        [r.locals.user.center_id],
      )
    ).rows,
  );
});
admin.post("/settings", async (q, r) => {
  role(r, "admin");
  const b = z
    .object({
      phone: z.string().max(40),
      address: z.string().max(500),
      timezone: z.string().refine((v) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }),
    })
    .parse(q.body);
  await pool.query(
    "INSERT INTO center_settings(center_id,phone,address,timezone) VALUES($1,$2,$3,$4) ON CONFLICT(center_id) DO UPDATE SET phone=$2,address=$3,timezone=$4",
    [r.locals.user.center_id, b.phone, b.address, b.timezone],
  );
  await audit(r.locals.user, "settings_updated");
  r.json({ ok: true });
});
