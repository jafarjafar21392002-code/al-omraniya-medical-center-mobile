import { PoolClient } from "pg";
import { Response } from "express";
import { z } from "zod";
import pool from "./config/database";
export const id = z.coerce.number().int().positive();
export const text = z.string().trim().min(1).max(10000);
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
export function fail(status: number, code: string): never {
  throw new HttpError(status, code);
}
export function role(r: Response, ...roles: string[]) {
  if (!roles.includes(r.locals.user.role)) fail(403, "forbidden");
}
export async function transaction<T>(fn: (c: PoolClient) => Promise<T>) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function audit(
  u: any,
  action: string,
  entity?: number,
  c: Pick<PoolClient, "query"> = pool,
) {
  await c.query(
    "INSERT INTO audit_logs(center_id,actor_id,action,entity_id) VALUES($1,$2,$3,$4)",
    [u.center_id, u.id, action, entity || null],
  );
}
export async function clinical(u: any, patient: number, write = false) {
  let allowed = false;
  if (u.role === "patient" && !write) allowed = u.id === patient;
  if (u.role === "doctor")
    allowed = !!(
      await pool.query(
        "SELECT 1 FROM users p WHERE p.id=$2 AND p.center_id=$1 AND p.role='patient' AND (EXISTS(SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.center_id=$1 AND a.patient_id=p.id AND s.doctor_id=$3 AND a.status<>'cancelled') OR EXISTS(SELECT 1 FROM clinical_access_grants g WHERE g.center_id=$1 AND g.patient_id=p.id AND g.doctor_id=$3 AND g.expires_at>now() AND g.revoked_at IS NULL))",
        [u.center_id, patient, u.id],
      )
    ).rowCount;
  await audit(u, allowed ? "clinical_view" : "clinical_denied", patient);
  if (!allowed) fail(403, "forbidden");
}
export async function notify(
  c: Pick<PoolClient, "query">,
  center: number,
  user: number,
  message: string,
) {
  await c.query(
    "INSERT INTO notifications(center_id,user_id,message) VALUES($1,$2,$3)",
    [center, user, message],
  );
}
