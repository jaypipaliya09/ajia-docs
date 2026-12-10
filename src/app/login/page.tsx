import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCardSkeleton, AuthShell, linkClass } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/auth-validation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to continue to your documents."
      footer={
        <>
          New to Ajaia Docs?{" "}
          <Link href="/signup" className={linkClass}>
            Create an account
          </Link>
        </>
      }
    >
      <Suspense fallback={<AuthCardSkeleton />}>
        <Login searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function Login({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  if (await getCurrentUser()) redirect(next);
  const notice = params.reset ? "Password updated. Sign in with your new password." : null;
  return <LoginForm next={next} notice={notice} />;
}
