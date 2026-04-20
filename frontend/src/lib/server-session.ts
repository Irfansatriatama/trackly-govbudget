import { headers } from "next/headers";
import { authClient } from "./auth-client";

export async function getServerSession() {
  const h = await headers();
  return authClient.getSession({
    fetchOptions: { headers: h },
  });
}
