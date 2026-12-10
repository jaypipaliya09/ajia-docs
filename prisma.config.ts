
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  engine: "classic",
  datasource: {
    // CLI (migrate/seed) prefers a direct connection when one is provided: Neon's pooled URL
    // is fine for the app at runtime, but migrations should bypass the pooler.
    url: process.env.DATABASE_URL_UNPOOLED || env("DATABASE_URL"),
  },
});
