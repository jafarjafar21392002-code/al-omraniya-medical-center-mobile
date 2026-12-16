-- V6: doctor/admin appointment statuses and rescheduling support.
-- 'confirmed' and 'no_show' join the existing statuses. Existing rows are unchanged.
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_status_check CHECK(status IN ('booked','confirmed','completed','cancelled','no_show'));
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reschedule_count int NOT NULL DEFAULT 0 CHECK(reschedule_count >= 0);
