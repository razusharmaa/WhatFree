// Role hierarchy. Higher level includes everything below it.
export type Role = "agent" | "editor" | "admin";

export const ROLE_LEVEL: Record<Role, number> = { agent: 1, editor: 2, admin: 3 };

export const ROLE_LABEL: Record<Role, string> = {
  agent: "Agent — chat only",
  editor: "Editor — chat + settings & broadcasts",
  admin: "Admin — full access + manage users",
};

export function hasRole(role: Role | undefined, min: Role): boolean {
  return !!role && ROLE_LEVEL[role] >= ROLE_LEVEL[min];
}
