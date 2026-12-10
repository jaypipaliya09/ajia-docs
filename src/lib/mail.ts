/**
 * Outgoing email. This project has no email provider configured, so messages are written to
 * the server log in development (where the developer can open the link). In production nothing
 * is sent until a provider is wired in here — the reset token is still created and works.
 */
export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  if (process.env.NODE_ENV === "production") {
    console.warn(`[mail] No email provider configured; password reset email to ${to.replace(/^(.).*@/, "$1***@")} was not sent.`);
    return;
  }
  console.info(`[mail] Password reset for ${to}: ${resetUrl}`);
}
