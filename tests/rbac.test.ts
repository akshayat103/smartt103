import { describe, it, expect } from "vitest";
import { hasAnyRole, hasPermission, getHighestRoleLabel } from "@/lib/rbac";

describe("RBAC", () => {
  it("grants wildcard permissions to super_admin and troop_admin", () => {
    expect(hasPermission(["super_admin"], "admin.users.manage")).toBe(true);
    expect(hasPermission(["troop_admin"], "gdrive.manage")).toBe(true);
  });

  it("restricts parent and scout roles appropriately", () => {
    expect(hasPermission(["parent"], "wishlist.commit")).toBe(true);
    expect(hasPermission(["parent"], "inventory.manage")).toBe(false);
    expect(hasPermission(["scout"], "outings.view")).toBe(true);
    expect(hasPermission(["scout"], "admin.users.manage")).toBe(false);
  });

  it("checks hasAnyRole accurately", () => {
    expect(hasAnyRole(["quartermaster"], ["scoutmaster", "quartermaster"])).toBe(true);
    expect(hasAnyRole(["parent"], ["scoutmaster", "quartermaster"])).toBe(false);
  });

  it("returns highest role label", () => {
    expect(getHighestRoleLabel(["parent", "committee_member"])).toBe("Committee Member");
    expect(getHighestRoleLabel(["scout"])).toBe("Scout");
  });
});
