// End-to-end workflow through the Android app's screens (rendered by
// React Native Web from the same source) against the real demo backend.
// Three fictional accounts act in separate browser sessions:
//   patient2.demo  books, sees status changes, reschedules
//   pediatrics.demo (doctor) accepts and rejects
//   admin          reviews and filters all appointments
//
// Prerequisites (see README "Testing"):
//   1. npm run demo                       (API + seed data on :4000)
//   2. cd mobile && EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start --web --port 8081
//   3. node tests/e2e-workflow.mjs
// Screenshots are written to docs/screenshots/app/.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";

const APP = process.env.APP_URL || "http://localhost:8081";
const PASSWORD = process.env.DEMO_PASSWORD || "AcademicDemo2026!";
const OUT = "docs/screenshots/app";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
);
const results = [];
const errors = [];
async function step(name, fn) {
  try {
    await fn();
    results.push(["PASS", name]);
    console.log("PASS", name);
  } catch (e) {
    results.push(["FAIL", name, e.message.split("\n")[0]]);
    console.log("FAIL", name, "-", e.message.split("\n")[0]);
  }
}
async function session(email) {
  const context = await browser.newContext({
    viewport: { width: 412, height: 900 },
    deviceScaleFactor: 2,
    locale: "ar",
    timezoneId: "Asia/Damascus",
  });
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  page.on("pageerror", (e) => errors.push(email + ": " + e.message));
  await page.goto(APP, { waitUntil: "networkidle" });
  const go = page.getByRole("button", { name: "متابعة" });
  if (await go.count()) await go.first().click();
  await page.locator("input").first().fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "تسجيل الدخول" }).last().click();
  await page.getByRole("tab", { name: "لوحة المتابعة" }).waitFor();
  await page.waitForTimeout(1500);
  return page;
}
const tab = async (page, name) => {
  await page.getByRole("tab", { name }).click();
  await page.waitForTimeout(1800);
};
const shot = (page, name) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const body = (page) => page.locator("body").innerText();

