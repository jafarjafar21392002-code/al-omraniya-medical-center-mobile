ALTER TABLE users ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text;
CREATE TABLE IF NOT EXISTS departments(id serial PRIMARY KEY,center_id int NOT NULL REFERENCES centers,name text NOT NULL,UNIQUE(center_id,name));
CREATE TABLE IF NOT EXISTS clinical_details(record_id int PRIMARY KEY REFERENCES records, diagnosis text NOT NULL DEFAULT '', prescription text NOT NULL DEFAULT '', vitals text NOT NULL DEFAULT '', follow_up text NOT NULL DEFAULT '', report text NOT NULL DEFAULT '', published boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS notifications(id serial PRIMARY KEY,center_id int NOT NULL,user_id int NOT NULL,message text NOT NULL,created_at timestamptz DEFAULT now(),FOREIGN KEY(center_id,user_id) REFERENCES users(center_id,id));
CREATE TABLE IF NOT EXISTS center_settings(center_id int PRIMARY KEY REFERENCES centers,phone text NOT NULL DEFAULT '',address text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS clinical_access_grants(center_id int NOT NULL,doctor_id int NOT NULL,patient_id int NOT NULL,expires_at timestamptz NOT NULL,PRIMARY KEY(center_id,doctor_id,patient_id),FOREIGN KEY(center_id,doctor_id) REFERENCES users(center_id,id),FOREIGN KEY(center_id,patient_id) REFERENCES users(center_id,id));
