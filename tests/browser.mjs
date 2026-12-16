import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
if (
  !process.env.DB_NAME?.includes("test") ||
  !process.env.TEST_ADMIN_PASSWORD ||
  !process.env.TEST_PLATFORM_PASSWORD
)
  throw Error(
    "Set DB_NAME to a test database and supply both TEST_ADMIN_PASSWORD and TEST_PLATFORM_PASSWORD.",
  );
import { createRequire } from "node:module";
const base = process.env.WEB_URL || "http://127.0.0.1:3000";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
fs.mkdirSync("docs/screenshots", { recursive: true });
try {
  const tag = Date.now(),
    doctorEmail = `ui-doctor-${tag}@test.local`,
    doctorPassword = randomUUID(),
    patientPassword = randomUUID();
  await page.goto(base);
  await page
    .getByRole("heading", { name: "تسجيل الدخول", exact: true })
    .waitFor();
  await page.screenshot({ path: "docs/screenshots/login-ar.png" });
  await page.getByTitle("Theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await page.getByTitle("Theme").click();
  await page.getByLabel("Language", { exact: true }).selectOption("en");
  await page
    .getByLabel("Email", { exact: true })
    .fill(process.env.TEST_ADMIN_EMAIL || "admin@amroniya.local");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.TEST_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  const adminSession = JSON.parse(
    await page.evaluate(() => sessionStorage.getItem("session")),
  );
  async function setup(route, body) {
    const r = await page.request.post(base + "/api/v1" + route, {
      headers: { Authorization: "Bearer " + adminSession.token },
      data: body,
    });
    assert(r.ok(), await r.text());
    return r.json();
  }
  const doctor = await setup("/users", {
    name: "UI Doctor " + tag,
    email: doctorEmail,
    password: doctorPassword,
    role: "doctor",
    specialty: "Synthetic medicine",
  });
  const future = new Date();
  future.setDate(future.getDate() + 1);
  future.setHours(10, 0, 0, 0);
  const slot = await setup("/slots", {
    doctor_id: doctor.id,
    starts_at: future.toISOString(),
  });
  await page.getByRole("button", { name: "Subscription", exact: true }).click();
  await page.locator("main .panel form").waitFor();
  await page.locator(".skeleton").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("alert").count(), 0);
  await page.getByRole("button", { name: "Users", exact: true }).click();
  await page
    .getByRole("cell", { name: "admin@amroniya.local", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Statistics", exact: true }).click();
  await page
    .getByRole("heading", { name: "Statistics", exact: true })
    .waitFor();
  await page.locator(".skeleton").waitFor({ state: "hidden" });
  await page.screenshot({
    path: "docs/screenshots/admin-desktop.png",
    fullPage: true,
  });
  await page.getByLabel("Language", { exact: true }).selectOption("fa");
  assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
  await page.getByLabel("تقویم", { exact: true }).selectOption("persian");
  await page.getByLabel("Language", { exact: true }).selectOption("ar");
  await page.getByRole("button", { name: "المستخدمون", exact: true }).click();
  await page.getByRole("table").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "docs/screenshots/admin-mobile.png",
    fullPage: true,
  });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "Horizontal overflow at 390px",
  );
  await page.getByLabel("Language", { exact: true }).selectOption("en");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Create patient account", exact: true })
    .click();
  await page.getByLabel("Full name", { exact: true }).fill("Browser patient");
  await page.getByLabel("Center slug", { exact: true }).fill("center-1");
  await page
    .getByLabel("Email", { exact: true })
    .fill(`browser-${tag}@test.local`);
  await page.getByLabel("Password", { exact: true }).fill(patientPassword);
  await page
    .getByRole("button", { name: "Create patient account", exact: true })
    .first()
    .click();
  await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
  await page
    .getByLabel("Email", { exact: true })
    .fill(`browser-${tag}@test.local`);
  await page.getByLabel("Password", { exact: true }).fill(patientPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  const apiLogin = await page.request.post(base + "/api/v1/auth/login", {
    data: { email: `browser-${tag}@test.local`, password: patientPassword },
  });
  assert.equal(apiLogin.status(), 200);
  const remote = await apiLogin.json();
  const remoteRead = async (path) => {
    const response = await page.request.get(base + "/api/v1" + path, {
      headers: { Authorization: "Bearer " + remote.token },
    });
    assert.equal(response.status(), 200);
    return response.json();
  };
  await page.getByRole("button", { name: "Doctors", exact: true }).click();
  await page.getByRole("region", { name: "Calendar", exact: true }).waitFor();
  await page
    .getByRole("combobox", { name: "Calendar", exact: true })
    .selectOption("gregory");
  await page
    .locator(".doctor-card")
    .filter({ hasText: "UI Doctor " + tag })
    .click();
  const dayLabel = new Intl.DateTimeFormat("en", {
    calendar: "gregory",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(future);
  if (
    !(await page.getByRole("button", { name: dayLabel, exact: true }).count())
  )
    await page.locator(".calendar header button").last().click();
  await page.getByRole("button", { name: dayLabel, exact: true }).click();
  let posts = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/v1/appointments"))
      posts++;
  });
  await page.locator(".times button").first().click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Back", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(posts, 0, "Back must not reserve a slot");
  await page.locator(".times button").first().click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Appointments", exact: true })
    .waitFor();
  await page
    .getByRole("heading", { name: "UI Doctor " + tag, exact: true })
    .waitFor();
  assert.equal(posts, 1, "Only one reservation after Save");
  const mirrored = await remoteRead("/appointments");
  assert.equal(mirrored.length, 1);
  assert.equal(mirrored[0].status, "booked");
  await page.screenshot({
    path: "docs/screenshots/patient-booked.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Doctors", exact: true }).click();
  await page.getByRole("region", { name: "Calendar", exact: true }).waitFor();
  await page
    .getByRole("combobox", { name: "Calendar", exact: true })
    .selectOption("persian");
  assert((await page.locator(".days button").count()) >= 28);
  const month = await page.locator(".calendar header strong").innerText();
  await page.getByTitle("Next month", { exact: true }).click();
  assert.notEqual(
    await page.locator(".calendar header strong").innerText(),
    month,
  );
  await page.getByTitle("Previous month", { exact: true }).click();
  assert.equal(
    await page.locator(".calendar header strong").innerText(),
    month,
  );
  await page.screenshot({
    path: "docs/screenshots/patient-calendar.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "My health", exact: true }).click();
  await page
    .getByRole("heading", { name: /My health · Browser patient/ })
    .waitFor();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(doctorEmail);
  await page.getByLabel("Password", { exact: true }).fill(doctorPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  await page.getByRole("button", { name: "Appointments", exact: true }).click();
  await page.getByText("Browser patient", { exact: true }).waitFor();
  if (process.env.DB_NAME?.includes("test")) {
    const require = createRequire(import.meta.url),
      { Pool } = require("../backend/node_modules/pg");
    const db = new Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });
    try {
      await db.query(
        "UPDATE slots SET starts_at=now()-interval '1 hour' WHERE id=$1",
        [slot.id],
      );
    } finally {
      await db.end();
    }
    await page.getByTitle("Refresh", { exact: true }).click();
    await page
      .getByRole("button", {
        name: "Complete visit & save record",
        exact: true,
      })
      .click();
    await page
      .getByLabel("Visit notes", { exact: true })
      .fill("Browser synthetic visit");
    await page
      .getByLabel("Diagnosis", { exact: true })
      .fill("Synthetic diagnosis");
    await page
      .getByRole("button", { name: "Add · Prescription", exact: true })
      .click();
    const medications = page.getByLabel("Medication", { exact: true });
    assert.equal(await medications.count(), 2);
    await medications.nth(0).fill("Demo A");
    await medications.nth(1).fill("Demo B");
    for (let i = 0; i < 2; i++) {
      await page.getByLabel("Dosage", { exact: true }).nth(i).fill("Demo dose");
      await page.getByLabel("Frequency", { exact: true }).nth(i).fill("Daily");
      await page.getByLabel("Days", { exact: true }).nth(i).fill("2");
    }
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.getByRole("status").waitFor();
    await page
      .locator('form:has(textarea[name="notes"]) button[type="submit"]')
      .click();
    await page.getByText("Completed", { exact: true }).waitFor();
    assert.equal((await remoteRead("/appointments"))[0].status, "completed");
    const clinical = await remoteRead("/medical-records/" + remote.user.id);
    assert.deepEqual(
      clinical.prescriptions[0].items.map((i) => i.medication_name).sort(),
      ["Demo A", "Demo B"],
    );
    assert.equal(clinical.visits[0].notes, "Browser synthetic visit");
  }
  await page.screenshot({
    path: "docs/screenshots/doctor-appointments.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill("owner@amroniya.local");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.TEST_PLATFORM_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.locator(".center-line").first().waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Appointments", exact: true })
      .count(),
    0,
  );
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await page.screenshot({
    path: "docs/screenshots/platform-tablet.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Platform", exact: true }).click();
  await page.locator("main details").first().waitFor();
  await page.locator(".skeleton").waitFor({ state: "hidden" });
  assert.equal(
    await page.getByRole("alert").count(),
    0,
    "Platform must not request admin billing data",
  );
  const add = page.locator("main details").first();
  await add.locator("summary").click();
  const plan = "Clinic " + tag;
  await add.locator('[name="name"]').fill(plan);
  await add.locator('[name="max_users"]').fill("21");
  await add.locator('[name="monthly_price"]').fill("12.50");
  await add.locator("button[type=submit]").click();
  await page.locator("summary").filter({ hasText: plan }).waitFor();
  await page.reload();
  await page.locator(".center-line").first().waitFor();
  await page.getByRole("button", { name: "Platform", exact: true }).click();
  await page.locator("summary").filter({ hasText: plan }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: independent patient session reads new booking, completion and two medications, browser four roles, platform plan persists, center subscription, cancel-before-booking, dark mode, 820px tablet, registration/login, booking, multi-item visit and draft when TEST DB supplied, 3 languages, Persian calendar, 390px overflow, no runtime errors",
  );
} catch (e) {
  await page.screenshot({
    path: "docs/screenshots/browser-failure.png",
    fullPage: true,
  });
  console.error(
    "Visible alert:",
    await page.getByRole("alert").allTextContents(),
  );
  throw e;
} finally {
  await browser.close();
}
