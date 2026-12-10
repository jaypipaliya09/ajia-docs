"use server";

import { redirect } from "next/navigation";
import { endSession } from "@/lib/auth";

/** Signs out: deletes the server-side session and clears the cookie. */
export async function logout() {
  await endSession();
  redirect("/login");
}
