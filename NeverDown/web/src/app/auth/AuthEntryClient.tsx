"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";

import { APP_SESSION_COOKIE, normalizeNextPath } from "@/lib/auth-flow";

const APP_SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;

export default function AuthEntryClient({ next }: { next?: string }) {
  const router = useRouter();
  const nextPath = normalizeNextPath(next ?? "/dashboard");

  const enterWorkspace = () => {
    document.cookie = `${APP_SESSION_COOKIE}=active; path=/; max-age=${APP_SESSION_MAX_AGE_SECONDS}; samesite=lax`;
    router.replace(nextPath);
  };

  return (
    <main className="min-h-screen bg-[#faf7f2] px-6 py-12 text-gray-900">
      <div className="mx-auto flex min-h-[calc(100vh-6rem)] max-w-5xl items-center justify-center">
        <div className="grid w-full gap-10 rounded-[2rem] border border-[#eadfce] bg-white p-8 shadow-[0_30px_80px_-40px_rgba(17,17,17,0.35)] md:grid-cols-[1.1fr_0.9fr] md:p-12">
          <section className="flex flex-col justify-between gap-8">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#ffd7b8] bg-[#fff4eb] px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-[#c24c00]">
                <ShieldCheck className="h-4 w-4" />
                Secure App Entry
              </div>
              <h1 className="max-w-xl font-serif text-4xl font-bold leading-tight text-black md:text-5xl">
                Enter NeverDown before you connect infrastructure.
              </h1>
              <p className="mt-5 max-w-xl text-base font-medium leading-7 text-gray-600 md:text-lg">
                The dashboard is protected behind a lightweight app session. After you enter the workspace, you can connect GitHub from inside the product and finish setup without leaking tokens through the URL.
              </p>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <button
                onClick={enterWorkspace}
                className="inline-flex items-center justify-center rounded-xl bg-[#111] px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-black"
              >
                Continue to Dashboard
              </button>
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-xl border border-gray-200 px-6 py-3.5 text-sm font-bold text-gray-700 transition-colors hover:border-gray-300 hover:text-black"
              >
                Back to Home
              </Link>
            </div>
          </section>

          <aside className="rounded-[1.75rem] bg-[#111] p-8 text-white">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#ffb27a]">How it works</div>
            <div className="mt-6 space-y-6">
              <div>
                <div className="text-sm font-bold text-[#ffb27a]">1. Enter the app</div>
                <p className="mt-2 text-sm leading-6 text-gray-300">This creates a short-lived local app session so protected routes stop behaving like public marketing pages.</p>
              </div>
              <div>
                <div className="text-sm font-bold text-[#ffb27a]">2. Connect GitHub inside the dashboard</div>
                <p className="mt-2 text-sm leading-6 text-gray-300">OAuth stays an integration step, not the definition of whether you can open the UI.</p>
              </div>
              <div>
                <div className="text-sm font-bold text-[#ffb27a]">3. Return safely after OAuth</div>
                <p className="mt-2 text-sm leading-6 text-gray-300">NeverDown now redirects back with connection status only, and removes callback query parameters once they have been handled.</p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
