import { GovDashboardClient } from "./gov-dashboard-client";

export const metadata = { title: "Dashboard Anggaran Pemerintah" };

export default function GovDashboardPage() {
  return (
    <div className="p-6">
      <GovDashboardClient />
    </div>
  );
}
