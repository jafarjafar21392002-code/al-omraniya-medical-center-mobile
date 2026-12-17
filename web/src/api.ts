export let session: any = null;
export function setSession(s: any) {
  session = s;
}
export async function api(path: string, body?: unknown) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 15000);
  try {
    const r = await fetch("/api/v1" + path, {
      signal: controller.signal,
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session ? { Authorization: "Bearer " + session.token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.code || d.error || "server_error");
    return d;
  } catch (e) {
    if (
      e instanceof TypeError ||
      (e instanceof Error && e.name === "AbortError")
    )
      throw Error("network_error");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
