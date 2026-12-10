import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCardSkeleton, AuthShell, linkClass } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/password-reset-forms";
import { getCurrentUser } from "@/lib/auth";

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      description="Enter the email you signed up with and we'll send you a link to choose a new password."
      footer={
        <>
          Remembered it?{" "}
          <Link href="/login" className={linkClass}>
            Back to sign in
          </Link>
        </>
      }
    >
      <Suspense fallback={<AuthCardSkeleton />}>
        <Forgot />
      </Suspense>
    </AuthShell>
  );
}

async function Forgot() {
  if (await getCurrentUser()) redirect("/");
  return <ForgotPasswordForm />;
}
