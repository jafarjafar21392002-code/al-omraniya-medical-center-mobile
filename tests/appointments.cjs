/* V6 appointment management: statuses, rescheduling and filters.
   Runs only against a disposable PostgreSQL database whose name contains test. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!process.env.DB_NAME?.includes("test"))
  throw Error("DB_NAME must contain test. Never use your real database.");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= randomUUID() + randomUUID();
const pool = require("../backend/dist/config/database").default;
const { migrate } = require("../backend/dist/migrate");
const { createApp } = require("../backend/dist/app");
const bcrypt = require("../backend/node_modules/bcryptjs");

test("V6 appointment statuses, rescheduling and filters", async (t) => {
  const tag = randomUUID().slice(0, 8),
    password = randomUUID();
  const accounts = {};
  let server, base, center;
  async function req(route, body, who, status = 200) {
    const res = await fetch(base + route, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(who ? { Authorization: "Bearer " + accounts[who].token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const d = await res.json();
    assert.equal(res.status, status, `${route}: ${JSON.stringify(d)}`);
    return d;
  }
  const future = (hours) => new Date(Date.now() + hours * 3600e3).toISOString();
  async function slot(doctor, hours) {
    return (
      await pool.query(
        "INSERT INTO slots(center_id,doctor_id,starts_at) VALUES($1,$2,$3) RETURNING id",
        [center, accounts[doctor].id, future(hours)],
      )
    ).rows[0].id;
  }
  try {
    await migrate();
    server = createApp().listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const hash = await bcrypt.hash(password, 4);
    center = (
      await pool.query(
        "INSERT INTO centers(name,slug) VALUES($1,$2) RETURNING id",
        ["v6-" + tag, "v6-" + tag],
      )
    ).rows[0].id;
    await pool.query(
      "INSERT INTO center_subscriptions(center_id,plan_id,status,expires_at) VALUES($1,1,'active',now()+interval '1 year')",
      [center],
    );
    for (const [name, role] of [
      ["admin", "admin"],
      ["doctor", "doctor"],
      ["doctor2", "doctor"],
      ["patient", "patient"],
      ["patient2", "patient"],
    ]) {
      accounts[name] = (
        await pool.query(
          "INSERT INTO users(center_id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING id",
          [center, name, `${name}-${tag}@test.local`, hash, role],
        )
      ).rows[0];
      Object.assign(
        accounts[name],
        await req("/auth/login", {
          email: `${name}-${tag}@test.local`,
          password,
        }),
      );
    }

    await t.test(
      "Migration v6 recorded and new statuses accepted",
      async () => {
        assert.equal(
          (
            await pool.query(
              "SELECT 1 FROM schema_migrations WHERE name='v6.sql'",
            )
          ).rowCount,
          1,
        );
        await migrate(); // idempotent
      },
    );

    const s1 = await slot("doctor", 24),
      s2 = await slot("doctor", 26),
      s3 = await slot("doctor2", 28),
      s4 = await slot("doctor", 30);
    const booking = await req("/appointments", { slot_id: s1 }, "patient", 201);

    await t.test("Doctor confirms own appointment; others cannot", async () => {
      await req(
        `/appointments/${booking.id}/status`,
        { status: "confirmed" },
        "doctor2",
        404,
      );
      await req(
        `/appointments/${booking.id}/status`,
        { status: "confirmed" },
        "patient",
        403,
      );
      await req(
        `/appointments/${booking.id}/status`,
        { status: "completed" },
        "doctor",
        400,
      );
      await req(
        `/appointments/${booking.id}/status`,
        { status: "confirmed" },
        "doctor",
      );
      const mine = await req("/appointments", undefined, "patient");
      assert.equal(mine.find((a) => a.id === booking.id).status, "confirmed");
      await req(
        `/appointments/${booking.id}/status`,
        { status: "confirmed" },
        "doctor",
        409,
      );
    });

    await t.test(
      "No-show is refused before the appointment starts",
      async () => {
        await req(
          `/appointments/${booking.id}/status`,
          { status: "no_show" },
          "doctor",
          409,
        );
      },
    );

    await t.test(
      "Patient reschedules to a free slot; old slot is released",
      async () => {
        await req(
          `/appointments/${booking.id}/reschedule`,
          { slot_id: s2 },
          "patient2",
          404,
        );
        await req(
          `/appointments/${booking.id}/reschedule`,
          { slot_id: s2 },
          "doctor",
          403,
        );
        await req(
          `/appointments/${booking.id}/reschedule`,
          { slot_id: s2 },
          "patient",
        );
        const mine = (await req("/appointments", undefined, "patient")).find(
          (a) => a.id === booking.id,
        );
        assert.equal(mine.status, "booked");
        assert.equal(mine.reschedule_count, 1);
        const free = (await req("/slots", undefined, "patient2")).map(
          (s) => s.id,
        );
        assert.ok(free.includes(s1), "old slot is available again");
        assert.ok(!free.includes(s2), "new slot is taken");
      },
    );

    await t.test(
      "Reschedule refuses a booked slot and the same slot",
      async () => {
        await req("/appointments", { slot_id: s4 }, "patient2", 201);
        await req(
          `/appointments/${booking.id}/reschedule`,
          { slot_id: s4 },
          "patient",
          409,
        );
        await req(
          `/appointments/${booking.id}/reschedule`,
          { slot_id: s2 },
          "patient",
          409,
        );
      },
    );

    await t.test(
      "Admin reschedules across doctors; both doctors see the change",
      async () => {
        await req(
          `/appointments/${booking.id}/reschedule`,
          { slot_id: s3 },
          "admin",
        );
        const d1 = await req("/appointments", undefined, "doctor");
        const d2 = await req("/appointments", undefined, "doctor2");
        assert.ok(!d1.some((a) => a.id === booking.id));
        assert.ok(d2.some((a) => a.id === booking.id));
      },
    );

    await t.test("No-show after start, then revert by admin", async () => {
      const past = (
        await pool.query(
          "INSERT INTO slots(center_id,doctor_id,starts_at) VALUES($1,$2,now()-interval '2 hours') RETURNING id",
          [center, accounts.doctor.id],
        )
      ).rows[0].id;
      const a = (
        await pool.query(
          "INSERT INTO appointments(center_id,slot_id,patient_id) VALUES($1,$2,$3) RETURNING id",
          [center, past, accounts.patient.id],
        )
      ).rows[0].id;
      await req(`/appointments/${a}/status`, { status: "no_show" }, "doctor");
      await req(
        `/appointments/${a}/reschedule`,
        { slot_id: s1 },
        "patient",
        404,
      );
      await req(`/appointments/${a}/cancel`, {}, "patient", 404);
      await req(`/appointments/${a}/status`, { status: "booked" }, "admin");
      const notes = await req("/notifications", undefined, "patient");
      assert.ok(
        notes.some((n) => n.message === "appointment_status_no_show"),
        "patient notified",
      );
    });

    await t.test(
      "Admin filters appointments by status and doctor",
      async () => {
        const booked = await req(
          "/appointments?status=booked",
          undefined,
          "admin",
        );
        assert.ok(
          booked.length > 0 && booked.every((a) => a.status === "booked"),
        );
        const byDoctor = await req(
          `/appointments?doctor_id=${accounts.doctor2.id}`,
          undefined,
          "admin",
        );
        assert.ok(byDoctor.every((a) => a.doctor_id === accounts.doctor2.id));
        await req("/appointments?status=unknown", undefined, "admin", 400);
      },
    );

    await t.test(
      "Doctor rejects a pending booking; the slot is released",
      async () => {
        const s5 = await slot("doctor", 40);
        const pending = await req(
          "/appointments",
          { slot_id: s5 },
          "patient2",
          201,
        );
        await req(`/appointments/${pending.id}/reject`, {}, "patient2", 403);
        await req(`/appointments/${pending.id}/reject`, {}, "doctor2", 404);
        await req(`/appointments/${pending.id}/reject`, {}, "doctor");
        const mine = (await req("/appointments", undefined, "patient2")).find(
          (a) => a.id === pending.id,
        );
        assert.equal(mine.status, "cancelled");
        assert.equal(mine.cancel_reason, "rejected");
        assert.ok(
          (await req("/slots", undefined, "patient")).some((x) => x.id === s5),
        );
        const notes = await req("/notifications", undefined, "patient2");
        assert.ok(notes.some((n) => n.message === "appointment_rejected"));
        const confirmedOne = await req(
          "/appointments",
          { slot_id: s5 },
          "patient",
          201,
        );
        await req(
          `/appointments/${confirmedOne.id}/status`,
          { status: "confirmed" },
          "doctor",
        );
        await req(`/appointments/${confirmedOne.id}/reject`, {}, "doctor", 404);
        await req(`/appointments/${confirmedOne.id}/cancel`, {}, "patient");
        const cancelled = (
          await req("/appointments", undefined, "patient")
        ).find((a) => a.id === confirmedOne.id);
        assert.equal(cancelled.cancel_reason, "patient");
      },
    );

    await t.test(
      "Statistics include pending, confirmed, no-show and today",
      async () => {
        const [stats] = await req("/stats", undefined, "admin");
        for (const k of ["pending", "confirmed", "no_show", "today"])
          assert.ok(k in stats, k);
      },
    );

    await t.test("Audit records status changes and reschedules", async () => {
      const actions = (
        await pool.query("SELECT action FROM audit_logs WHERE center_id=$1", [
          center,
        ])
      ).rows.map((r) => r.action);
      for (const x of [
        "appointment_status_confirmed",
        "appointment_rescheduled",
        "appointment_status_no_show",
      ])
        assert.ok(actions.includes(x), x);
    });
  } finally {
    server?.close();
    await pool.end();
  }
});
