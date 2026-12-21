import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Compass, Tent, Award, Users, ShieldCheck, Calendar, MapPin, LogIn } from "lucide-react";
import { getAuthContext } from "@/lib/auth";

export default async function WelcomePage() {
  const ctx = await getAuthContext();
  if (ctx && ctx.user.status === "active") {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold text-slate-900">Troop 103</span>
              <span className="ml-2 hidden text-xs text-slate-500 sm:inline">
                TroopHub Portal
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href="/public-wishlist"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Troop Wishlist
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-emerald-800"
            >
              <LogIn className="h-4 w-4" />
              Member Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 py-16 text-white sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl space-y-5">
            <span className="inline-flex items-center rounded-full bg-emerald-800/70 px-3 py-1 text-xs font-medium text-emerald-100 ring-1 ring-emerald-500/30">
              Scouting America • Adventure • Leadership • Service
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              Welcome to Troop 103
            </h1>
            <p className="text-base leading-relaxed text-emerald-100/90 sm:text-lg">
              We are a youth-led Scouting troop dedicated to outdoor adventure, character
              development, life skills, and community service. Monthly campouts, backpacking
              trips, merit badges, and lifelong friendships start here.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/public-wishlist"
                className="inline-flex items-center rounded-xl bg-white px-5 py-3 text-sm font-semibold text-emerald-900 shadow-xs hover:bg-emerald-50"
              >
                View Troop Wishlist →
              </Link>
              <a
                href="#about"
                className="inline-flex items-center rounded-xl border border-emerald-400/40 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800/40"
              >
                Learn About Us
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Who We Are */}
      <section id="about" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-8 max-w-2xl">
          <h2 className="text-2xl font-bold text-slate-900">Who We Are</h2>
          <p className="mt-2 text-sm text-slate-600">
            Troop 103 brings together Scouts, parents, and adult leaders in a supportive,
            outdoor-focused program where Scouts plan their own outings and grow as leaders.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <Tent className="h-6 w-6 text-emerald-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Monthly Campouts</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Car camping, backpacking, kayaking, and summer camp adventures throughout the year.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <Users className="h-6 w-6 text-emerald-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Youth-Led Leadership</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Patrols and Senior Patrol Leaders plan meetings, menus, gear lists, and activities.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <Award className="h-6 w-6 text-emerald-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Advancement &amp; Skills</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              First aid, wilderness survival, cooking, navigation, and Eagle-required merit badges.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <ShieldCheck className="h-6 w-6 text-emerald-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Troop Gear Library</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Tents, stoves, cookware, and backpacks maintained by our Quartermasters for every trip.
            </p>
          </div>
        </div>
      </section>

      {/* Troop Highlights / Photo Showcase */}
      <section className="border-y border-slate-200 bg-white py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-2xl font-bold text-slate-900">Life in Troop 103</h2>
          <p className="mt-1 text-sm text-slate-600">
            Highlights from our recent campouts, trail hikes, and community service projects.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex h-44 items-center justify-center bg-gradient-to-br from-emerald-800 to-teal-700 text-white">
                <Tent className="h-12 w-12 opacity-90" />
              </div>
              <div className="p-4">
                <h3 className="font-semibold text-slate-900">Backpacking &amp; Trail Trips</h3>
                <p className="mt-1 text-xs text-slate-600">
                  From Mission Peak overnighters to multi-day Sierra adventures.
                </p>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex h-44 items-center justify-center bg-gradient-to-br from-amber-700 to-orange-600 text-white">
                <Compass className="h-12 w-12 opacity-90" />
              </div>
              <div className="p-4">
                <h3 className="font-semibold text-slate-900">Outdoor Cooking &amp; Campcraft</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Dutch oven cobbler, patrol meal planning, and Leave No Trace skills.
                </p>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex h-44 items-center justify-center bg-gradient-to-br from-sky-800 to-indigo-700 text-white">
                <Award className="h-12 w-12 opacity-90" />
              </div>
              <div className="p-4">
                <h3 className="font-semibold text-slate-900">Service &amp; Eagle Projects</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Giving back to local parks, schools, and community organizations.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Meetings & Member Portal CTA */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid grid-cols-1 gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs md:grid-cols-2 md:items-center md:p-8">
          <div className="space-y-3">
            <h2 className="text-xl font-bold text-slate-900">Meetings &amp; Membership</h2>
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <Calendar className="h-4 w-4 text-emerald-700 shrink-0" />
              Weekly Troop Meetings — Check with Troop Leaders for current schedule
            </p>
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <MapPin className="h-4 w-4 text-emerald-700 shrink-0" />
              Fremont, CA • Visitors &amp; prospective families welcome
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end">
            <p className="text-xs text-slate-500 md:text-right">
              Already a Scout, Parent, or Troop Leader? Use <strong>Member Sign In</strong> at
              the top right with your Google account to access gear inventory, outings, wishlists,
              and the TroopHub AI Assistant.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        Troop 103 • Powered by TroopHub
      </footer>
    </div>
  );
}
