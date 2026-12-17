"use client";

import React from "react";
import { createClient } from "@/lib/supabase/client";

type BadgeVariant = "green" | "amber" | "red" | "blue" | "slate" | "purple";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  red: "bg-rose-50 text-rose-700 ring-rose-600/20",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20",
  slate: "bg-slate-100 text-slate-700 ring-slate-500/20",
  purple: "bg-purple-50 text-purple-700 ring-purple-600/20",
};

export function Badge({
  children,
  variant = "slate",
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${VARIANT_CLASSES[variant]}`}
    >
      {children}
    </span>
  );
}

export function conditionBadgeVariant(condition: string): BadgeVariant {
  switch (condition) {
    case "new":
    case "good":
      return "green";
    case "fair":
      return "amber";
    case "needs_repair":
    case "damaged":
      return "red";
    default:
      return "slate";
  }
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        {icon && <div className="text-emerald-700">{icon}</div>}
      </div>
      <div className="mt-2 text-2xl font-bold text-slate-900">{value}</div>
      {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  onConfirm,
  onCancel,
  danger = false,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white ${
              danger
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-700 hover:bg-emerald-800"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface UserSummary {
  full_name?: string | null;
  email?: string | null;
  admin_label?: string | null;
  dashboard_preferences?: { admin_label?: string | null } | null;
}

export function UserTag({
  user,
  fallback = "Member",
  showLabelInline = true,
}: {
  user?: UserSummary | null;
  fallback?: string;
  showLabelInline?: boolean;
}) {
  if (!user) {
    return <span>{fallback}</span>;
  }
  const name = user.full_name || fallback;
  const email = user.email || "";
  const label =
    (typeof user.admin_label === "string" && user.admin_label) ||
    (typeof user.dashboard_preferences?.admin_label === "string" &&
      user.dashboard_preferences.admin_label) ||
    "";

  const tooltip = [name, email, label ? `Label: ${label}` : ""]
    .filter(Boolean)
    .join(" • ");

  return (
    <span className="group relative inline-flex items-center gap-1.5" title={tooltip}>
      <span className="underline decoration-dotted decoration-slate-300 underline-offset-2">
        {name}
      </span>
      {showLabelInline && label && (
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
          {label}
        </span>
      )}
      <span className="pointer-events-none absolute bottom-full left-0 z-40 mb-1.5 hidden w-max max-w-xs rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg group-hover:block">
        <span className="block font-semibold">{name}</span>
        {email && <span className="block text-slate-300">{email}</span>}
        {label && <span className="block text-emerald-300">Label: {label}</span>}
      </span>
    </span>
  );
}

export function SignOutButton() {
  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      className="mt-5 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
    >
      Sign out
    </button>
  );
}

export function resolveStorageUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/")) {
    return raw;
  }
  const colonIdx = raw.indexOf(":");
  if (colonIdx > 0) {
    const bucket = raw.slice(0, colonIdx);
    const path = raw.slice(colonIdx + 1);
    return `/api/upload?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(path)}`;
  }
  return raw;
}

export function PhotoModal({
  url,
  title,
  onClose,
}: {
  url: string | null;
  title?: string;
  onClose: () => void;
}) {
  if (!url) return null;
  const resolved = resolveStorageUrl(url);
  if (!resolved) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-xl bg-white p-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between gap-4 px-1">
          <span className="truncate text-sm font-semibold text-slate-800">
            {title || "Photo Preview"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            Close
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolved}
          alt={title || "Preview"}
          className="max-h-[78vh] w-auto rounded-lg object-contain"
        />
      </div>
    </div>
  );
}
