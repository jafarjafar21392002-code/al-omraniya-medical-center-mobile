import bcrypt from "bcryptjs";
import { migrate } from "./migrate";
import pool from "./config/database";
import { transaction } from "./core";
async function setup() {
  await migrate();
  const password = process.env.ADMIN_PASSWORD;
  if (
    !password ||
    password.startsWith("replace_") ||
    password.length < 12 ||
    Buffer.byteLength(password, "utf8") > 72
  )
    throw Error("Set ADMIN_PASSWORD (12+ characters) for first setup only");
  await transaction(async (c) => {
    const center = (
      await c.query(
        "INSERT INTO centers(name,slug) VALUES('Al Amroniya','center-1') ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id",
      )
    ).rows[0];
    await c.query(
      "INSERT INTO center_subscriptions(center_id,plan_id,status,expires_at) VALUES($1,1,'active',now()+interval '1 year') ON CONFLICT DO NOTHING",
      [center.id],
    );
    await c.query(
      "INSERT INTO center_settings(center_id) VALUES($1) ON CONFLICT DO NOTHING",
      [center.id],
    );
    await c.query(
      "INSERT INTO users(center_id,name,email,password_hash,role) VALUES($1,'مدير المركز','admin@amroniya.local',$2,'admin') ON CONFLICT(email) DO NOTHING",
      [center.id, await bcrypt.hash(password, 12)],
    );
    if (process.env.PLATFORM_PASSWORD) {
      if (
        process.env.PLATFORM_PASSWORD.startsWith("replace_") ||
        process.env.PLATFORM_PASSWORD.length < 12 ||
        Buffer.byteLength(process.env.PLATFORM_PASSWORD, "utf8") > 72
      )
        throw Error("PLATFORM_PASSWORD too short");
      await c.query(
        "INSERT INTO users(center_id,name,email,password_hash,role) VALUES($1,'Platform Owner','owner@amroniya.local',$2,'superadmin') ON CONFLICT(email) DO NOTHING",
        [center.id, await bcrypt.hash(process.env.PLATFORM_PASSWORD, 12)],
      );
    }
  });
  console.log("Setup complete; existing credentials preserved");
}
setup()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
