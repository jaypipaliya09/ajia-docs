import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCardSkeleton, AuthShell, linkClass } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { getCurrentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/auth-validation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthShell
      title="Create your account"
      description="Write, format and share documents with your team."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className={linkClass}>
            Sign in
          </Link>
        </>
      }
    >
      <Suspense fallback={<AuthCardSkeleton />}>
        <Signup searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function Signup({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNextPath((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  return <SignupForm next={next} />;
}