try {
  await step(
    "Wrong password shows an Arabic error and no session",
    async () => {
      const context = await browser.newContext({
        viewport: { width: 412, height: 900 },
      });
      const page = await context.newPage();
      await page.goto(APP, { waitUntil: "networkidle" });
      const go = page.getByRole("button", { name: "متابعة" });
      if (await go.count()) await go.first().click();
      await page.locator("input").first().fill("patient2.demo@amroniya.local");
      await page.locator("input[type=password]").fill("wrong-password-123");
      await page.getByRole("button", { name: "تسجيل الدخول" }).last().click();
      await page.waitForTimeout(1500);
      assert.match(await body(page), /بيانات الدخول غير صحيحة|غير صحيحة/);
      assert.equal(await page.getByRole("tab").count(), 0);
      await shot(page, "01-login-error");
      await context.close();
    },
  );

  const patient = await session("patient2.demo@amroniya.local");
  const doctor = await session("pediatrics.demo@amroniya.local");
  const admin = await session("admin@amroniya.local");
  await shot(patient, "02-patient-home");
  await shot(doctor, "03-doctor-home");
  await shot(admin, "04-admin-home");

  await step("Each role sees its own dashboard and navigation", async () => {
    assert.ok(await patient.getByRole("tab", { name: "الأطباء" }).count());
    assert.equal(
      await patient.getByRole("tab", { name: "المستخدمون" }).count(),
      0,
    );
    assert.ok(
      await doctor.getByRole("tab", { name: "الدوام والإجازات" }).count(),
    );
    assert.match(await body(doctor), /طلبات بانتظار موافقتك/);
    assert.ok(await admin.getByRole("tab", { name: "المستخدمون" }).count());
    assert.match(await body(admin), /إجراءات سريعة/);
  });

  await step("Patient books the next free time of a doctor", async () => {
    await tab(patient, "الأطباء");
    await patient.getByPlaceholder("بحث بالاسم أو الاختصاص").fill("هالة");
    await patient.getByRole("button", { name: "عرض" }).first().click();
    await patient.waitForTimeout(800);
    await shot(patient, "05-patient-doctor-profile");
    await patient
      .getByText("أقرب وقت متاح", { exact: true })
      .locator("xpath=following::*[@role='button'][1]")
      .click();
    await patient.waitForTimeout(2500);
    assert.match(await body(patient), /بانتظار التأكيد/);
    assert.match(await body(patient), /بانتظار موافقة الطبيب/);
    await shot(patient, "06-patient-pending");
  });

  await step("Doctor sees the request and accepts it", async () => {
    await tab(doctor, "المواعيد");
    await tab(doctor, "لوحة المتابعة");
    assert.match(await body(doctor), /مريضة تجريبية ثانية/);
    await doctor.getByRole("button", { name: "قبول الطلب" }).first().click();
    await doctor.waitForTimeout(2500);
    await tab(doctor, "المواعيد");
    assert.match(await body(doctor), /مؤكد/);
    await shot(doctor, "07-doctor-accepted");
  });

  await step("Patient sees the confirmed status and message", async () => {
    await tab(patient, "لوحة المتابعة");
    await tab(patient, "المواعيد");
    assert.match(await body(patient), /تم تأكيد الموعد/);
    await shot(patient, "08-patient-confirmed");
  });

  await step("Patient reschedules; status returns to pending", async () => {
    await patient.getByRole("button", { name: "تغيير الموعد" }).first().click();
    await patient.waitForTimeout(1500);
    assert.match(await body(patient), /اختر وقتًا جديدًا/);
    await shot(patient, "09-patient-reschedule");
    await patient
      .getByText("اختر وقتًا جديدًا", { exact: false })
      .locator("xpath=following::*[@role='button'][1]")
      .click();
    await patient.waitForTimeout(2500);
    assert.match(await body(patient), /أعيدت جدولته/);
    assert.match(await body(patient), /بانتظار التأكيد/);
  });

  await step("Doctor rejects the rescheduled request", async () => {
    await tab(doctor, "لوحة المتابعة");
    await doctor.getByRole("button", { name: "رفض الطلب" }).first().click();
    await doctor.waitForTimeout(2500);
    assert.match(await body(doctor), /لا توجد طلبات جديدة/);
  });

  await step("Patient sees the rejection and its explanation", async () => {
    await tab(patient, "لوحة المتابعة");
    await tab(patient, "المواعيد");
    assert.match(await body(patient), /مرفوض/);
    assert.match(await body(patient), /اعتذر الطبيب/);
    await shot(patient, "10-patient-rejected");
  });

  await step("Patient receives notifications for each change", async () => {
    await patient.getByRole("button", { name: "الإشعارات" }).click();
    await patient.waitForTimeout(1500);
    const text = await body(patient);
    assert.match(text, /أكد الطبيب موعدك/);
    assert.match(text, /رفض الطبيب طلب الموعد/);
    await shot(patient, "11-patient-notifications");
  });

  await step("Admin sees the same statuses and can filter them", async () => {
    await tab(admin, "المواعيد");
    const all = await body(admin);
    assert.match(all, /مريضة تجريبية ثانية/);
    await admin.getByRole("button", { name: /^مرفوض · / }).click();
    await admin.waitForTimeout(500);
    assert.match(await body(admin), /اعتذر الطبيب/);
    await shot(admin, "12-admin-filter-rejected");
  });

  await step("Admin accepts a pending booking of another doctor", async () => {
    await admin.getByRole("button", { name: /^بانتظار التأكيد · / }).click();
    await admin.waitForTimeout(500);
    const accept = admin.getByRole("button", { name: "قبول الطلب" });
    if (await accept.count()) {
      await accept.first().click();
      await admin.waitForTimeout(2500);
    }
    await admin.getByRole("button", { name: /^مؤكد · / }).click();
    await admin.waitForTimeout(500);
    assert.match(await body(admin), /تم تأكيد الموعد/);
    await shot(admin, "13-admin-confirmed");
  });

  await step(
    "Admin user management and doctor schedule screens load",
    async () => {
      await tab(admin, "المستخدمون");
      assert.match(await body(admin), /doctor\.demo@amroniya\.local/);
      await shot(admin, "14-admin-users");
      await tab(doctor, "الدوام والإجازات");
      await shot(doctor, "15-doctor-schedule");
    },
  );

  await step("No uncaught page errors", async () => {
    assert.deepEqual(errors, [], errors.join(" ; "));
  });
} finally {
  await browser.close();
  const failed = results.filter((r) => r[0] === "FAIL").length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  fs.writeFileSync(
    "docs/evidence/e2e-workflow.txt",
    results.map((r) => r.join(" | ")).join("\n") +
      `\n${results.length - failed} passed, ${failed} failed\n`,
  );
  process.exitCode = failed ? 1 : 0;
}
