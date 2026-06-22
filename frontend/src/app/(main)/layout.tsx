import { redirect } from "next/navigation";
import { MainLayoutShell } from "@/components/features/users/main-layout-shell";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { MobileNav } from "@/components/layout/MobileNav";
import { CombinedReminderHost } from "@/components/features/reminder/combined-reminder-host";
import { getServerSession } from "@/lib/server-session";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session } = await getServerSession();
  if (!session?.user) {
    redirect("/login");
  }
  const user = session.user as {
    name?: string;
    role?: string;
    image?: string | null;
  };
  const role = user.role || "developer";
  const userName = user.name || "User";
  const userImage = user.image ?? null;

  return (
    <MainLayoutShell>
      <div className="flex h-full min-h-0 flex-1 overflow-hidden">
        <Sidebar role={role} />
        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden pb-16 md:pb-0">
          <Topbar userName={userName} userImage={userImage} />
          <main className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4 md:p-6">
            {children}
          </main>
        </div>
        <MobileNav role={role} />
      </div>
      <CombinedReminderHost />
    </MainLayoutShell>
  );
}
