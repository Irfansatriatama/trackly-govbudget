import { redirect } from "next/navigation";

/** Clients, assets, settings — admin & PM. */
export function assertManagementRouteAccess(role: string | undefined) {
  if (role !== "admin" && role !== "pm") {
    redirect("/dashboard");
  }
}

export function canAccessManagementFeatures(role: string) {
  return role === "admin" || role === "pm";
}

/** Anggota tim (halaman /members) — hanya admin. */
export function assertGlobalMembersPageAccess(role: string | undefined) {
  if (role !== "admin") {
    redirect("/dashboard");
  }
}
