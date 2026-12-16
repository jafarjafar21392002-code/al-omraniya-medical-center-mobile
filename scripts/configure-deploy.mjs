import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const host = process.argv[2]?.toLowerCase();
if (
  !host ||
  !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)
)
  throw Error("Provide your public DNS hostname without scheme or path");
const secret = () => randomBytes(36).toString("hex");
writeFileSync(
  new URL("../.env", import.meta.url),
  `DOMAIN=${host}
DB_NAME=al_amroniya_db
DB_USER=amroniya
DB_PASSWORD=${secret()}
POSTGRES_PASSWORD=${secret()}
JWT_SECRET=${secret()}
`,
  { mode: 0o600, flag: "wx" },
);
console.log("Created private .env. Keep a secure backup.");
