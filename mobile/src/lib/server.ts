// The server is a user-selected trust boundary. Never send a token while probing it.
export function serverAddress(input: string, development = false) {
  const match =
    /^(https?):\/\/([a-z0-9.-]+)(?::([0-9]{1,5}))?(?:\/api\/v1)?\/?$/i.exec(
      input.trim(),
    );
  if (!match) throw Error("invalid_server");
  const [, scheme, hostname, port] = match;
  const host = hostname.toLowerCase();
  const local =
    /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(
      host,
    );
  if (
    (scheme.toLowerCase() !== "https" && !(development && local)) ||
    host.length > 253 ||
    host
      .split(".")
      .some((part) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) ||
    (port && (!Number(port) || Number(port) > 65535)) ||
    (/^[\d.]+$/.test(host) &&
      (host.split(".").length !== 4 ||
        host
          .split(".")
          .some((n) => Number(n) > 255 || String(Number(n)) !== n)))
  )
    throw Error("invalid_server");
  return (
    scheme.toLowerCase() + "://" + host + (port ? ":" + port : "") + "/api/v1"
  );
}

export function configuredServer(input: string, development = false) {
  try {
    return serverAddress(input, development);
  } catch {
    return "";
  }
}

export async function checkServer(input: string, development = false) {
  const address = serverAddress(input, development);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(address + "/health", {
      signal: controller.signal,
      credentials: "omit",
      redirect: "error",
    });
    if (
      !res.ok ||
      res.redirected ||
      (res.url && res.url !== address + "/health")
    )
      throw Error();
    const health = await res.json();
    if (health.status !== "success" || health.database !== "connected")
      throw Error();
    return address;
  } catch {
    throw Error("network_error");
  } finally {
    clearTimeout(timer);
  }
}
