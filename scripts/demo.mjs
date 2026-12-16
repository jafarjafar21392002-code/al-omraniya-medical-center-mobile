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
// The database is created if it does not exist; an existing one is never
// dropped or reset. If PostgreSQL asks for a password and DB_PASSWORD is not
// set, the script asks for it (hidden) and keeps it only in memory.
//
// This is for demonstration with fictional data only. It runs the API in
// development mode over plain HTTP on the local network. Do not use it for
// real patient data.
import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { createRequire } from "node:module";
import { createSocket } from "node:dgram";
import readline from "node:readline";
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
// Hidden password prompt for an interactive console.
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    rl._writeToOutput = (text) => {
      if (text.includes(question)) process.stdout.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}
// Connects to the server's "postgres" database, asks for the password when
// needed, and creates the demo database only if it is missing.
async function ensureDatabase() {
  const { Client } = createRequire(path.join(root, "backend", "package.json"))(
    "pg",
  );
  for (let attempt = 0; ; attempt++) {
    const client = new Client({
      host: env.DB_HOST,
      port: Number(env.DB_PORT),
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database: "postgres",
      connectionTimeoutMillis: 5000,
    });
    try {
      await client.connect();
      const exists = await client.query(
        "SELECT 1 FROM pg_database WHERE datname=$1",
        [env.DB_NAME],
      );
      if (exists.rowCount)
        console.log(`Database ${env.DB_NAME} exists; keeping its data.`);
      else {
        await client.query(
          `CREATE DATABASE "${env.DB_NAME.replace(/"/g, '""')}"`,
        );
        console.log(`Created database ${env.DB_NAME}.`);
      }
      await client.end();
      return;
    } catch (error) {
      await client.end().catch(() => {});
      const auth =
        ["28P01", "28000"].includes(error.code) ||
        /password|SASL|authentication/i.test(error.message);
      if (auth && process.stdin.isTTY && attempt < 3) {
        if (attempt)
          console.error("PostgreSQL rejected the password. Try again.");
        env.DB_PASSWORD = await askHidden(
          `PostgreSQL password for user "${env.DB_USER}" (input hidden): `,
        );
        continue;
      }
      console.error(
        `\nCannot connect to PostgreSQL at ${env.DB_HOST}:${env.DB_PORT} as "${env.DB_USER}": ${error.message}`,
      );
      if (error.code === "ECONNREFUSED")
        console.error(
          "Is PostgreSQL installed and its Windows service (postgresql-x64-NN) running?",
        );
      if (auth)
        console.error(
          "Check the password chosen when PostgreSQL was installed.",
        );
      process.exit(1);
    }
  }
}
console.log("\n> Checking PostgreSQL at " + env.DB_HOST + ":" + env.DB_PORT);
await ensureDatabase();
console.log("\n> Preparing database " + env.DB_NAME + " on " + env.DB_HOST);
run(process.execPath, ["backend/dist/setup.js"]);
run(process.execPath, ["backend/dist/seed-demo.js"]);

// The address of the interface that holds the default route is the one a phone
// on the same Wi-Fi can usually reach. A UDP "connect" sends no packets.
const primary = await new Promise((resolve) => {
  const socket = createSocket("udp4");
  socket.on("error", () => resolve(null));
  try {
    socket.connect(53, "192.0.2.1", () => {
      try {
        resolve(socket.address().address);
      } catch {
        resolve(null);
      }
      socket.close();
    });
  } catch {
    resolve(null);
  }
  setTimeout(() => resolve(null), 1000).unref();
});
const virtual =
  /virtualbox|vmware|vethernet|hyper-v|wsl|docker|loopback|bluetooth|tailscale|zerotier|vpn|tap|tun/i;
const all = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
  (list || [])
    .filter(
      (a) =>
        a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."),
    )
    .map((a) => ({ name, address: a.address })),
);
const ranked = [
  ...all.filter((a) => a.address === primary),
  ...all.filter((a) => a.address !== primary && !virtual.test(a.name)),
  ...all.filter((a) => a.address !== primary && virtual.test(a.name)),
];
const addresses = ranked.map(
  (a, i) =>
    `${a.address}   (${a.name}${i === 0 && a.address === primary ? ", recommended" : ""})`,
);
const port = env.PORT;
console.log(`
==============================================================
 Al Amroniya Medical Center — ACADEMIC DEMO (fictional data)
==============================================================
 Website on this computer:  http://localhost:${port}
 Android app server address (same Wi-Fi):
${(addresses.length ? addresses : ["<this computer's IP: run ipconfig, use the Wi-Fi IPv4 Address>"]).map((a) => `   http://${a.replace(/^(\S+)/, `$1:${port}`)}`).join("\n")}
 If the phone cannot connect: same Wi-Fi, phone VPN off, and allow Node.js
 on "Private" networks in Windows Firewall (see PROFESSOR_DEMO_GUIDE.md).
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
