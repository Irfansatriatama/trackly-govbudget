import { Suspense } from "react";
import { BoardPageClient } from "./board-page-client";
import { Skeleton } from "@/components/ui/skeleton";

export default function BoardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-[420px] w-full rounded-lg" />
        </div>
      }
    >
      <BoardPageClient />
    </Suspense>
  );
}
