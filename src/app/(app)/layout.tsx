import React from "react";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { SignOutButton } from "@/components/ui";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login?error=profile_lookup_failed_check_vercel_logs");
  }

  if (ctx.user.status !== "active") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Account {ctx.user.status === "suspended" ? "Suspended" : "Pending Approval"}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {ctx.user.status === "suspended"
              ? "Your TroopHub account has been suspended. Please contact your Troop Administrator."
              : `Signed in as ${ctx.user.email}. A Troop Admin must approve your account before you can access troop records.`}
          </p>
          <SignOutButton />
        </div>
      </div>
    );
  }

  return <AppShell user={ctx.user}>{children}</AppShell>;
}
