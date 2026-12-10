"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createDocument } from "@/lib/documents";

export async function createDocAction() {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const doc = await createDocument(user.id);
    redirect(`/docs/${doc.id}`);
}