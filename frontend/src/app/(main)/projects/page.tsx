import { Suspense } from "react";
import { serverFetch } from "@/lib/api/server-fetch";
import {
  ProjectsPageClient,
  type ProjectCard,
} from "./projects-client";
import { Skeleton } from "@/components/ui/skeleton";

export default async function ProjectsPage() {
  const list = await serverFetch<ProjectCard[]>("/api/projects");
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <ProjectsPageClient initialProjects={list} />
    </Suspense>
  );
}
