const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
test("Calendar-only dates remain the selected day across client time zones", () => {
  const source = pathToFileURL(
    path.resolve(__dirname, "../mobile/src/lib/i18n.ts"),
  ).href;
  for (const zone of ["UTC", "America/Los_Angeles", "Asia/Tehran"]) {
    const code = `import {formatDate,translate} from ${JSON.stringify(source)}; if(translate('en','custom_title_1')!=='custom_title_1')throw Error('Unknown label was modified'); console.log(JSON.stringify([formatDate('2026-12-13','en','gregory',false),formatDate('2026-12-13','en','persian',false)]));`;
    const out = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", code],
      { env: { ...process.env, TZ: zone }, encoding: "utf8" },
    );
    assert.equal(out.status, 0, out.stderr);
    const [gregorian, persian] = JSON.parse(out.stdout);
    assert.match(gregorian, /Dec 13, 2026/);
    assert.match(persian, /Azar 22, 1405/);
  }
});
