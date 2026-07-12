import { NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";

  if (code) {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value;
          },
          set(name: string, value: string, options: CookieOptions) {
            cookieStore.set({ name, value, ...options });
          },
          remove(name: string, options: CookieOptions) {
            cookieStore.set({ name, value: "", ...options });
          },
        },
      }
    );
    
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data: { session } } = await supabase.auth.getSession();
      let username = "github-user";
      
      if (session) {
        const providerToken = session.provider_token;
        username = session.user?.user_metadata?.preferred_username || session.user?.email || "github-user";
        
        if (providerToken) {
          try {
            const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
            const apiPrefix = apiBase.endsWith("/api/v1") ? apiBase : `${apiBase.replace(/\/+$/, "")}/api/v1`;
            
            const response = await fetch(`${apiPrefix}/settings`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                github_token: providerToken,
                github_username: username,
              }),
            });
            if (!response.ok) {
              console.error("Failed to update backend settings:", await response.text());
            }
          } catch (e) {
            console.error("Failed to update backend settings with GitHub token:", e);
          }
        }
      }
      
      // Set the local app session cookie so middleware doesn't block the redirect
      cookieStore.set("neverdown_app_session", "active", {
        path: "/",
        maxAge: 60 * 60 * 8, // 8 hours
        sameSite: "lax",
      });

      return NextResponse.redirect(`${origin}${next}?github=connected&github_user=${username}`);
    } else {
      console.error("Error exchanging code for session:", error);
      return NextResponse.redirect(`${origin}${next}?github=error&github_message=${encodeURIComponent(error.message)}`);
    }
  }

  return NextResponse.redirect(`${origin}${next}?github=error&github_message=No+authorization+code+provided`);
}
