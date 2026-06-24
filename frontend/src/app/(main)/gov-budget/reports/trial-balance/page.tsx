import { TrialBalanceClient } from "./trial-balance-client";

export const metadata = { title: "Neraca Saldo (Trial Balance)" };

export default function TrialBalancePage() {
  return (
    <div className="p-6">
      <TrialBalanceClient />
    </div>
  );
}
