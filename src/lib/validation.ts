import { z } from "zod";
import { pageSettingsSchema } from "./page-settings";

export const MAX_TITLE = 200;
// HTML incl. embedded images (each image is capped at 500 KB before base64 encoding).
export const MAX_CONTENT = 5_000_000;

export const updateDocSchema = z
    .object({
        title: z.string().trim().min(1, "Title cannot be empty").max(MAX_TITLE).optional(),
        content: z.string().max(MAX_CONTENT, "Document is too large").optional(),
        pageSettings: pageSettingsSchema.optional(),
    })
    .refine((d) => d.title !== undefined || d.content !== undefined || d.pageSettings !== undefined, {
        message: "Nothing to update",
    });

export const shareSchema = z.object({
    userId: z.string().trim().min(1, "Choose a user to share with"),
    role: z.enum(["VIEWER", "EDITOR"]).default("EDITOR"),
});

export function firstIssue(err: z.ZodError) {
    return err.issues[0]?.message ?? "Invalid input";
}