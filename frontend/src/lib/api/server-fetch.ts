import { cookies, headers } from "next/headers";

/**
 * Server-side fetch to the app’s own `/api/*` routes (rewritten to Nest).
 * Uses the incoming request Host so SSR works when Next runs on a non-default port
 * or behind a reverse proxy — `NEXT_PUBLIC_APP_URL` alone is easy to mismatch locally.
 */
export async function serverFetch<T>(path: string): Promise<T> {
  const jar = await cookies();
  const cookieHeader = jar
    .getAll()
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join("; ");

  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") ?? "http";
  const base =
    host != null && host.length > 0
      ? `${proto}://${host}`
      : (process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ??
        (process.env.PORT
          ? `http://localhost:${process.env.PORT}`
          : "http://localhost:3000"));

  const res = await fetch(`${base}${path}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`API ${path} ${res.status}`);
  }
  return res.json() as Promise<T>;
}
