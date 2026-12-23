/** The single source of truth for who may do what. The API enforces it; the UI only reads it to hide controls. */
export const ROLES = ["admin", "billing", "support", "analyst"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  "customers:read": ["admin", "billing", "support", "analyst"],
  "customers:write": ["admin", "billing", "support"],
  "plans:read": ["admin", "billing", "support", "analyst"],
  "plans:write": ["admin"],
  "subscriptions:write": ["admin", "billing"],
  "usage:read": ["admin", "billing", "support", "analyst"],
  "usage:write": ["admin", "support"],
  "invoices:read": ["admin", "billing", "support", "analyst"],
  "invoices:write": ["admin", "billing"],
  "billing:run": ["admin", "billing"],
  "analytics:read": ["admin", "billing", "analyst"],
  "exports:read": ["admin", "billing", "analyst"],
  "audit:read": ["admin"],
  "users:manage": ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  billing: "Billing manager",
  support: "Support agent",
  analyst: "Analyst",
};
export const ROLE_SUMMARY: Record<Role, string> = {
  admin: "Everything, including plans, team members and the audit log",
  billing: "Subscriptions, invoices, billing runs and analytics",
  support: "Customer details and usage records. No analytics",
  analyst: "Read-only access, analytics and exports",
};
