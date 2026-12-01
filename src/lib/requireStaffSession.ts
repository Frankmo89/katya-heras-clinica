import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Verifies the caller forwarded a valid Supabase session as
 * `Authorization: Bearer <access_token>` (see src/lib/authFetch.ts for the
 * matching client-side helper that attaches it). This app's browser client
 * persists its session in cookies as well as localStorage (src/lib/supabase.ts),
 * which is what lets proxy.ts gate /admin/* page navigation — but a
 * fetch() call from a client component to an API route doesn't carry those
 * cookies the same way, so every internal API route that touches patient
 * data or costs money per call verifies the token explicitly here.
 *
 * A valid session is not enough: the account must also be on the staff
 * allowlist (public.staff_users, see 0041_security_lockdown.sql). The check
 * calls is_clinic_admin() as the caller, so it applies the same rule as RLS.
 * This matters because most routes that call this helper then use the
 * service-role key, which bypasses RLS entirely.
 */
export async function requireStaffSession(request: Request): Promise<boolean> {
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return false;

  const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error,
  } = await callerClient.auth.getUser(token);
  if (error || !user) return false;

  const { data: isStaff, error: staffError } =
    await callerClient.rpc("is_clinic_admin");
  if (staffError) {
    console.error("[requireStaffSession] is_clinic_admin failed:", staffError.message);
    return false;
  }
  return isStaff === true;
}
