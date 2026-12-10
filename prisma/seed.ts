import { PrismaClient } from "@prisma/client";
import { newPasswordSchema } from "../src/lib/auth-validation";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();

// Demo accounts with example.test-style addresses only.
const users = [
    { name: "Alice Admin", username: "alice", email: "alice@ajaia.test" },
    { name: "Bob Builder", username: "bob", email: "bob@ajaia.test" },
    { name: "Carol Critic", username: "carol", email: "carol@ajaia.test" },
];

/**
 * No password is hard-coded. Set SEED_USER_PASSWORD (it must meet the password rules) to give the
 * demo accounts a password; otherwise they are created without one and can be claimed with
 * "Forgot password", or you can simply sign up.
 */
async function main() {
    const raw = process.env.SEED_USER_PASSWORD;
    let passwordHash: string | undefined;
    if (raw) {
        const parsed = newPasswordSchema.safeParse(raw);
        if (!parsed.success) throw new Error(`SEED_USER_PASSWORD is too weak: ${parsed.error.issues[0].message}`);
        passwordHash = await hashPassword(raw);
    }
    for (const u of users) {
        await prisma.user.upsert({
            where: { email: u.email },
            update: passwordHash ? { passwordHash } : {},
            create: { ...u, passwordHash },
        });
    }
    console.log(`Seeded ${users.length} users${passwordHash ? " with SEED_USER_PASSWORD" : " without passwords (set SEED_USER_PASSWORD to add one)"}`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
