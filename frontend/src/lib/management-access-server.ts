import { redirect } from "next/navigation";

/** Clients, members, assets, settings — admin & PM only. */
export function assertManagementRouteAccess(role: string | undefined) {
  if (role !== "admin" && role !== "pm") {
    redirect("/dashboard");
  }
}

export function canAccessManagementFeatures(role: string) {
  return role === "admin" || role === "pm";
}
