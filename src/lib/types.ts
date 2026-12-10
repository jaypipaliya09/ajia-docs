import type { PageSettings } from "./page-settings";
import type { Role } from "@prisma/client";
import type { AccessLevel } from "./access";

export type UserSummary = { id: string; name: string; email: string };

export type ShareEntry = { role: Role; user: UserSummary };

export type EditorDoc = {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  owner: UserSummary;
  shares: ShareEntry[];
  pageSettings: PageSettings;
};

export type { AccessLevel, Role };
