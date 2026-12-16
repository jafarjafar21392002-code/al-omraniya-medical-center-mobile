#!/usr/bin/env node
// Starts the academic demonstration backend on this computer:
//   1. builds the API and the website (first run only, or with --build),
//   2. applies database migrations and creates the center + administrator,
//   3. loads fictional demo accounts, doctors and appointment slots,
//   4. serves the API and website on http://<this computer>:4000.
//
// Requirements: Node.js 22+ and a running PostgreSQL (16 or 17) server.
// Database connection comes from environment variables (defaults shown):
//   DB_HOST=localhost DB_PORT=5432 DB_USER=postgres DB_PASSWORD= DB_NAME=amroniya_demo
// The database must exist: createdb amroniya_demo
//
// This is for demonstration with fictional data only. It runs the API in
// development mode over plain HTTP on the local network. Do not use it for
// real patient data.
import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "AcademicDemo2026!";
const state = path.join(root, ".demo");
mkdirSync(state, { recursive: true });
const secretFile = path.join(state, "jwt-secret");
if (!existsSync(secretFile))
  writeFileSync(secretFile, randomBytes(48).toString("hex"), { mode: 0o600 });

const env = {
  ...process.env,
  NODE_ENV: "development",
  HOST: process.env.HOST || "0.0.0.0",
  PORT: process.env.PORT || "4000",
  DB_HOST: process.env.DB_HOST || "localhost",
  DB_PORT: process.env.DB_PORT || "5432",
  DB_USER: process.env.DB_USER || "postgres",
  DB_PASSWORD: process.env.DB_PASSWORD || "",
  DB_NAME: process.env.DB_NAME || "amroniya_demo",
  DB_SSL: "disable",
  JWT_SECRET: readFileSync(secretFile, "utf8").trim(),
  ADMIN_PASSWORD: DEMO_PASSWORD,
  DEMO_PASSWORD,
  TRUST_PROXY: "0",
  // Lets the Expo web preview (port 8081) call the API during development.
  CORS_ORIGINS:
    process.env.CORS_ORIGINS || "http://localhost:8081,http://localhost:5173",
};
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
function run(cmd, args, cwd = root) {
  const r = spawnSync(cmd, args, {
    cwd,
    env,
    stdio: "inherit",
    // Windows can only start npm.cmd through a shell (Node >= 18.20.2). Node
    // itself runs without one, so a path such as C:\Program Files\nodejs\node.exe
    // is not split at the space. The npm arguments are fixed and contain no spaces.
    shell: process.platform === "win32" && cmd === npm,
  });
  if (r.error) console.error(r.error.message);
  if (r.status !== 0) {
    console.error(`\nFailed: ${cmd} ${args.join(" ")}`);
    process.exit(r.status || 1);
  }
}
const rebuild = process.argv.includes("--build");
for (const dir of ["backend", "web"])
  if (!existsSync(path.join(root, dir, "node_modules")))
    run(npm, ["ci", "--no-audit", "--no-fund"], path.join(root, dir));
if (
  rebuild ||
  !existsSync(path.join(root, "backend/dist/server.js")) ||
  !existsSync(path.join(root, "web/dist/index.html"))
) {
  run(npm, ["run", "build"], path.join(root, "backend"));
  run(npm, ["run", "build"], path.join(root, "web"));
}
console.log("\n> Preparing database " + env.DB_NAME + " on " + env.DB_HOST);
run(process.execPath, ["backend/dist/setup.js"]);
run(process.execPath, ["backend/dist/seed-demo.js"]);

const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a && a.family === "IPv4" && !a.internal)
  .map((a) => a.address);
const port = env.PORT;
console.log(`
==============================================================
 Al Amroniya Medical Center — ACADEMIC DEMO (fictional data)
==============================================================
 Website on this computer:  http://localhost:${port}
 Android app server address (same Wi-Fi):
${(addresses.length ? addresses : ["<this computer's IP>"]).map((a) => `   http://${a}:${port}`).join("\n")}
 Android emulator on this computer:  http://10.0.2.2:${port}

 Demo accounts (password for all: ${DEMO_PASSWORD})
   Administrator  admin@amroniya.local
   Doctor         doctor.demo@amroniya.local  (also cardio., pediatrics., derm.demo@amroniya.local)
   Patient        patient.demo@amroniya.local (also patient2.demo@amroniya.local)
 Press Ctrl+C to stop.
==============================================================
`);
const server = spawn(process.execPath, ["backend/dist/server.js"], {
  cwd: root,
  env,
  stdio: "inherit",
});
for (const sig of ["SIGINT", "SIGTERM"])
  process.on(sig, () => server.kill(sig));
server.on("exit", (code) => process.exit(code ?? 0));
