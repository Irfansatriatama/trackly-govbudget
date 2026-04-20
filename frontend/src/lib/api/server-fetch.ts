import { cookies } from "next/headers";

const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export async function serverFetch<T>(path: string): Promise<T> {
  const jar = await cookies();
  const cookie = jar
    .getAll()
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join("; ");
  const res = await fetch(`${base}${path}`, {
    headers: cookie ? { cookie } : {},
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`API ${path} ${res.status}`);
  }
  return res.json() as Promise<T>;
}
