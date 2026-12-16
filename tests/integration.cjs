/* Runs only against a disposable PostgreSQL database whose name contains test. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
if (!process.env.DB_NAME?.includes("test"))
  throw Error("DB_NAME must contain test. Never use your real database.");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= randomUUID();
process.env.BACKUP_KEY ||= randomUUID();
const pool = require("../backend/dist/config/database").default;
const { migrate } = require("../backend/dist/migrate");
const { createApp } = require("../backend/dist/app");
const { backup } = require("../backend/dist/backup");
const { reminders } = require("../backend/dist/reminders");
const bcrypt = require("../backend/node_modules/bcryptjs");
test("PostgreSQL integration and V3 preservation", async (t) => {
  const tag = randomUUID().slice(0, 8),
    password = randomUUID();
  let server, base;
  const accounts = {};
  let center, other, slot, booking, visit, report, doc;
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
  try {
    await migrate();
    server = createApp().listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
    await t.test("PostgreSQL 17 connected", async () => {
      assert.match(
        (await pool.query("SELECT version()")).rows[0].version,
        /PostgreSQL 17/,
      );
      await req("/health");
    });
    const hash = await bcrypt.hash(password, 4);
    center = (
      await pool.query(
        "INSERT INTO centers(name,slug) VALUES($1,$2) RETURNING id",
        ["test-" + tag, "test-" + tag],
      )
    ).rows[0].id;
    other = (
      await pool.query(
        "INSERT INTO centers(name,slug) VALUES($1,$2) RETURNING id",
        ["other-" + tag, "other-" + tag],
      )
    ).rows[0].id;
    for (const c of [center, other])
      await pool.query(
        "INSERT INTO center_subscriptions(center_id,plan_id,status,expires_at) VALUES($1,1,'active',now()+interval '1 year')",
        [c],
      );
    for (const [name, role, c] of [
      ["admin", "admin", center],
      ["doctor", "doctor", center],
      ["patient", "patient", center],
      ["patient2", "patient", center],
      ["stranger", "doctor", center],
      ["foreign", "patient", other],
      ["owner", "superadmin", center],
    ]) {
      const u = (
        await pool.query(
          "INSERT INTO users(center_id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING id",
          [c, name, `${name}-${tag}@test.local`, hash, role],
        )
      ).rows[0];
      accounts[name] = { id: u.id };
    }
    await t.test("Login, bad credentials, JWT validation", async () => {
      const oldPassword = "ك".repeat(40),
        oldEmail = `old-unicode-${tag}@test.local`;
      await pool.query(
        "INSERT INTO users(center_id,name,email,password_hash,role) VALUES($1,'Legacy Unicode',$2,$3,'patient')",
        [center, oldEmail, await bcrypt.hash(oldPassword, 4)],
      );
      await req("/auth/login", { email: oldEmail, password: oldPassword });
      await req(
        "/auth/register",
        {
          name: "Too long",
          email: `long-${tag}@test.local`,
          password: oldPassword,
          center_slug: "test-" + tag,
        },
        undefined,
        400,
      );
      await req(
        "/auth/login",
        { email: `admin-${tag}@test.local`, password: "wrong123" },
        null,
        401,
      );
      await req("/users", undefined, null, 401);
      for (const name of Object.keys(accounts)) {
        Object.assign(
          accounts[name],
          await req("/auth/login", {
            email: `${name}-${tag}@test.local`,
            password,
          }),
        );
      }
      const previousMode = process.env.NODE_ENV;
      const previousProxy = process.env.TRUST_PROXY;
      process.env.TRUST_PROXY = "1";
      process.env.NODE_ENV = "production";
      const limited = createApp().listen(0, "127.0.0.1");
      process.env.NODE_ENV = previousMode;
      if (previousProxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = previousProxy;
      await new Promise((resolve) => limited.once("listening", resolve));
      const address = `http://127.0.0.1:${limited.address().port}/api/v1`;
      try {
        for (let i = 0; i < 21; i++) {
          const res = await fetch(address + "/auth/login", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Forwarded-Proto": "https",
            },
            body: JSON.stringify({
              email: `unknown-${tag}@test.local`,
              password: "incorrect123",
            }),
          });
          assert.equal(res.status, i === 20 ? 429 : 401);
          await res.json();
        }
        const fresh = await req("/auth/login", {
          email: `admin-${tag}@test.local`,
          password,
        });
        const logout = await fetch(address + "/auth/logout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Forwarded-Proto": "https",
            Authorization: "Bearer " + fresh.token,
          },
          body: "{}",
        });
        assert.equal(logout.status, 200);
        await logout.json();
      } finally {
        await new Promise((resolve) => limited.close(resolve));
      }
    });
    await t.test("Registration and validation", async () => {
      const legacyCenter = (
        await pool.query(
          "INSERT INTO centers(name,slug) VALUES('Al Amroniya',$1) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id",
          ["legacy-" + tag],
        )
      ).rows[0];
      await pool.query(
        "INSERT INTO center_subscriptions(center_id,plan_id,status,expires_at) VALUES($1,1,'active',now()+interval '1 year') ON CONFLICT DO NOTHING",
        [legacyCenter.id],
      );
      await req(
        "/auth/register",
        { name: "Legacy client", email: `legacy-${tag}@test.local`, password },
        undefined,
        201,
      );
      assert.equal(
        (
          await pool.query("SELECT center_id FROM users WHERE email=$1", [
            `legacy-${tag}@test.local`,
          ])
        ).rows[0].center_id,
        legacyCenter.id,
      );
      await req(
        "/auth/register",
        {
          name: "New patient",
          email: `new-${tag}@test.local`,
          password,
          center_slug: "test-" + tag,
        },
        null,
        201,
      );
      await req(
        "/auth/register",
        { name: "X", email: "invalid", password: "short" },
        null,
        400,
      );
      await req(
        "/auth/register",
        {
          name: "New patient",
          email: `new-${tag}@test.local`,
          password,
          center_slug: "test-" + tag,
        },
        null,
        409,
      );
    });
    await t.test(
      "Admin has no clinical access; patient cannot manage users",
      async () => {
        await req("/records", undefined, "admin", 403);
        await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "admin",
          403,
        );
        await req("/users", undefined, "patient", 403);
        await req("/records", undefined, "owner", 403);
      },
    );
    await t.test("Departments link doctor and filter directory", async () => {
      const d = await req(
        "/departments",
        { name: "Cardiology " + tag },
        "admin",
        201,
      );
      await req(
        "/doctors/" + accounts.doctor.id + "/departments",
        { department_ids: [d.id] },
        "admin",
      );
      const rows = await req(
        "/doctors?department_id=" + d.id,
        undefined,
        "patient",
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].id, accounts.doctor.id);
      await req("/doctors?search=%27%20OR%201=1--", undefined, "patient");
    });
    const future = new Date(Date.now() + 4 * 86400000);
    future.setHours(10, 0, 0, 0);
    await t.test(
      "Slot creation, duration overlaps, input validation",
      async () => {
        slot = (
          await req(
            "/slots",
            { starts_at: future.toISOString() },
            "doctor",
            201,
          )
        ).id;
        await req(
          "/slots",
          { starts_at: new Date(+future + 15 * 60000).toISOString() },
          "doctor",
          409,
        );
        await req("/slots", { starts_at: "bad" }, "doctor", 400);
        await req(
          "/slots",
          { starts_at: future.toISOString() },
          "patient",
          403,
        );
      },
    );
    await t.test(
      "Concurrent booking: exactly one winner, atomic notifications",
      async () => {
        const out = await Promise.all(
          ["patient", "patient2"].map(async (who) => {
            const res = await fetch(base + "/appointments", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer " + accounts[who].token,
              },
              body: JSON.stringify({ slot_id: slot }),
            });
            return { who, status: res.status, data: await res.json() };
          }),
        );
        assert.deepEqual(out.map((x) => x.status).sort(), [201, 409]);
        booking = out.find((x) => x.status === 201);
        const n = await req("/notifications", undefined, booking.who);
        assert(n.some((x) => x.message === "appointment_confirmed"));
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) FROM appointments WHERE slot_id=$1 AND status='booked'",
              [slot],
            )
          ).rows[0].count,
          "1",
        );
      },
    );
    await t.test(
      "Tenant and ownership checks, ignore caller tenant headers",
      async () => {
        assert(
          !(await req("/slots", undefined, "foreign")).some(
            (x) => x.id === slot,
          ),
        );
        await req("/appointments", { slot_id: slot }, "foreign", 404);
        await req(
          `/appointments/${booking.data.id}/cancel`,
          {},
          booking.who === "patient" ? "patient2" : "patient",
          404,
        );
        await req(
          "/medical-records/" + accounts[booking.who].id,
          undefined,
          "stranger",
          403,
        );
        const rr = await fetch(base + "/appointments", {
          headers: {
            Authorization: "Bearer " + accounts.foreign.token,
            "X-Center-Id": String(center),
          },
        });
        assert.deepEqual(await rr.json(), []);
      },
    );
    await t.test("Cancellation releases slot and can be rebooked", async () => {
      await req(`/appointments/${booking.data.id}/cancel`, {}, booking.who);
      booking = {
        who: "patient",
        data: await req("/appointments", { slot_id: slot }, "patient", 201),
      };
    });
    await t.test("Leave cannot invalidate booked appointment", async () => {
      await req(
        "/leaves",
        {
          starts_at: future.toISOString(),
          ends_at: new Date(+future + 3600000).toISOString(),
        },
        "doctor",
        409,
      );
    });
    await t.test(
      "Visit cannot complete before appointment starts",
      async () => {
        await req(
          `/appointments/${booking.data.id}/record`,
          { notes: "Too early" },
          "doctor",
          409,
        );
      },
    );
    await pool.query(
      "UPDATE slots SET starts_at=now()-interval '1 hour' WHERE id=$1",
      [slot],
    );
    await t.test(
      "Structured visit finalized atomically, legacy API retained",
      async () => {
        await req(
          "/patients/" + accounts.patient.id + "/allergies",
          { allergen: "Penicillin", reaction: "Rash", severity: "severe" },
          "doctor",
          201,
        );
        await req(
          `/appointments/${booking.data.id}/draft`,
          { notes: "Saved draft" },
          "doctor",
        );
        assert.equal(
          (
            await req(
              `/appointments/${booking.data.id}/draft`,
              undefined,
              "doctor",
            )
          ).notes,
          "Saved draft",
        );
        await req(
          `/appointments/${booking.data.id}/draft`,
          { notes: "Forbidden" },
          "stranger",
          409,
        );
        visit = await req(
          `/appointments/${booking.data.id}/record`,
          {
            notes: "Synthetic visit",
            follow_up_date: "2027-01-03",
            diagnoses: [{ description: "Example diagnosis", code: "DEMO" }],
            vitals: {
              bp_systolic: 120,
              bp_diastolic: 80,
              heart_rate: 70,
              temperature_c: 36.5,
              weight_kg: 70,
              height_cm: 175,
            },
            prescription_items: [
              {
                medication_name: "Penicillin demo",
                dosage: "Demo",
                frequency: "Daily",
                duration_days: 2,
              },
            ],
            report: "Draft is private",
          },
          "doctor",
          201,
        );
        assert.deepEqual(visit.allergy_warnings, ["Penicillin"]);
        const old = await req("/records", undefined, "patient");
        assert(old.some((x) => x.notes === "Synthetic visit"));
        assert(
          old.some(
            (x) =>
              x.diagnosis.includes("Example diagnosis") &&
              x.prescription.includes("Penicillin demo"),
          ),
        );
        await req(
          `/appointments/${booking.data.id}/record`,
          { notes: "Duplicate" },
          "doctor",
          409,
        );
      },
    );
    await t.test(
      "Patient sees structured data and BMI but no draft report",
      async () => {
        await req(
          `/visits/${visit.id}/amendments`,
          { note: "Audited correction" },
          "doctor",
          201,
        );
        await req(
          `/visits/${visit.id}/amendments`,
          { note: "Forbidden correction" },
          "stranger",
          404,
        );
        const r = await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "patient",
        );
        assert.equal(r.amendments[0].note, "Audited correction");
        assert.equal(r.diagnoses[0].code, "DEMO");
        assert.equal(r.visits[0].follow_up_date, "2027-01-03");
        assert.equal(
          (await req("/stats", undefined, "doctor"))[0].patients,
          "1",
        );
        assert.equal(r.prescriptions[0].items[0].duration_days, 2);
        assert.equal(Number(r.vitals[0].bmi), 22.9);
        assert.equal(r.reports.length, 0);
        const dr = await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "doctor",
        );
        report = dr.reports[0].id;
      },
    );
    await t.test("Private attachment magic and authorization", async () => {
      await req(
        "/documents",
        {
          report_id: report,
          filename: "../x.pdf",
          mime_type: "application/pdf",
          data: Buffer.from("%PDF-1.4 demo").toString("base64"),
        },
        "doctor",
        400,
      );
      await req(
        "/documents",
        {
          report_id: report,
          filename: "demo.pdf",
          mime_type: "application/pdf",
          data: Buffer.from("not pdf").toString("base64"),
        },
        "doctor",
        400,
      );
      await req(
        "/documents",
        {
          report_id: report,
          filename: "demo.pdf",
          mime_type: "application/pdf",
          data: Buffer.from("%PDF-1.4 demo").toString("base64"),
        },
        "doctor",
        201,
      );
      doc = (
        await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "doctor",
        )
      ).documents[0].id;
      await req("/documents/" + doc, undefined, "patient", 403);
      await req("/documents/" + doc, undefined, "foreign", 404);
    });
    await t.test("Report publication and authenticated download", async () => {
      await req(
        "/reports/" + report + "/status",
        { status: "published" },
        "doctor",
      );
      const r = await req(
        "/medical-records/" + accounts.patient.id,
        undefined,
        "patient",
      );
      assert.equal(r.reports[0].content, "Draft is private");
      assert(
        (await req("/records", undefined, "patient")).some(
          (x) => x.report === "Draft is private",
        ),
      );
      const response = await fetch(base + "/documents/" + doc, {
        headers: { Authorization: "Bearer " + accounts.patient.token },
      });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), "%PDF-1.4 demo");
      await req(
        "/reports/" + report + "/status",
        { status: "revoked" },
        "doctor",
      );
      assert.equal(
        (
          await req(
            "/medical-records/" + accounts.patient.id,
            undefined,
            "patient",
          )
        ).documents.length,
        0,
      );
    });
    await t.test(
      "Explicit clinical grant, revocation and forbidden patient identity",
      async () => {
        const b = {
          doctor_id: accounts.stranger.id,
          patient_id: accounts.patient.id,
          reason: "Synthetic consultation",
          expires_at: new Date(Date.now() + 86400000).toISOString(),
        };
        await req("/access-grants", b, "patient");
        await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "stranger",
        );
        await req("/access-grants", { ...b, revoke: true }, "patient");
        await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "stranger",
          403,
        );
        await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "patient2",
          403,
        );
      },
    );
    await t.test(
      "User creation, editing and deactivation revokes sessions",
      async () => {
        const x = await req(
          "/users",
          {
            name: "Test user",
            email: `managed-${tag}@test.local`,
            password,
            role: "patient",
          },
          "admin",
          201,
        );
        await req(
          "/users/" + x.id,
          { name: "Updated user", phone: "123" },
          "admin",
        );
        await req(
          "/users/" + accounts.patient2.id + "/status",
          { active: false },
          "admin",
        );
        await req("/profile", undefined, "patient2", 401);
        await req(
          "/users/" + accounts.patient2.id + "/status",
          { active: true },
          "admin",
        );
        await req(
          "/users/" + accounts.admin.id + "/status",
          { active: false },
          "admin",
          409,
        );
      },
    );
    await t.test(
      "Weekly schedule generates actual slots and prevents overlaps",
      async () => {
        await req(
          "/schedule",
          {
            weekly: [
              {
                day_of_week: future.getDay(),
                start_time: "14:00",
                end_time: "15:00",
              },
            ],
          },
          "doctor",
        );
        const x = await req(
          "/schedule/generate",
          { from: future.toISOString().slice(0, 10), days: 1 },
          "doctor",
        );
        assert.equal(x.created, 2);
        assert.equal(
          (
            await req(
              "/schedule/generate",
              { from: future.toISOString().slice(0, 10), days: 1 },
              "doctor",
            )
          ).created,
          0,
        );
        await req(
          "/schedule",
          {
            weekly: [
              { day_of_week: 1, start_time: "14:00", end_time: "15:00" },
              { day_of_week: 1, start_time: "14:30", end_time: "16:00" },
            ],
          },
          "doctor",
          409,
        );
      },
    );
    await t.test(
      "Leave management and plan limits under concurrent registration",
      async () => {
        const start = new Date(+future + 10 * 3600000).toISOString(),
          end = new Date(+future + 11 * 3600000).toISOString();
        await req("/leaves", { starts_at: start, ends_at: end }, "doctor", 201);
        const leave = (await req("/schedule", undefined, "doctor")).leaves.find(
          (l) => new Date(l.starts_at).toISOString() === start,
        );
        assert(leave);
        await req(`/leaves/${leave.id}/remove`, {}, "stranger", 404);
        await req(`/leaves/${leave.id}/remove`, {}, "doctor");
        const count = Number(
          (
            await pool.query("SELECT count(*) FROM users WHERE center_id=$1", [
              center,
            ])
          ).rows[0].count,
        );
        const p = (
          await pool.query(
            "INSERT INTO subscription_plans(name,max_users,monthly_price) VALUES($1,$2,0) RETURNING id",
            ["limit-" + tag, count + 1],
          )
        ).rows[0];
        await pool.query(
          "UPDATE center_subscriptions SET plan_id=$1 WHERE center_id=$2",
          [p.id, center],
        );
        const result = await Promise.all(
          [1, 2].map((n) =>
            fetch(base + "/auth/register", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: "Limit patient",
                email: `limit-${n}-${tag}@test.local`,
                password,
                center_slug: "test-" + tag,
              }),
            }),
          ),
        );
        assert.deepEqual(result.map((r) => r.status).sort(), [201, 409]);
        await pool.query(
          "UPDATE center_subscriptions SET plan_id=1 WHERE center_id=$1",
          [center],
        );
      },
    );
    await t.test(
      "Notification read, profile and settings persist",
      async () => {
        const ns = await req("/notifications", undefined, "patient");
        await req("/notifications/" + ns[0].id + "/read", {}, "patient");
        await req(
          "/profile",
          {
            name: "Synthetic patient",
            phone: "000",
            language: "fa",
            theme: "dark",
          },
          "patient",
        );
        assert.equal(
          (await req("/profile", undefined, "patient"))[0].language,
          "fa",
        );
        await req(
          "/settings",
          { phone: "000", address: "Demo", timezone: "Asia/Damascus" },
          "admin",
        );
        assert.equal(
          (await req("/settings", undefined, "admin"))[0].timezone,
          "Asia/Damascus",
        );
      },
    );
    await t.test(
      "Subscription suspension blocks writes but retains reads; mock payment only",
      async () => {
        await pool.query(
          "UPDATE center_subscriptions SET status='suspended' WHERE center_id=$1",
          [center],
        );
        await req("/profile", { name: "Should fail" }, "patient", 403);
        await req(
          "/medical-records/" + accounts.patient.id,
          undefined,
          "patient",
        );
        await req("/subscription/mock-pay", { plan_id: 1 }, "admin");
        await pool.query("UPDATE centers SET active=false WHERE id=$1", [
          center,
        ]);
        try {
          await req("/profile", undefined, "patient", 403);
          await req("/auth/logout", {}, "stranger");
          await req(
            "/auth/login",
            { email: `patient-${tag}@test.local`, password },
            undefined,
            403,
          );
        } finally {
          await pool.query("UPDATE centers SET active=true WHERE id=$1", [
            center,
          ]);
        }
        assert.equal(
          (await req("/invoices", undefined, "admin"))[0].status,
          "paid",
        );
        assert.equal(
          (await req("/subscription/history", undefined, "admin"))[0].action,
          "mock_payment",
        );
        assert.equal(
          (await req("/payments", undefined, "admin"))[0].provider,
          "mock",
        );
      },
    );
    await t.test(
      "Platform creates isolated center; cannot read medical data",
      async () => {
        const x = await req(
          "/platform/centers",
          {
            name: "Platform test " + tag,
            slug: "platform-" + tag,
            admin_name: "New admin",
            email: `tenant-${tag}@test.local`,
            password,
            plan_id: 1,
          },
          "owner",
          201,
        );
        assert(
          (await req("/platform/centers", undefined, "owner")).some(
            (c) => c.id === x.id,
          ),
        );
        await req("/platform/centers", undefined, "admin", 403);
      },
    );
    await t.test(
      "Audit append only and includes denied clinical access",
      async () => {
        const logs = await req("/audit", undefined, "admin");
        assert(logs.some((x) => x.action === "clinical_denied"));
        await assert.rejects(
          pool.query("DELETE FROM audit_logs WHERE center_id=$1", [center]),
          /append only/,
        );
      },
    );
    await t.test(
      "Migration idempotence preserves users, appointments and medical text",
      async () => {
        const before = (await pool.query("SELECT count(*) FROM users")).rows[0]
          .count;
        await migrate();
        assert.equal(
          (await pool.query("SELECT count(*) FROM users")).rows[0].count,
          before,
        );
        assert.equal(
          (
            await pool.query(
              "SELECT notes FROM records WHERE appointment_id=$1",
              [booking.data.id],
            )
          ).rows[0].notes,
          "Synthetic visit",
        );
      },
    );
    await t.test(
      "Reminder job sends exactly once and denied writes leave no partial data",
      async () => {
        const s = (
          await pool.query(
            "INSERT INTO slots(center_id,doctor_id,starts_at) VALUES($1,$2,now()+interval '2 hours') RETURNING id",
            [center, accounts.doctor.id],
          )
        ).rows[0];
        await pool.query(
          "INSERT INTO appointments(center_id,slot_id,patient_id) VALUES($1,$2,$3)",
          [center, s.id, accounts.patient.id],
        );
        await reminders();
        const before = (
          await pool.query(
            "SELECT count(*) FROM notifications WHERE user_id=$1 AND message='appointment_reminder'",
            [accounts.patient.id],
          )
        ).rows[0].count;
        await reminders();
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) FROM notifications WHERE user_id=$1 AND message='appointment_reminder'",
              [accounts.patient.id],
            )
          ).rows[0].count,
          before,
        );
        assert(Number(before) > 0);
        const counts = (
          await pool.query(
            "SELECT count(*) FROM medical_visits WHERE center_id=$1",
            [center],
          )
        ).rows[0].count;
        await req(
          `/appointments/${booking.data.id}/record`,
          { notes: "invalid", vitals: { spo2: 101 } },
          "doctor",
          400,
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) FROM medical_visits WHERE center_id=$1",
              [center],
            )
          ).rows[0].count,
          counts,
        );
      },
    );
    await t.test("Encrypted consistent backup; overwrite refused", async () => {
      const file = path.join(os.tmpdir(), "amroniya-" + tag + ".amr");
      try {
        const data = await backup(file);
        assert(data.tables.medical_documents.some((d) => d.id === doc));
        assert(!fs.readFileSync(file).includes(Buffer.from("Synthetic visit")));
        await assert.rejects(backup(file), /EEXIST/);
        console.log("BACKUP_FIXTURE=" + file);
      } catch (e) {
        throw e;
      }
    });
    await t.test(
      "Refresh rotation, logout invalidates access token",
      async () => {
        const old = accounts.patient.refresh_token;
        const x = await req("/auth/refresh", { refresh_token: old });
        await req("/auth/refresh", { refresh_token: old }, null, 401);
        Object.assign(accounts.patient, x);
        await req("/auth/logout", {}, "patient");
        await req("/profile", undefined, "patient", 401);
      },
    );
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await pool.end();
  }
});
