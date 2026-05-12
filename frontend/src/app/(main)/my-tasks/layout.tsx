import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-session";

export default async function MyTasksLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session } = await getServerSession();
  const role =
    (session?.user as { role?: string } | undefined)?.role ?? "";
  if (role === "viewer" || role === "client") {
    redirect("/dashboard");
  }
  return children;
}
