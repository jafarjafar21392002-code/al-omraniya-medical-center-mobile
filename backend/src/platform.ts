import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import pool from "./config/database";
import { audit, fail, id, role, transaction } from "./core";
export const platform = Router();
platform.get("/subscription", async (_q, r) => {
  role(r, "admin");
  r.json(
    (
      await pool.query(
        "SELECT s.*,p.name,p.max_users,p.monthly_price FROM center_subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.center_id=$1",
        [r.locals.user.center_id],
      )
    ).rows,
  );
});
platform.get("/plans", async (_q, r) =>
  r.json(
    (await pool.query("SELECT * FROM subscription_plans ORDER BY id")).rows,
  ),
);
platform.post("/subscription/mock-pay", async (q, r) => {
  role(r, "admin");
  const u = r.locals.user,
    plan = id.parse(q.body.plan_id);
  await transaction(async (c) => {
    await c.query("SELECT id FROM centers WHERE id=$1 FOR UPDATE", [
      u.center_id,
    ]);
    const p = (
      await c.query("SELECT * FROM subscription_plans WHERE id=$1", [plan])
    ).rows[0];
    if (!p) fail(404, "not_found");
    if (
      Number(
        (
          await c.query("SELECT count(*) FROM users WHERE center_id=$1", [
            u.center_id,
          ])
        ).rows[0].count,
      ) > p.max_users
    )
      fail(409, "plan_limit");
    await c.query(
      "UPDATE center_subscriptions SET plan_id=$1,status='active',expires_at=now()+interval '30 days' WHERE center_id=$2",
      [plan, u.center_id],
    );
    await c.query(
      "INSERT INTO payment_transactions(center_id,amount,provider) VALUES($1,$2,'mock')",
      [u.center_id, p.monthly_price],
    );
    await c.query(
      "INSERT INTO subscription_invoices(center_id,plan_id,amount,status) VALUES($1,$2,$3,'paid')",
      [u.center_id, plan, p.monthly_price],
    );
    await c.query(
      "INSERT INTO subscription_history(center_id,actor_id,action) VALUES($1,$2,'mock_payment')",
      [u.center_id, u.id],
    );
    await audit(u, "mock_payment", plan, c);
  });
  r.json({ ok: true, provider: "mock" });
});
platform.get("/payments", async (_q, r) => {
  role(r, "admin");
  r.json(
    (
      await pool.query(
        "SELECT * FROM payment_transactions WHERE center_id=$1 ORDER BY id DESC",
        [r.locals.user.center_id],
      )
    ).rows,
  );
});
platform.get("/invoices", async (_q, r) => {
  role(r, "admin");
  r.json(
    (
      await pool.query(
        "SELECT * FROM subscription_invoices WHERE center_id=$1 ORDER BY id DESC",
        [r.locals.user.center_id],
      )
    ).rows,
  );
});
platform.get("/subscription/history", async (_q, r) => {
  role(r, "admin");
  r.json(
    (
      await pool.query(
        "SELECT * FROM subscription_history WHERE center_id=$1 ORDER BY id DESC",
        [r.locals.user.center_id],
      )
    ).rows,
  );
});
platform.post("/subscription/cancel", async (_q, r) => {
  role(r, "admin");
  const u = r.locals.user;
  await transaction(async (c) => {
    await c.query(
      "UPDATE center_subscriptions SET status='cancelled' WHERE center_id=$1",
      [u.center_id],
    );
    await c.query(
      "INSERT INTO subscription_history(center_id,actor_id,action) VALUES($1,$2,'cancelled')",
      [u.center_id, u.id],
    );
    await audit(u, "subscription_cancelled", undefined, c);
  });
  r.json({ ok: true });
});
platform.get("/platform/centers", async (_q, r) => {
  role(r, "superadmin");
  r.json(
    (
      await pool.query(
        "SELECT c.*,s.status,s.expires_at,s.plan_id,(SELECT count(*) FROM users u WHERE u.center_id=c.id) AS users FROM centers c LEFT JOIN center_subscriptions s ON s.center_id=c.id ORDER BY c.id",
      )
    ).rows,
  );
});
platform.post("/platform/centers", async (q, r) => {
  role(r, "superadmin");
  const u = r.locals.user,
    b = z
      .object({
        name: z.string().trim().min(2).max(100),
        slug: z.string().regex(/^[a-z0-9-]{3,60}$/),
        admin_name: z.string().min(2).max(100),
        email: z
          .string()
          .email()
          .max(200)
          .transform((v) => v.toLowerCase()),
        password: z
          .string()
          .min(12)
          .max(72)
          .refine((v) => Buffer.byteLength(v, "utf8") <= 72),
        plan_id: id,
      })
      .parse(q.body);
  const hash = await bcrypt.hash(b.password, 12);
  const result = await transaction(async (c) => {
    const x = (
      await c.query(
        "INSERT INTO centers(name,slug) VALUES($1,$2) RETURNING id",
        [b.name, b.slug],
      )
    ).rows[0];
    await c.query("INSERT INTO center_settings(center_id) VALUES($1)", [x.id]);
    await c.query(
      "INSERT INTO center_subscriptions(center_id,plan_id,status,expires_at) VALUES($1,$2,'trial',now()+interval '30 days')",
      [x.id, b.plan_id],
    );
    await c.query(
      "INSERT INTO users(center_id,name,email,password_hash,role) VALUES($1,$2,$3,$4,'admin')",
      [x.id, b.admin_name, b.email, hash],
    );
    await c.query(
      "INSERT INTO subscription_history(center_id,actor_id,action) VALUES($1,$2,'center_created')",
      [x.id, u.id],
    );
    await audit(u, "center_created", x.id, c);
    return x;
  });
  r.status(201).json(result);
});
platform.post("/platform/centers/:id", async (q, r) => {
  role(r, "superadmin");
  const u = r.locals.user,
    b = z
      .object({
        active: z.boolean(),
        status: z.enum(["trial", "active", "suspended", "cancelled"]),
        expires_at: z.string().datetime({ offset: true }),
        plan_id: id,
      })
      .parse(q.body);
  await transaction(async (c) => {
    const x = await c.query(
      "UPDATE centers SET active=$1 WHERE id=$2 RETURNING id",
      [b.active, id.parse(q.params.id)],
    );
    if (!x.rowCount) fail(404, "not_found");
    await c.query(
      "UPDATE center_subscriptions SET status=$1,expires_at=$2,plan_id=$3 WHERE center_id=$4",
      [b.status, b.expires_at, b.plan_id, x.rows[0].id],
    );
    const usage = Number(
      (
        await c.query("SELECT count(*) FROM users WHERE center_id=$1", [
          x.rows[0].id,
        ])
      ).rows[0].count,
    );
    const max = (
      await c.query("SELECT max_users FROM subscription_plans WHERE id=$1", [
        b.plan_id,
      ])
    ).rows[0]?.max_users;
    if (!max || usage > max) fail(409, "plan_limit");
    await c.query(
      "INSERT INTO subscription_history(center_id,actor_id,action) VALUES($1,$2,'center_updated')",
      [x.rows[0].id, u.id],
    );
    await audit(u, "center_updated", x.rows[0].id, c);
  });
  r.json({ ok: true });
});
platform.post("/platform/plans", async (q, r) => {
  role(r, "superadmin");
  const b = z
    .object({
      name: z.string().min(2).max(100),
      max_users: z.number().int().min(1).max(100000),
      monthly_price: z.number().min(0).max(100000),
    })
    .parse(q.body);
  const x = (
    await pool.query(
      "INSERT INTO subscription_plans(name,max_users,monthly_price) VALUES($1,$2,$3) RETURNING id",
      [b.name, b.max_users, b.monthly_price],
    )
  ).rows[0];
  await audit(r.locals.user, "plan_created", x.id);
  r.status(201).json(x);
});
platform.post("/platform/plans/:id", async (q, r) => {
  role(r, "superadmin");
  const b = z
    .object({
      name: z.string().min(2).max(100),
      max_users: z.number().int().min(1).max(100000),
      monthly_price: z.number().min(0).max(100000),
    })
    .parse(q.body);
  await transaction(async (c) => {
    const plan = id.parse(q.params.id);
    if (
      (
        await c.query(
          "SELECT 1 FROM center_subscriptions s WHERE s.plan_id=$1 AND (SELECT count(*) FROM users u WHERE u.center_id=s.center_id)>$2",
          [plan, b.max_users],
        )
      ).rowCount
    )
      fail(409, "plan_limit");
    const x = await c.query(
      "UPDATE subscription_plans SET name=$1,max_users=$2,monthly_price=$3 WHERE id=$4 RETURNING id",
      [b.name, b.max_users, b.monthly_price, plan],
    );
    if (!x.rowCount) fail(404, "not_found");
    await audit(r.locals.user, "plan_updated", plan, c);
  });
  r.json({ ok: true });
});
export async function subscriptionGuard(q: any, r: any, next: any) {
  const u = r.locals.user;
  if (q.path === "/auth/logout") return next();
  if (u.role === "superadmin") {
    if (!/^\/(platform\/|plans|profile|auth\/logout)/.test(q.path))
      fail(403, "forbidden");
    return next();
  }
  const c = (
    await pool.query(
      "SELECT c.active,s.status,s.expires_at FROM centers c LEFT JOIN center_subscriptions s ON s.center_id=c.id WHERE c.id=$1",
      [u.center_id],
    )
  ).rows[0];
  if (!c?.active) fail(403, "center_disabled");
  if (
    q.method !== "GET" &&
    ![
      "/auth/logout",
      "/subscription/mock-pay",
      "/subscription/cancel",
    ].includes(q.path) &&
    (!["trial", "active"].includes(c.status) ||
      new Date(c.expires_at) < new Date())
  )
    fail(403, "subscription_expired");
  next();
}
