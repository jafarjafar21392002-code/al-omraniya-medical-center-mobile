import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import pool from "./config/database";
import { audit, fail, id, transaction } from "./core";
const loginCredentials = z.object({
  email: z
    .string()
    .email()
    .max(200)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(8).max(72),
});
// New passwords respect bcrypt's byte bound; legacy login keeps V3 behavior.
export const credentials = loginCredentials.extend({
  password: loginCredentials.shape.password.refine(
    (v) => Buffer.byteLength(v, "utf8") <= 72,
  ),
});
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export function authRouter(secret: string) {
  const api = Router();
  api.use(
    ["/login", "/register", "/refresh"],
    rateLimit({
      windowMs: 60000,
      limit: process.env.NODE_ENV === "test" ? 1000 : 20,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { code: "rate_limited" },
    }),
  );
  async function session(u: any) {
    const sid = randomUUID(),
      refresh = randomBytes(40).toString("hex");
    await pool.query(
      "INSERT INTO sessions(id,user_id,refresh_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",
      [sid, u.id, hash(refresh)],
    );
    return {
      token: jwt.sign({ sub: String(u.id), sid }, secret, {
        expiresIn: "2h",
        algorithm: "HS256",
      }),
      refresh_token: sid + "." + refresh,
      user: {
        id: u.id,
        name: u.name,
        role: u.role,
        center_id: u.center_id,
        language: u.language,
        theme: u.theme,
      },
    };
  }
  api.post("/login", async (q, r) => {
    const b = loginCredentials.parse(q.body);
    const u = (
      await pool.query("SELECT * FROM users WHERE lower(email)=$1 AND active", [
        b.email,
      ])
    ).rows[0];
    if (!u || !(await bcrypt.compare(b.password, u.password_hash)))
      fail(401, "invalid_credentials");
    if (
      u.role !== "superadmin" &&
      !(
        await pool.query("SELECT 1 FROM centers WHERE id=$1 AND active", [
          u.center_id,
        ])
      ).rowCount
    )
      fail(403, "center_disabled");
    await audit(u, "login");
    r.json(await session(u));
  });
  api.post("/register", async (q, r) => {
    const b = credentials
      .extend({
        name: z.string().trim().min(2).max(100),
        center_slug: z.string().max(100).optional(),
      })
      .parse(q.body);
    const password = await bcrypt.hash(b.password, 12);
    await transaction(async (c) => {
      const center = (
        await c.query(
          "SELECT id FROM centers WHERE active AND (($1::text IS NULL AND name='Al Amroniya') OR slug=$1) FOR UPDATE",
          [b.center_slug || null],
        )
      ).rows[0];
      if (!center) fail(404, "not_found");
      const sub = (
        await c.query(
          "SELECT s.*,p.max_users FROM center_subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.center_id=$1",
          [center.id],
        )
      ).rows[0];
      if (
        !sub ||
        !["active", "trial"].includes(sub.status) ||
        new Date(sub.expires_at) < new Date()
      )
        fail(403, "subscription_expired");
      const count = (
        await c.query("SELECT count(*) FROM users WHERE center_id=$1", [
          center.id,
        ])
      ).rows[0].count;
      if (Number(count) >= sub.max_users) fail(409, "plan_limit");
      await c.query(
        "INSERT INTO users(center_id,name,email,password_hash,role) VALUES($1,$2,$3,$4,'patient')",
        [center.id, b.name, b.email, password],
      );
    });
    r.status(201).json({ ok: true });
  });
  api.post("/refresh", async (q, r) => {
    const refresh = z.string().max(200).parse(q.body.refresh_token);
    const [sid, key] = refresh.split(".");
    z.uuid().parse(sid);
    if (!key) fail(401, "unauthorized");
    const u = await transaction(async (c) => {
      const s = (
        await c.query("SELECT * FROM sessions WHERE id=$1 FOR UPDATE", [sid])
      ).rows[0];
      if (
        !s ||
        s.revoked ||
        s.refresh_hash !== hash(key) ||
        new Date(s.expires_at) < new Date()
      )
        fail(401, "unauthorized");
      const u = (
        await c.query("SELECT * FROM users WHERE id=$1 AND active", [s.user_id])
      ).rows[0];
      if (!u) fail(401, "unauthorized");
      await c.query("UPDATE sessions SET revoked=true WHERE id=$1", [sid]);
      return u;
    });
    r.json(await session(u));
  });
  return api;
}
export function authenticate(secret: string) {
  return async (q: any, r: any, next: any) => {
    try {
      const t = jwt.verify(
        q.headers.authorization?.replace(/^Bearer /, "") || "",
        secret,
        { algorithms: ["HS256"] },
      );
      if (typeof t === "string" || !t.sid) throw Error();
      const u = (
        await pool.query(
          "SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=$1 AND u.active AND s.id=$2 AND NOT s.revoked AND s.expires_at>now()",
          [t.sub, t.sid],
        )
      ).rows[0];
      if (!u) throw Error();
      r.locals.user = u;
      r.locals.sid = t.sid;
      next();
    } catch {
      r.status(401).json({ code: "unauthorized" });
    }
  };
}
