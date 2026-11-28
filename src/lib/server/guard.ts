import "server-only";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/server/auth";
import { ApiError } from "@/lib/server/http";
import type { UserRole } from "@/types";

export async function guardRole(roles: UserRole[]) {
  await connection();
  try {
    return await requireRole(roles);
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) redirect("/access-denied");
    redirect("/login");
  }
}
