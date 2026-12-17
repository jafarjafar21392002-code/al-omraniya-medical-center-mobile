import { Router } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import pool from "./config/database";
import {
  audit,
  clinical,
  fail,
  id,
  notify,
  role,
  text,
  transaction,
} from "./core";
export const medicine = Router();
medicine.get("/appointments/:id/draft", async (q, r) => {
  role(r, "doctor");
  const u = r.locals.user;
  const a = id.parse(q.params.id);
  if (
    !(
      await pool.query(
        "SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.id=$1 AND a.center_id=$2 AND s.doctor_id=$3",
        [a, u.center_id, u.id],
      )
    ).rowCount
  )
    fail(404, "not_found");
  r.json(
    (
      await pool.query(
        "SELECT payload FROM visit_drafts WHERE appointment_id=$1 AND center_id=$2 AND doctor_id=$3",
        [a, u.center_id, u.id],
      )
    ).rows[0]?.payload || {},
  );
});
medicine.post("/appointments/:id/draft", async (q, r) => {
  role(r, "doctor");
  const u = r.locals.user,
    a = id.parse(q.params.id),
    payload = z
      .record(
        z.string(),
        z.union([
          z.string().max(10000),
          z.number(),
          z.boolean(),
          z.array(z.unknown()).max(30),
          z.record(z.string(), z.unknown()),
        ]),
      )
      .parse(q.body);
  await transaction(async (c) => {
    if (
      !(
        await c.query(
          "SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.id=$1 AND a.center_id=$2 AND s.doctor_id=$3 AND a.status IN ('booked','confirmed') FOR UPDATE OF a",
          [a, u.center_id, u.id],
        )
      ).rowCount
    )
      fail(409, "visit_unavailable");
    await c.query(
      "INSERT INTO visit_drafts(center_id,appointment_id,doctor_id,payload) VALUES($1,$2,$3,$4) ON CONFLICT(appointment_id) DO UPDATE SET payload=$4,updated_at=now()",
      [u.center_id, a, u.id, JSON.stringify(payload)],
    );
    await audit(u, "visit_draft_saved", a, c);
  });
  r.json({ ok: true });
});
medicine.post("/visits/:id/amendments", async (q, r) => {
  role(r, "doctor");
  const u = r.locals.user,
    v = id.parse(q.params.id),
    note = text.parse(q.body.note);
  await transaction(async (c) => {
    if (
      !(
        await c.query(
          "SELECT 1 FROM medical_visits WHERE id=$1 AND center_id=$2 AND doctor_id=$3",
          [v, u.center_id, u.id],
        )
      ).rowCount
    )
      fail(404, "not_found");
    await c.query(
      "INSERT INTO visit_amendments(center_id,visit_id,doctor_id,note) VALUES($1,$2,$3,$4)",
      [u.center_id, v, u.id, note],
    );
    await audit(u, "visit_amended", v, c);
  });
  r.status(201).json({ ok: true });
});
const vitals = z.object({
  bp_systolic: z.number().int().min(40).max(300).optional(),
  bp_diastolic: z.number().int().min(20).max(200).optional(),
  heart_rate: z.number().int().min(20).max(250).optional(),
  spo2: z.number().int().min(1).max(100).optional(),
  temperature_c: z.number().min(25).max(45).optional(),
  weight_kg: z.number().min(1).max(600).optional(),
  height_cm: z.number().min(20).max(260).optional(),
});
const item = z.object({
  medication_name: text.max(200),
  dosage: text.max(100),
  frequency: text.max(100),
  duration_days: z.number().int().min(1).max(365),
  instructions: z.string().max(1000).default(""),
});
const visit = z.object({
  notes: text,
  diagnosis: z.string().max(5000).default(""),
  prescription: z.string().max(5000).default(""),
  vitals: z.union([z.string().max(5000), vitals]).default(""),
  follow_up: z.string().max(5000).default(""),
  follow_up_date: z.iso.date().optional(),
  report: z.string().max(10000).default(""),
  published: z.boolean().default(false),
  diagnoses: z
    .array(
      z.object({
        description: text.max(2000),
        code: z.string().max(30).optional(),
      }),
    )
    .max(30)
    .default([]),
  prescription_items: z.array(item).max(30).default([]),
});
medicine.post("/appointments/:id/record", async (q, r) => {
  role(r, "doctor");
  const u = r.locals.user,
    b = visit.parse(q.body),
    appointment = id.parse(q.params.id);
  const result = await transaction(async (c) => {
    const a = (
      await c.query(
        "UPDATE appointments a SET status='completed' FROM slots s WHERE a.slot_id=s.id AND a.id=$1 AND a.center_id=$2 AND s.doctor_id=$3 AND a.status IN ('booked','confirmed') AND s.starts_at<=now() RETURNING a.id,a.patient_id",
        [appointment, u.center_id, u.id],
      )
    ).rows[0];
    if (!a) fail(409, "visit_unavailable");
    const legacy = (
      await c.query(
        "INSERT INTO records(center_id,appointment_id,notes) VALUES($1,$2,$3) RETURNING id",
        [u.center_id, a.id, b.notes],
      )
    ).rows[0];
    await c.query(
      "INSERT INTO clinical_details(record_id,diagnosis,prescription,vitals,follow_up,report,published) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        legacy.id,
        b.diagnosis ||
          b.diagnoses
            .map((d) => [d.description, d.code].filter(Boolean).join(" · "))
            .join("\n"),
        b.prescription ||
          b.prescription_items
            .map((d) =>
              [
                d.medication_name,
                d.dosage,
                d.frequency,
                d.duration_days + " days",
                d.instructions,
              ]
                .filter(Boolean)
                .join(" · "),
            )
            .join("\n"),
        typeof b.vitals === "string" ? b.vitals : JSON.stringify(b.vitals),
        b.follow_up,
        b.report,
        b.published,
      ],
    );
    const mr = (
      await c.query(
        "INSERT INTO medical_records(center_id,patient_id) VALUES($1,$2) ON CONFLICT(center_id,patient_id) DO UPDATE SET patient_id=$2 RETURNING id",
        [u.center_id, a.patient_id],
      )
    ).rows[0];
    const v = (
      await c.query(
        "INSERT INTO medical_visits(center_id,patient_id,doctor_id,appointment_id,record_id,legacy_record_id,notes,follow_up,follow_up_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
        [
          u.center_id,
          a.patient_id,
          u.id,
          a.id,
          mr.id,
          legacy.id,
          b.notes,
          b.follow_up,
          b.follow_up_date || null,
        ],
      )
    ).rows[0];
    const ds = b.diagnoses.length
      ? b.diagnoses
      : b.diagnosis
        ? [{ description: b.diagnosis, code: undefined }]
        : [];
    for (const d of ds)
      await c.query(
        "INSERT INTO diagnoses(center_id,visit_id,patient_id,description,code) VALUES($1,$2,$3,$4,$5)",
        [u.center_id, v.id, a.patient_id, d.description, d.code || null],
      );
    if (b.prescription_items.length || b.prescription) {
      const rx = (
        await c.query(
          "INSERT INTO prescriptions(center_id,visit_id,patient_id,notes) VALUES($1,$2,$3,$4) RETURNING id",
          [u.center_id, v.id, a.patient_id, b.prescription],
        )
      ).rows[0];
      for (const d of b.prescription_items)
        await c.query(
          "INSERT INTO prescription_items(center_id,prescription_id,medication_name,dosage,frequency,duration_days,instructions) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            u.center_id,
            rx.id,
            d.medication_name,
            d.dosage,
            d.frequency,
            d.duration_days,
            d.instructions,
          ],
        );
    }
    if (typeof b.vitals === "string") {
      if (b.vitals)
        await c.query(
          "INSERT INTO vital_signs(center_id,visit_id,patient_id,legacy_text) VALUES($1,$2,$3,$4)",
          [u.center_id, v.id, a.patient_id, b.vitals],
        );
    } else {
      const x = b.vitals;
      await c.query(
        "INSERT INTO vital_signs(center_id,visit_id,patient_id,bp_systolic,bp_diastolic,heart_rate,spo2,temperature_c,weight_kg,height_cm) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          u.center_id,
          v.id,
          a.patient_id,
          x.bp_systolic,
          x.bp_diastolic,
          x.heart_rate,
          x.spo2,
          x.temperature_c,
          x.weight_kg,
          x.height_cm,
        ],
      );
    }
    if (b.report)
      await c.query(
        "INSERT INTO medical_reports(center_id,visit_id,patient_id,title,content,status) VALUES($1,$2,$3,$4,$5,$6)",
        [
          u.center_id,
          v.id,
          a.patient_id,
          "Visit report",
          b.report,
          b.published ? "published" : "draft",
        ],
      );
    await c.query("DELETE FROM visit_drafts WHERE appointment_id=$1", [a.id]);
    await notify(c, u.center_id, a.patient_id, "visit_completed");
    await audit(u, "record_created", v.id, c);
    const allergies = (
      await c.query(
        "SELECT allergen FROM patient_allergies WHERE center_id=$1 AND patient_id=$2",
        [u.center_id, a.patient_id],
      )
    ).rows;
    return {
      id: v.id,
      allergy_warnings: allergies
        .filter((a) =>
          b.prescription_items.some((i) =>
            i.medication_name.toLowerCase().includes(a.allergen.toLowerCase()),
          ),
        )
        .map((a) => a.allergen),
    };
  });
  r.status(201).json(result);
});
// Legacy response shape remains available for V1/V2/V3 mobile clients.
medicine.get("/records", async (_q, r) => {
  const u = r.locals.user;
  role(r, "doctor", "patient");
  await audit(u, "records_view");
  r.json(
    (
      await pool.query(
        "SELECT r.id,r.notes,r.created_at,a.id AS appointment_id,cd.diagnosis,cd.prescription,cd.vitals,cd.follow_up,CASE WHEN cd.published OR $2='doctor' THEN cd.report ELSE NULL END AS report FROM records r LEFT JOIN clinical_details cd ON cd.record_id=r.id JOIN appointments a ON a.id=r.appointment_id JOIN slots s ON s.id=a.slot_id WHERE r.center_id=$1 AND (($2='doctor' AND s.doctor_id=$3) OR ($2='patient' AND a.patient_id=$3)) ORDER BY r.created_at DESC",
        [u.center_id, u.role, u.id],
      )
    ).rows,
  );
});
medicine.get("/medical-records/:patient", async (q, r) => {
  const u = r.locals.user,
    patient = id.parse(q.params.patient);
  await clinical(u, patient);
  const args = [u.center_id, patient];
  const visits = (
    await pool.query(
      "SELECT v.*,u.name AS doctor FROM medical_visits v JOIN users u ON u.id=v.doctor_id WHERE v.center_id=$1 AND v.patient_id=$2 ORDER BY v.created_at DESC",
      args,
    )
  ).rows;
  const diagnoses = (
    await pool.query(
      "SELECT * FROM diagnoses WHERE center_id=$1 AND patient_id=$2 ORDER BY id DESC",
      args,
    )
  ).rows;
  const prescriptions = (
    await pool.query(
      "SELECT p.*,coalesce((SELECT json_agg(i) FROM prescription_items i WHERE i.center_id=p.center_id AND i.prescription_id=p.id),'[]') AS items FROM prescriptions p WHERE p.center_id=$1 AND p.patient_id=$2 ORDER BY p.id DESC",
      args,
    )
  ).rows;
  const v = (
    await pool.query(
      "SELECT *,round(weight_kg/nullif(power(height_cm/100,2),0),1) AS bmi FROM vital_signs WHERE center_id=$1 AND patient_id=$2 ORDER BY id DESC",
      args,
    )
  ).rows;
  const reports = (
    await pool.query(
      "SELECT * FROM medical_reports WHERE center_id=$1 AND patient_id=$2 AND ($3='doctor' OR status='published') ORDER BY id DESC",
      [...args, u.role],
    )
  ).rows;
  const documents = (
    await pool.query(
      "SELECT d.id,d.report_id,d.filename,d.mime_type,d.size_bytes,d.sha256 FROM medical_documents d JOIN medical_reports r ON r.id=d.report_id WHERE d.center_id=$1 AND r.patient_id=$2 AND ($3='doctor' OR r.status='published')",
      [...args, u.role],
    )
  ).rows;
  const amendments = (
    await pool.query(
      "SELECT a.* FROM visit_amendments a JOIN medical_visits v ON v.id=a.visit_id WHERE a.center_id=$1 AND v.patient_id=$2 ORDER BY a.created_at",
      args,
    )
  ).rows;
  r.json({
    visits,
    diagnoses,
    prescriptions,
    vitals: v,
    reports,
    documents,
    amendments,
    allergies: (
      await pool.query(
        "SELECT * FROM patient_allergies WHERE center_id=$1 AND patient_id=$2",
        args,
      )
    ).rows,
    history: (
      await pool.query(
        "SELECT * FROM patient_medical_history WHERE center_id=$1 AND patient_id=$2",
        args,
      )
    ).rows,
  });
});
medicine.post("/patients/:patient/allergies", async (q, r) => {
  const u = r.locals.user,
    p = id.parse(q.params.patient);
  await clinical(u, p, true);
  const b = z
    .object({
      allergen: text.max(200),
      reaction: z.string().max(500).default(""),
      severity: z.enum(["mild", "moderate", "severe"]),
    })
    .parse(q.body);
  await transaction(async (c) => {
    await c.query(
      "INSERT INTO patient_allergies(center_id,patient_id,allergen,reaction,severity) VALUES($1,$2,$3,$4,$5)",
      [u.center_id, p, b.allergen, b.reaction, b.severity],
    );
    await audit(u, "allergy_created", p, c);
  });
  r.status(201).json({ ok: true });
});
medicine.post("/patients/:patient/history", async (q, r) => {
  const u = r.locals.user,
    p = id.parse(q.params.patient);
  await clinical(u, p, true);
  const b = z
    .object({
      entry_type: z.enum(["condition", "surgery", "family", "other"]),
      description: text,
      onset_date: z.iso.date().optional(),
    })
    .parse(q.body);
  await transaction(async (c) => {
    await c.query(
      "INSERT INTO patient_medical_history(center_id,patient_id,entry_type,description,onset_date) VALUES($1,$2,$3,$4,$5)",
      [u.center_id, p, b.entry_type, b.description, b.onset_date || null],
    );
    await audit(u, "history_created", p, c);
  });
  r.status(201).json({ ok: true });
});
medicine.post("/reports/:id/status", async (q, r) => {
  role(r, "doctor");
  const u = r.locals.user,
    status = z.enum(["draft", "published", "revoked"]).parse(q.body.status);
  await transaction(async (c) => {
    const x = (
      await c.query(
        "UPDATE medical_reports r SET status=$1 FROM medical_visits v WHERE r.visit_id=v.id AND r.id=$2 AND r.center_id=$3 AND v.doctor_id=$4 RETURNING r.id,r.patient_id",
        [status, id.parse(q.params.id), u.center_id, u.id],
      )
    ).rows[0];
    if (!x) fail(404, "not_found");
    await c.query(
      "UPDATE clinical_details cd SET published=$1,report=r.content FROM medical_visits v JOIN medical_reports r ON r.visit_id=v.id WHERE cd.record_id=v.legacy_record_id AND r.id=$2 AND r.center_id=$3",
      [status === "published", x.id, u.center_id],
    );
    await notify(
      c,
      u.center_id,
      x.patient_id,
      status === "published" ? "report_published" : "report_updated",
    );
    await audit(u, "report_" + status, x.id, c);
  });
  r.json({ ok: true });
});
medicine.post("/documents", async (q, r) => {
  role(r, "doctor");
  const u = r.locals.user;
  const b = z
    .object({
      report_id: id,
      filename: z
        .string()
        .min(1)
        .max(150)
        .regex(/^[^/\\\x00-\x1f]+$/),
      mime_type: z.enum(["application/pdf", "image/png", "image/jpeg"]),
      data: z
        .string()
        .min(4)
        .max(2796204)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .parse(q.body);
  const buf = Buffer.from(b.data, "base64");
  if (!buf.length || buf.length > 2097152) fail(400, "file_invalid");
  const magic =
    b.mime_type === "application/pdf"
      ? buf.subarray(0, 5).toString() === "%PDF-"
      : b.mime_type === "image/png"
        ? buf
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
  if (!magic) fail(400, "file_invalid");
  await transaction(async (c) => {
    if (
      !(
        await c.query(
          "SELECT 1 FROM medical_reports r JOIN medical_visits v ON v.id=r.visit_id WHERE r.id=$1 AND r.center_id=$2 AND v.doctor_id=$3",
          [b.report_id, u.center_id, u.id],
        )
      ).rowCount
    )
      fail(404, "not_found");
    await c.query(
      "INSERT INTO medical_documents(center_id,report_id,filename,mime_type,size_bytes,sha256,content) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        u.center_id,
        b.report_id,
        b.filename,
        b.mime_type,
        buf.length,
        createHash("sha256").update(buf).digest("hex"),
        buf,
      ],
    );
    await audit(u, "document_created", b.report_id, c);
  });
  r.status(201).json({ ok: true });
});
medicine.get("/documents/:id", async (q, r) => {
  const u = r.locals.user,
    d = (
      await pool.query(
        "SELECT d.*,r.patient_id,r.status FROM medical_documents d JOIN medical_reports r ON r.id=d.report_id WHERE d.id=$1 AND d.center_id=$2",
        [id.parse(q.params.id), u.center_id],
      )
    ).rows[0];
  if (!d) fail(404, "not_found");
  await clinical(u, d.patient_id);
  if (u.role === "patient" && d.status !== "published") fail(403, "forbidden");
  await audit(u, "document_download", d.id);
  r.setHeader("Cache-Control", "no-store");
  r.setHeader(
    "Content-Disposition",
    "attachment; filename*=UTF-8''" + encodeURIComponent(d.filename),
  );
  r.type(d.mime_type).send(d.content);
});
medicine.get("/access-grants", async (_q, r) => {
  role(r, "admin", "patient");
  const u = r.locals.user;
  r.json(
    (
      await pool.query(
        "SELECT * FROM clinical_access_grants WHERE center_id=$1 AND ($2='admin' OR patient_id=$3)",
        [u.center_id, u.role, u.id],
      )
    ).rows,
  );
});
medicine.post("/access-grants", async (q, r) => {
  role(r, "admin", "patient");
  const u = r.locals.user;
  const b = z
    .object({
      doctor_id: id,
      patient_id: id,
      reason: text.max(500),
      expires_at: z.string().datetime({ offset: true }),
      revoke: z.boolean().default(false),
    })
    .parse(q.body);
  if (u.role === "patient" && u.id !== b.patient_id) fail(403, "forbidden");
  if (
    !b.revoke &&
    (Date.parse(b.expires_at) <= Date.now() ||
      Date.parse(b.expires_at) > Date.now() + 90 * 86400000)
  )
    fail(400, "date_invalid");
  await transaction(async (c) => {
    if (
      Number(
        (
          await c.query(
            "SELECT count(*) FROM users WHERE center_id=$1 AND ((id=$2 AND role='doctor') OR (id=$3 AND role='patient'))",
            [u.center_id, b.doctor_id, b.patient_id],
          )
        ).rows[0].count,
      ) !== 2
    )
      fail(404, "not_found");
    await c.query(
      "INSERT INTO clinical_access_grants(center_id,doctor_id,patient_id,expires_at,reason,revoked_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(center_id,doctor_id,patient_id) DO UPDATE SET expires_at=$4,reason=$5,revoked_at=$6",
      [
        u.center_id,
        b.doctor_id,
        b.patient_id,
        b.expires_at,
        b.reason,
        b.revoke ? new Date() : null,
      ],
    );
    await audit(
      u,
      b.revoke ? "grant_revoked" : "grant_created",
      b.patient_id,
      c,
    );
  });
  r.json({ ok: true });
});
