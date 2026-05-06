import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-session";
import { serverFetch } from "@/lib/api/server-fetch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DashboardExperience,
  type DashboardExperienceData,
} from "./dashboard-experience";
import { Suspense } from "react";

async function DashboardBody() {
  const { data: session } = await getServerSession();
  if (!session?.user) {
    redirect("/login");
  }
  const data = await serverFetch<DashboardExperienceData>(
    "/api/reports/dashboard",
  );
  const userName =
    (session?.user as { name?: string } | undefined)?.name ?? "";
  return <DashboardExperience userName={userName} data={data} />;
}

function DashboardFallback() {
  return (
    <div className="space-y-8">
      <Skeleton className="h-40 rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

export default async function DashboardPage() {
  return (
    <div className="space-y-2">
      <h2 className="sr-only">Dashboard</h2>
      <Suspense fallback={<DashboardFallback />}>
        <DashboardBody />
      </Suspense>
    </div>
  );
}
