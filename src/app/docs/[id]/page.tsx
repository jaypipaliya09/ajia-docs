import { parsePageSettings } from "@/lib/page-settings";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadDocWithAccess } from "@/lib/documents";
import { HttpError } from "@/lib/http";
import { ThemeToggle } from "@/components/theme-toggle";
import { DocumentEditor } from "@/components/document-editor";

export default function DocPage({ params }: PageProps<"/docs/[id]">) {
  return (
    <Suspense fallback={<DocSkeleton />}>
      <DocContent params={params} />
    </Suspense>
  );
}

function DocSkeleton() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-neutral-200 bg-white/80 dark:border-neutral-800/80 dark:bg-[#111114]/80">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <span className="text-sm text-neutral-500 dark:text-neutral-400">← All documents</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-6 py-10">
        <div className="h-8 w-64 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="mt-6 h-96 animate-pulse rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]" />
      </main>
    </div>
  );
}

/** Loads the doc and maps access errors to a result value, so no JSX is built inside try/catch. */
async function loadForPage(id: string, userId: string) {
  try {
    return { ok: true as const, ...(await loadDocWithAccess(id, userId)) };
  } catch (e) {
    if (e instanceof HttpError && (e.status === 404 || e.status === 403)) {
      return { ok: false as const, status: e.status };
    }
    throw e;
  }
}

async function DocContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/docs/${id}`)}`);

  const result = await loadForPage(id, user.id);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return <NoAccess />;
  }

  const { doc, access } = result;
  const users =
    access === "owner"
      ? await prisma.user.findMany({
          where: { id: { not: user.id } },
          orderBy: { name: "asc" },
          select: { id: true, name: true, email: true },
        })
      : [];

  return (
    <DocumentEditor
      doc={{
        id: doc.id,
        title: doc.title,
        content: doc.content,
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
        pageSettings: parsePageSettings(doc.pageSettings),
        owner: doc.owner,
        shares: doc.shares.map((s) => ({ role: s.role, user: s.user })),
      }}
      access={access}
      shareableUsers={users}
    />
  );
}

function NoAccess() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-neutral-200 bg-white/80 dark:border-neutral-800/80 dark:bg-[#111114]/80">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Link
            href="/"
            className="text-sm font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
          >
            ← All documents
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <div className="w-full rounded-xl border border-neutral-200 bg-white p-8 dark:border-neutral-800 dark:bg-[#141417]">
          <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">No access</h1>
          <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">
            Ask the document owner to share this document with you.
          </p>
          <Link
            href="/"
            className="btn btn-primary mt-6"
          >
            Back to my documents
          </Link>
        </div>
      </main>
    </div>
  );
}
