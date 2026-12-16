import pool from "./config/database";
import { notify, transaction } from "./core";
export async function reminders() {
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(720042)");
    const rows = (
      await c.query(
        "SELECT a.id,a.center_id,a.patient_id FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.status IN ('booked','confirmed') AND s.starts_at>now() AND s.starts_at<now()+interval '24 hours' AND NOT EXISTS(SELECT 1 FROM sent_reminders n WHERE n.appointment_id=a.id AND n.kind='appointment')",
      )
    ).rows;
    for (const a of rows) {
      await notify(c, a.center_id, a.patient_id, "appointment_reminder");
      await c.query("INSERT INTO sent_reminders VALUES($1,'appointment')", [
        a.id,
      ]);
    }
    const follow = (
      await c.query(
        "SELECT v.appointment_id,v.center_id,v.patient_id FROM medical_visits v WHERE v.follow_up_date=current_date AND NOT EXISTS(SELECT 1 FROM sent_reminders n WHERE n.appointment_id=v.appointment_id AND n.kind='follow_up')",
      )
    ).rows;
    for (const a of follow) {
      await notify(c, a.center_id, a.patient_id, "follow_up_reminder");
      await c.query("INSERT INTO sent_reminders VALUES($1,'follow_up')", [
        a.appointment_id,
      ]);
    }
    return rows.length + follow.length;
  });
}
if (require.main === module)
  reminders()
    .then((n) => console.log(n + " reminders sent"))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
