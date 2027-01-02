import type { RoleName } from "./types";

export const ALL_ROLES: { name: RoleName; label: string; level: number }[] = [
  { name: "super_admin", label: "Super Admin", level: 100 },
  { name: "troop_admin", label: "Troop Admin", level: 90 },
  { name: "scoutmaster", label: "Scoutmaster", level: 80 },
  { name: "quartermaster", label: "Quartermaster", level: 70 },
  { name: "committee_member", label: "Committee Member", level: 60 },
  { name: "scout_leader", label: "Scout Leader", level: 40 },
  { name: "parent", label: "Parent", level: 30 },
  { name: "scout", label: "Scout", level: 20 },
  { name: "freshman", label: "Freshman", level: 10 },
];

export const ADMIN_ROLES: RoleName[] = ["super_admin", "troop_admin"];
export const LEADERSHIP_ROLES: RoleName[] = [
  "super_admin",
  "troop_admin",
  "scoutmaster",
  "quartermaster",
];
export const COMMITTEE_AND_UP: RoleName[] = [
  "super_admin",
  "troop_admin",
  "scoutmaster",
  "quartermaster",
  "committee_member",
];

export const ROLE_PERMISSIONS: Record<RoleName, string[]> = {
  super_admin: ["*"],
  troop_admin: ["*"],
  scoutmaster: [
    "inventory.view",
    "inventory.manage",
    "outings.view",
    "outings.manage",
    "borrowing.request",
    "borrowing.manage",
    "wishlist.view",
    "wishlist.manage",
    "wishlist.commit",
    "reports.view",
    "whatsapp.view",
    "whatsapp.manage",
    "assistant.chat",
  ],
  quartermaster: [
    "inventory.view",
    "inventory.manage",
    "outings.view",
    "outings.manage",
    "borrowing.request",
    "borrowing.manage",
    "wishlist.view",
    "wishlist.manage",
    "purchases.review",
    "reports.view",
    "assistant.chat",
  ],
  committee_member: [
    "inventory.view",
    "outings.view",
    "outings.manage",
    "borrowing.request",
    "wishlist.view",
    "wishlist.manage",
    "wishlist.commit",
    "purchases.review",
    "donations.manage",
    "reports.view",
    "whatsapp.view",
    "assistant.chat",
  ],
  scout_leader: [
    "inventory.view",
    "outings.view",
    "borrowing.request",
    "wishlist.view",
    "wishlist.commit",
    "whatsapp.view",
    "assistant.chat",
  ],
  parent: [
    "inventory.view",
    "outings.view",
    "borrowing.request",
    "wishlist.view",
    "wishlist.commit",
    "whatsapp.view",
    "assistant.chat",
  ],
  scout: [
    "inventory.view",
    "outings.view",
    "wishlist.view",
    "assistant.chat",
  ],
  freshman: ["new_hire.view"],
};

export function hasAnyRole(userRoles: RoleName[], required: RoleName[]): boolean {
  return userRoles.some((r) => required.includes(r));
}

export function hasPermission(userRoles: RoleName[], permission: string): boolean {
  for (const role of userRoles) {
    const perms = ROLE_PERMISSIONS[role] ?? [];
    if (perms.includes("*") || perms.includes(permission)) {
      return true;
    }
  }
  return false;
}

export function getHighestRoleLabel(userRoles: RoleName[]): string {
  const sorted = [...ALL_ROLES].sort((a, b) => b.level - a.level);
  for (const r of sorted) {
    if (userRoles.includes(r.name)) return r.label;
  }
  return "Member";
}
