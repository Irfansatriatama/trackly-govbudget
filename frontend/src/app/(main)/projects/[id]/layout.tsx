import { notFound } from "next/navigation";
import { serverFetch } from "@/lib/api/server-fetch";
import { getServerSession } from "@/lib/server-session";
import type { ProjectDetailPayload } from "./project-detail-types";
import { ProjectDetailProvider } from "./project-detail-context";
import { ProjectDetailShell } from "./project-detail-shell";

export default async function ProjectDetailLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let project: ProjectDetailPayload;
  try {
    project = await serverFetch<ProjectDetailPayload>(`/api/projects/${id}`);
  } catch {
    notFound();
  }
  const { data: session } = await getServerSession();
  const userRole =
    (session?.user as { role?: string } | undefined)?.role ?? "";

  return (
    <ProjectDetailProvider project={project} userRole={userRole}>
      <ProjectDetailShell>{children}</ProjectDetailShell>
    </ProjectDetailProvider>
  );
}
