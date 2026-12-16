import { Router } from "express";
import { z } from "zod";
import pool from "./config/database";
import { audit, fail, id, notify, role, transaction } from "./core";
export const scheduling = Router();
scheduling.post("/leaves/:id/remove", async (q, r) => {
  role(r, "doctor", "admin");
  const u = r.locals.user;
  const x = await pool.query(
    "DELETE FROM doctor_leaves WHERE id=$1 AND center_id=$2 AND ($3='admin' OR doctor_id=$4) RETURNING id",
    [id.parse(q.params.id), u.center_id, u.role, u.id],
  );
  if (!x.rowCount) fail(404, "not_found");
  await audit(u, "leave_removed", x.rows[0].id);
  r.json({ ok: true });
});
const instant = z.string().datetime({ offset: true });
async function doctorFor(u: any, value: unknown) {
  const doctor = u.role === "doctor" ? u.id : id.parse(value);
  if (
    !(
      await pool.query(
        "SELECT 1 FROM users WHERE center_id=$1 AND id=$2 AND role='doctor' AND active",
        [u.center_id, doctor],
      )
    ).rowCount
  )
    fail(404, "not_found");
  return doctor;
}
scheduling.get("/slots", async (q, r) => {
  const u = r.locals.user,
    doctor = q.query.doctor_id ? id.parse(q.query.doctor_id) : null;
  r.json(
    (
      await pool.query(
        "SELECT s.id,s.doctor_id,s.starts_at,s.duration_minutes,u.name,u.specialty FROM slots s JOIN users u ON u.id=s.doctor_id WHERE s.center_id=$1 AND u.active AND s.active AND s.starts_at>now() AND ($2::int IS NULL OR s.doctor_id=$2) AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.slot_id=s.id AND a.status<>'cancelled') AND NOT EXISTS(SELECT 1 FROM doctor_leaves l WHERE l.doctor_id=s.doctor_id AND l.starts_at<s.starts_at+s.duration_minutes*interval '1 minute' AND l.ends_at>s.starts_at) ORDER BY s.starts_at LIMIT 1000",
        [u.center_id, doctor],
      )
    ).rows,
  );
});
scheduling.post("/slots", async (q, r) => {
  role(r, "doctor", "admin");
  const u = r.locals.user,
    doctor = await doctorFor(u, q.body.doctor_id);
  const b = z
    .object({
      starts_at: instant,
      duration_minutes: z.number().int().min(5).max(180).default(30),
    })
    .parse(q.body);
  if (Date.parse(b.starts_at) <= Date.now()) fail(400, "future_required");
  const x = await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock($1)", [doctor]);
    if (
      (
        await c.query(
          "SELECT 1 FROM slots WHERE doctor_id=$1 AND active AND starts_at<$2::timestamptz+$3*interval '1 minute' AND starts_at+duration_minutes*interval '1 minute'>$2::timestamptz UNION ALL SELECT 1 FROM doctor_leaves WHERE doctor_id=$1 AND starts_at<$2::timestamptz+$3*interval '1 minute' AND ends_at>$2::timestamptz",
          [doctor, b.starts_at, b.duration_minutes],
        )
      ).rowCount
    )
      fail(409, "overlap");
    const x = await c.query(
      "INSERT INTO slots(center_id,doctor_id,starts_at,duration_minutes) VALUES($1,$2,$3,$4) RETURNING id",
      [u.center_id, doctor, b.starts_at, b.duration_minutes],
    );
    await audit(u, "slot_created", x.rows[0].id, c);
    return x.rows[0];
  });
  r.status(201).json(x);
});
scheduling.post("/slots/:id/disable", async (q, r) => {
  role(r, "doctor", "admin");
  const u = r.locals.user;
  await transaction(async (c) => {
    const s = (
      await c.query(
        "SELECT * FROM slots WHERE id=$1 AND center_id=$2 AND ($3='admin' OR doctor_id=$4) FOR UPDATE",
        [id.parse(q.params.id), u.center_id, u.role, u.id],
      )
    ).rows[0];
    if (!s) fail(404, "not_found");
    if (
      (
        await c.query(
          "SELECT 1 FROM appointments WHERE slot_id=$1 AND status<>'cancelled'",
          [s.id],
        )
      ).rowCount
    )
      fail(409, "has_bookings");
    await c.query("UPDATE slots SET active=false WHERE id=$1", [s.id]);
    await audit(u, "slot_disabled", s.id, c);
  });
  r.json({ ok: true });
});
scheduling.get("/schedule", async (q, r) => {
  role(r, "doctor", "admin");
  const u = r.locals.user,
    doctor = await doctorFor(u, q.query.doctor_id);
  r.json({
    weekly: (
      await pool.query(
        "SELECT * FROM doctor_availability WHERE center_id=$1 AND doctor_id=$2 ORDER BY day_of_week,start_time",
        [u.center_id, doctor],
      )
    ).rows,
    leaves: (
      await pool.query(
        "SELECT * FROM doctor_leaves WHERE center_id=$1 AND doctor_id=$2 ORDER BY starts_at",
        [u.center_id, doctor],
      )
    ).rows,
  });
});
scheduling.post("/schedule", async (q, r) => {
  role(r, "doctor", "admin");
  const u = r.locals.user,
    doctor = await doctorFor(u, q.body.doctor_id);
  const rows = z
    .array(
      z
        .object({
          day_of_week: z.number().int().min(0).max(6),
          start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          end_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        })
        .refine((b) => b.start_time < b.end_time),
    )
    .max(35)
    .parse(q.body.weekly);
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++)
      if (
        rows[i].day_of_week === rows[j].day_of_week &&
        rows[i].start_time < rows[j].end_time &&
        rows[j].start_time < rows[i].end_time
      )
        fail(409, "overlap");
  await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock($1)", [doctor]);
    await c.query(
      "DELETE FROM doctor_availability WHERE center_id=$1 AND doctor_id=$2",
      [u.center_id, doctor],
    );
    for (const b of rows)
      await c.query(
        "INSERT INTO doctor_availability(center_id,doctor_id,day_of_week,start_time,end_time) VALUES($1,$2,$3,$4,$5)",
        [u.center_id, doctor, b.day_of_week, b.start_time, b.end_time],
      );
    await audit(u, "schedule_updated", doctor, c);
  });
  r.json({ ok: true });
});
scheduling.post("/schedule/generate", async (q, r) => {
  role(r, "doctor", "admin");
  const u = r.locals.user,
    doctor = await doctorFor(u, q.body.doctor_id);
  const b = z
    .object({
      from: z.iso.date(),
      days: z.number().int().min(1).max(60),
      duration_minutes: z.number().int().min(5).max(180).default(30),
    })
    .parse(q.body);
  const made = await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock($1)", [doctor]);
    const tz =
      (
        await c.query(
          "SELECT timezone FROM center_settings WHERE center_id=$1",
          [u.center_id],
        )
      ).rows[0]?.timezone || "Asia/Damascus";
    const x = await c.query(
      "INSERT INTO slots(center_id,doctor_id,starts_at,duration_minutes) SELECT $1,$2,t,$5 FROM generate_series($3::date, $3::date+($4::int-1),interval '1 day') day JOIN doctor_availability w ON w.center_id=$1 AND w.doctor_id=$2 AND w.day_of_week=extract(dow FROM day) CROSS JOIN LATERAL generate_series((day::date+w.start_time) AT TIME ZONE $6, ((day::date+w.end_time) AT TIME ZONE $6)-$5*interval '1 minute',$5*interval '1 minute') t WHERE t>now() AND NOT EXISTS(SELECT 1 FROM slots s WHERE s.doctor_id=$2 AND s.active AND s.starts_at<t+$5*interval '1 minute' AND s.starts_at+s.duration_minutes*interval '1 minute'>t) AND NOT EXISTS(SELECT 1 FROM doctor_leaves l WHERE l.doctor_id=$2 AND l.starts_at<t+$5*interval '1 minute' AND l.ends_at>t) ON CONFLICT DO NOTHING RETURNING id",
      [u.center_id, doctor, b.from, b.days, b.duration_minutes, tz],
    );
    await audit(u, "schedule_generated", doctor, c);
    return x.rowCount;
  });
  r.json({ created: made });
});
scheduling.post("/leaves", async (q, r) => {
  role(r, "doctor", "admin");
  const u = r.locals.user,
    doctor = await doctorFor(u, q.body.doctor_id);
  const b = z
    .object({ starts_at: instant, ends_at: instant })
    .refine((v) => Date.parse(v.starts_at) < Date.parse(v.ends_at))
    .parse(q.body);
  await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock($1)", [doctor]);
    if (
      (
        await c.query(
          "SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE s.doctor_id=$1 AND a.status IN ('booked','confirmed') AND s.starts_at<$3 AND s.starts_at+s.duration_minutes*interval '1 minute'>$2",
          [doctor, b.starts_at, b.ends_at],
        )
      ).rowCount
    )
      fail(409, "has_bookings");
    await c.query(
      "INSERT INTO doctor_leaves(center_id,doctor_id,starts_at,ends_at) VALUES($1,$2,$3,$4)",
      [u.center_id, doctor, b.starts_at, b.ends_at],
    );
    await audit(u, "leave_created", doctor, c);
  });
  r.status(201).json({ ok: true });
});
scheduling.post("/appointments", async (q, r) => {
  role(r, "patient");
  const u = r.locals.user,
    slot = id.parse(q.body.slot_id);
  const result = await transaction(async (c) => {
    const s = (
      await c.query(
        "SELECT s.* FROM slots s JOIN users d ON d.id=s.doctor_id WHERE s.id=$1 AND s.center_id=$2 AND s.active AND s.starts_at>now() AND d.active FOR UPDATE OF s",
        [slot, u.center_id],
      )
    ).rows[0];
    if (!s) fail(404, "not_found");
    await c.query("SELECT pg_advisory_xact_lock($1)", [s.doctor_id]);
    await c.query("SELECT pg_advisory_xact_lock($1)", [-u.id]);
    if (
      (
        await c.query(
          "SELECT 1 FROM doctor_leaves WHERE doctor_id=$1 AND starts_at<$2::timestamptz+$3*interval '1 minute' AND ends_at>$2",
          [s.doctor_id, s.starts_at, s.duration_minutes],
        )
      ).rowCount
    )
      fail(409, "overlap");
    if (
      (
        await c.query(
          "SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.patient_id=$1 AND a.status<>'cancelled' AND s.starts_at<$2::timestamptz+$3*interval '1 minute' AND s.starts_at+s.duration_minutes*interval '1 minute'>$2",
          [u.id, s.starts_at, s.duration_minutes],
        )
      ).rowCount
    )
      fail(409, "overlap");
    const a = (
      await c.query(
        "INSERT INTO appointments(center_id,slot_id,patient_id) VALUES($1,$2,$3) RETURNING id",
        [u.center_id, slot, u.id],
      )
    ).rows[0];
    await notify(c, u.center_id, s.doctor_id, "appointment_booked");
    await notify(c, u.center_id, u.id, "appointment_confirmed");
    await audit(u, "appointment_created", a.id, c);
    return a;
  });
  r.status(201).json(result);
});
const appointmentFilter = z.object({
  status: z
    .enum(["booked", "confirmed", "completed", "cancelled", "no_show"])
    .optional(),
  doctor_id: id.optional(),
});
scheduling.get("/appointments", async (q, r) => {
  const u = r.locals.user;
  role(r, "patient", "doctor", "admin");
  const f = appointmentFilter.parse(q.query);
  r.json(
    (
      await pool.query(
        "SELECT a.id,a.patient_id,a.status,a.status_changed_at,a.reschedule_count,a.cancel_reason,s.doctor_id,s.starts_at,s.duration_minutes,d.name AS doctor,d.specialty,p.name AS patient FROM appointments a JOIN slots s ON s.id=a.slot_id JOIN users d ON d.id=s.doctor_id JOIN users p ON p.id=a.patient_id WHERE a.center_id=$1 AND ($2='admin' OR ($2='patient' AND a.patient_id=$3) OR ($2='doctor' AND s.doctor_id=$3)) AND ($4::text IS NULL OR a.status=$4) AND ($5::int IS NULL OR s.doctor_id=$5) ORDER BY s.starts_at DESC LIMIT 1000",
        [u.center_id, u.role, u.id, f.status || null, f.doctor_id || null],
      )
    ).rows,
  );
});
scheduling.post("/appointments/:id/cancel", async (q, r) => {
  const u = r.locals.user;
  role(r, "patient", "doctor", "admin");
  await transaction(async (c) => {
    const a = (
      await c.query(
        "UPDATE appointments a SET status='cancelled',cancel_reason=$3,status_changed_at=now() FROM slots s WHERE a.slot_id=s.id AND a.id=$1 AND a.center_id=$2 AND a.status IN ('booked','confirmed') AND ($3='admin' OR ($3='patient' AND a.patient_id=$4) OR ($3='doctor' AND s.doctor_id=$4)) RETURNING a.id,a.patient_id,s.doctor_id",
        [id.parse(q.params.id), u.center_id, u.role, u.id],
      )
    ).rows[0];
    if (!a) fail(404, "not_found");
    await notify(c, u.center_id, a.patient_id, "appointment_cancelled");
    await notify(c, u.center_id, a.doctor_id, "appointment_cancelled");
    await audit(u, "appointment_cancelled", a.id, c);
  });
  r.json({ ok: true });
});
scheduling.get("/patients", async (_q, r) => {
  const u = r.locals.user;
  role(r, "doctor", "admin");
  r.json(
    (
      await pool.query(
        "SELECT id,name,phone FROM users p WHERE p.center_id=$1 AND p.role='patient' AND ($2='admin' OR EXISTS(SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.patient_id=p.id AND s.doctor_id=$3 AND a.status<>'cancelled') OR EXISTS(SELECT 1 FROM clinical_access_grants g WHERE g.center_id=$1 AND g.patient_id=p.id AND g.doctor_id=$3 AND g.expires_at>now() AND g.revoked_at IS NULL)) ORDER BY name",
        [u.center_id, u.role, u.id],
      )
    ).rows,
  );
});
// Doctors (own appointments) and admins set confirmed / no_show / booked.
// "completed" is only reached by finalizing a visit, "cancelled" via /cancel.
scheduling.post("/appointments/:id/status", async (q, r) => {
  const u = r.locals.user;
  role(r, "doctor", "admin");
  const next = z.enum(["booked", "confirmed", "no_show"]).parse(q.body.status);
  await transaction(async (c) => {
    const a = (
      await c.query(
        "SELECT a.id,a.status,a.patient_id,s.doctor_id,s.starts_at FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.id=$1 AND a.center_id=$2 AND ($3='admin' OR s.doctor_id=$4) FOR UPDATE OF a",
        [id.parse(q.params.id), u.center_id, u.role, u.id],
      )
    ).rows[0];
    if (!a) fail(404, "not_found");
    const allowed: Record<string, string[]> = {
      booked: ["confirmed", "no_show"],
      confirmed: ["booked", "no_show"],
      no_show: ["booked", "confirmed"],
    };
    if (!(allowed[a.status] || []).includes(next))
      fail(409, "invalid_status_change");
    if (next === "no_show" && new Date(a.starts_at) > new Date())
      fail(409, "not_started");
    if (a.status === "no_show" && new Date(a.starts_at) > new Date())
      fail(409, "invalid_status_change");
    await c.query(
      "UPDATE appointments SET status=$1,status_changed_at=now() WHERE id=$2",
      [next, a.id],
    );
    await notify(c, u.center_id, a.patient_id, "appointment_status_" + next);
    if (u.role === "admin")
      await notify(c, u.center_id, a.doctor_id, "appointment_status_" + next);
    await audit(u, "appointment_status_" + next, a.id, c);
  });
  r.json({ ok: true });
});
// Patients move their own upcoming appointment; admins move any upcoming one.
// The appointment keeps its id; the old slot becomes free in the same transaction.
scheduling.post("/appointments/:id/reschedule", async (q, r) => {
  const u = r.locals.user;
  role(r, "patient", "admin");
  const appointment = id.parse(q.params.id),
    slot = id.parse(q.body.slot_id);
  await transaction(async (c) => {
    const a = (
      await c.query(
        "SELECT a.id,a.patient_id,a.slot_id,a.status,s.doctor_id AS old_doctor FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.id=$1 AND a.center_id=$2 AND ($3='admin' OR a.patient_id=$4) AND a.status IN ('booked','confirmed') AND s.starts_at>now() FOR UPDATE OF a",
        [appointment, u.center_id, u.role, u.id],
      )
    ).rows[0];
    if (!a) fail(404, "not_found");
    if (a.slot_id === slot) fail(409, "same_slot");
    const s = (
      await c.query(
        "SELECT s.* FROM slots s JOIN users d ON d.id=s.doctor_id WHERE s.id=$1 AND s.center_id=$2 AND s.active AND s.starts_at>now() AND d.active FOR UPDATE OF s",
        [slot, u.center_id],
      )
    ).rows[0];
    if (!s) fail(404, "not_found");
    for (const lock of [...new Set([a.old_doctor, s.doctor_id])].sort(
      (x, y) => x - y,
    ))
      await c.query("SELECT pg_advisory_xact_lock($1)", [lock]);
    await c.query("SELECT pg_advisory_xact_lock($1)", [-a.patient_id]);
    if (
      (
        await c.query(
          "SELECT 1 FROM appointments WHERE slot_id=$1 AND status<>'cancelled'",
          [slot],
        )
      ).rowCount
    )
      fail(409, "conflict");
    if (
      (
        await c.query(
          "SELECT 1 FROM doctor_leaves WHERE doctor_id=$1 AND starts_at<$2::timestamptz+$3*interval '1 minute' AND ends_at>$2",
          [s.doctor_id, s.starts_at, s.duration_minutes],
        )
      ).rowCount
    )
      fail(409, "overlap");
    if (
      (
        await c.query(
          "SELECT 1 FROM appointments x JOIN slots t ON t.id=x.slot_id WHERE x.patient_id=$1 AND x.id<>$4 AND x.status<>'cancelled' AND t.starts_at<$2::timestamptz+$3*interval '1 minute' AND t.starts_at+t.duration_minutes*interval '1 minute'>$2",
          [a.patient_id, s.starts_at, s.duration_minutes, a.id],
        )
      ).rowCount
    )
      fail(409, "overlap");
    await c.query(
      "UPDATE appointments SET slot_id=$1,status='booked',status_changed_at=now(),reschedule_count=reschedule_count+1 WHERE id=$2",
      [slot, a.id],
    );
    await c.query("DELETE FROM sent_reminders WHERE appointment_id=$1", [a.id]);
    await notify(c, u.center_id, a.patient_id, "appointment_rescheduled");
    await notify(c, u.center_id, s.doctor_id, "appointment_rescheduled");
    if (a.old_doctor !== s.doctor_id)
      await notify(c, u.center_id, a.old_doctor, "appointment_cancelled");
    await audit(u, "appointment_rescheduled", a.id, c);
  });
  r.json({ ok: true });
});
// Doctors reject a pending (not yet confirmed) booking for their own slot;
// admins may reject any pending booking. The slot becomes free again.
scheduling.post("/appointments/:id/reject", async (q, r) => {
  const u = r.locals.user;
  role(r, "doctor", "admin");
  await transaction(async (c) => {
    const a = (
      await c.query(
        "UPDATE appointments a SET status='cancelled',cancel_reason='rejected',status_changed_at=now() FROM slots s WHERE a.slot_id=s.id AND a.id=$1 AND a.center_id=$2 AND a.status='booked' AND s.starts_at>now() AND ($3='admin' OR s.doctor_id=$4) RETURNING a.id,a.patient_id,s.doctor_id",
        [id.parse(q.params.id), u.center_id, u.role, u.id],
      )
    ).rows[0];
    if (!a) fail(404, "not_found");
    await notify(c, u.center_id, a.patient_id, "appointment_rejected");
    await audit(u, "appointment_rejected", a.id, c);
  });
  r.json({ ok: true });
});
