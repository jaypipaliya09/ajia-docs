import { Suspense } from "react";
import Link from "next/link";
import { AuthCardSkeleton, AuthShell, linkClass } from "@/components/auth/auth-shell";
import { FormAlert } from "@/components/auth/fields";
import { ResetPasswordForm } from "@/components/auth/password-reset-forms";
import { isResetTokenValid } from "@/lib/accounts";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthShell
      title="Choose a new password"
      description="Pick a strong password you don't use anywhere else."
      footer={
        <Link href="/login" className={linkClass}>
          Back to sign in
        </Link>
      }
    >
      <Suspense fallback={<AuthCardSkeleton />}>
        <Reset searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function Reset({ searchParams }: { searchParams: SearchParams }) {
  const token = (await searchParams).token;
  const valid = typeof token === "string" && token.length >= 20 && token.length <= 200 && (await isResetTokenValid(token));
  if (!valid) {
    return (
      <div className="space-y-4">
        <FormAlert tone="error">This reset link is invalid or has expired. Links work once and last 1 hour.</FormAlert>
        <Link href="/forgot-password" className="btn btn-primary h-10 w-full">
          Request a new link
        </Link>
      </div>
    );
  }
  return <ResetPasswordForm token={token} />;
}
