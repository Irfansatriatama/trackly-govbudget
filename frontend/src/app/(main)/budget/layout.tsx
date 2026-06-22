import { BudgetApprovalReminderHost } from "@/components/features/budget/budget-approval-reminder-host";

export default function BudgetLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <BudgetApprovalReminderHost />
    </>
  );
}
