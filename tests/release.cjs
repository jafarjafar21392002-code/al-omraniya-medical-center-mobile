const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const {
  serverAddress,
  checkServer,
  configuredServer,
} = require("../mobile/src/lib/server.ts");
const { databaseTLS } = require("../backend/dist/config/database");
const { createApp } = require("../backend/dist/app");

test("Android accepts HTTPS origin or canonical API without duplicated prefix", () => {
  assert.equal(
    serverAddress(" https://CLINIC.example.org:8443/ "),
    "https://clinic.example.org:8443/api/v1",
  );
  assert.equal(
    serverAddress("https://clinic.example.org/api/v1/"),
    "https://clinic.example.org/api/v1",
  );
  assert.equal(configuredServer("http://192.168.1.100:4000/api/v1"), "");
  assert.equal(
    serverAddress("http://10.0.2.2:4000", true),
    "http://10.0.2.2:4000/api/v1",
  );
});
test("Android rejects HTTP in release, userinfo, malformed host, unexpected path or query", () => {
  for (const bad of [
    "http://localhost:4000",
    "https://user:pass@clinic.test",
    "https://bad..test",
    "https://host:65536",
    "https://clinic.test/other",
    "https://clinic.test?token=x",
    "https://clinic.test/#x",
    "file:///tmp/other",
    "https://192.168.0.256",
    "https://host\\@attacker.test",
  ])
    assert.throws(() => serverAddress(bad), /invalid_server/);
});
test("Server switching probes only the health URL without a bearer token, rejecting redirects and unavailable databases", async (t) => {
  let result = {
    ok: true,
    json: async () => ({ status: "success", database: "connected" }),
  };
  const get = t.mock.method(globalThis, "fetch", async () => result);
  assert.equal(
    await checkServer("https://clinic.example"),
    "https://clinic.example/api/v1",
  );
  const [url, opts] = get.mock.calls[0].arguments;
  assert.equal(url, "https://clinic.example/api/v1/health");
  assert.equal(opts.credentials, "omit");
  assert.equal(opts.headers, undefined);
  result.redirected = true;
  await assert.rejects(checkServer("https://clinic.example"), /network_error/);
  result = {
    ok: true,
    json: async () => ({ status: "success", database: "unavailable" }),
  };
  await assert.rejects(checkServer("https://clinic.example"), /network_error/);
});
test("Managed PostgreSQL TLS verifies the host and CA and rejects unsafe modes", () => {
  assert.deepEqual(databaseTLS("verify-full", "a\\nb"), {
    rejectUnauthorized: true,
    ca: "a\nb",
  });
  assert.throws(() => databaseTLS("no-verify"));
  assert.equal(databaseTLS("disable"), false);
});
test("Production rejects plain HTTP and ignores a spoofed proxy header unless explicitly configured", async () => {
  process.env.NODE_ENV = "production";
  process.env.JWT_SECRET = randomUUID();
  for (const proxy of ["0", "1"]) {
    process.env.TRUST_PROXY = proxy;
    const srv = createApp().listen(0, "127.0.0.1");
    await new Promise((resolve) => srv.once("listening", resolve));
    const base = "http://127.0.0.1:" + srv.address().port;
    try {
      assert.equal((await fetch(base + "/api/v1/profile")).status, 426);
      const response = await fetch(base + "/api/v1/profile", {
        headers: { "X-Forwarded-Proto": "https" },
      });
      assert.equal(response.status, proxy === "1" ? 401 : 426);
      if (proxy === "1")
        assert.equal(response.headers.get("cache-control"), "no-store");
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  }
});
test("Academic demo build accepts HTTP only for private-network backends", () => {
  assert.equal(
    serverAddress("http://192.168.1.10:4000", false, true),
    "http://192.168.1.10:4000/api/v1",
  );
  assert.equal(
    serverAddress("http://10.0.2.2:4000", false, true),
    "http://10.0.2.2:4000/api/v1",
  );
  for (const bad of [
    "http://clinic.example.org",
    "http://8.8.8.8:4000",
    "http://192.168.1.10.evil.example",
  ])
    assert.throws(() => serverAddress(bad, false, true), /invalid_server/);
  assert.equal(configuredServer("http://192.168.1.10:4000"), "");
});
