"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Backpack,
  Tent,
  Receipt,
  Bot,
  BarChart3,
  Bell,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Compass,
  Settings,
  UserPlus,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ADMIN_ROLES, ALL_ROLES, COMMITTEE_AND_UP, getHighestRoleLabel, hasAnyRole } from "@/lib/rbac";
import type { RoleName, UserProfile } from "@/lib/types";

interface NavItem {
  label: string;
  href: string;
  matchPrefixes?: string[];
  icon: React.ComponentType<{ className?: string }>;
  roles?: RoleName[];
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "New Hire",
    href: "/new-hire",
    icon: UserPlus,
    roles: ["freshman"],
  },
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  {
    label: "Inventory",
    href: "/inventory",
    matchPrefixes: ["/inventory", "/wishlist"],
    icon: Backpack,
  },
  {
    label: "Outings",
    href: "/outings",
    matchPrefixes: ["/outings", "/borrowing"],
    icon: Tent,
  },
  { label: "Purchases & Donations", href: "/purchases", icon: Receipt },
  { label: "TroopHub Assistant", href: "/assistant", icon: Bot },
  {
    label: "Reports",
    href: "/reports",
    icon: BarChart3,
    roles: COMMITTEE_AND_UP,
  },
  { label: "Notifications", href: "/notifications", icon: Bell },
  {
    label: "Administration",
    href: "/admin",
    matchPrefixes: ["/admin", "/google-drive", "/whatsapp", "/new-hire"],
    icon: ShieldCheck,
    roles: ["super_admin", "troop_admin", "scoutmaster"],
  },
];

export function AppShell({
  user,
  children,
}: {
  user: UserProfile;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);

  const isRealSuperAdmin =
    user.real_roles?.includes("super_admin") ||
    user.roles.includes("super_admin");
  const currentViewRole: RoleName =
    user.view_as_role ?? (user.roles[0] || "super_admin");

  const isFreshmanOnly =
    user.view_as_role === "freshman" ||
    (user.roles.length > 0 && user.roles.every((r) => r === "freshman"));

  const visibleNav = isFreshmanOnly
    ? NAV_ITEMS.filter((item) => item.href === "/new-hire")
    : NAV_ITEMS.filter(
        (item) => !item.roles || hasAnyRole(user.roles, item.roles)
      );

  async function handleRoleSwitch(nextRole: string) {
    setSwitchingRole(true);
    await fetch("/api/auth/view-as", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: nextRole }),
    });
    window.location.reload();
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                TroopHub
              </span>
              <p className="text-[11px] font-medium text-emerald-700">
                Scouting Platform
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-500 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const prefixes = item.matchPrefixes ?? [item.href];
            const active = prefixes.some(
              (p) => pathname === p || pathname.startsWith(`${p}/`)
            );
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-emerald-50 text-emerald-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    active ? "text-emerald-700" : "text-slate-400"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {user.full_name}
              </p>
              <p className="truncate text-xs text-slate-500">
                {getHighestRoleLabel(user.roles)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-sm font-medium text-slate-500">
              Welcome back,{" "}
              <span className="font-semibold text-slate-900">
                {user.full_name}
              </span>
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/notifications"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
            </Link>
            <Link
              href="/settings"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Account Settings"
            >
              <Settings className="h-4 w-4" />
            </Link>
            <Link
              href="/assistant"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
            >
              <Bot className="h-3.5 w-3.5" />
              Ask Assistant
            </Link>
            {isRealSuperAdmin && (
              <select
                aria-label="Preview as role"
                disabled={switchingRole}
                value={currentViewRole}
                onChange={(e) => handleRoleSwitch(e.target.value)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  user.view_as_role && user.view_as_role !== "super_admin"
                    ? "border-amber-400 bg-amber-50 text-amber-900"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
                title="Super Admin: Preview portal as another role"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r.name} value={r.name}>
                    View as: {r.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
