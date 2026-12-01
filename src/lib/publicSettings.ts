import { createClient } from "@supabase/supabase-js";
import type { ClinicSettings } from "@/lib/clinicSettings";
import type { ShopSettings } from "@/lib/shopSettings";
import type { BookingSettings } from "@/lib/bookingSettings";

export type DaySchedule = {
  id: string;
  day_of_week: number;
  is_open: boolean;
  open_time: string | null;
  close_time: string | null;
};

export interface PublicSettings {
  settings: ClinicSettings;
  weeklySchedule: DaySchedule[];
  shopSettings: ShopSettings;
  bookingSettings: BookingSettings;
}

/** Seconds a cached copy is served before Supabase is asked again. */
const REVALIDATE_SECONDS = 300;

/**
 * Loads the site-wide settings on the server, for the root layout.
 *
 * Each request is cached for five minutes, and every admin save calls
 * /api/revalidate-public, which clears the cache at once. So the browser
 * never needs the Supabase client just to show the address or hours.
 *
 * Throws if any query fails. During a background refresh Next.js then
 * keeps serving the last good page instead of caching an empty schedule;
 * during `next build` the deploy fails loudly.
 */
export async function getPublicSettings(): Promise<PublicSettings> {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) =>
          fetch(input, { ...init, next: { revalidate: REVALIDATE_SECONDS } }),
      },
    },
  );

  const [settingsRes, scheduleRes, shopRes, bookingRes] = await Promise.all([
    supabase.from("clinic_settings").select("*").eq("id", 1).single<ClinicSettings>(),
    supabase
      .from("clinic_schedule")
      .select("id, day_of_week, is_open, open_time, close_time")
      .order("day_of_week")
      .overrideTypes<DaySchedule[], { merge: false }>(),
    supabase.from("shop_settings").select("*").eq("id", 1).single<ShopSettings>(),
    supabase
      .from("booking_settings")
      .select("min_hours_advance, max_days_advance, is_booking_enabled")
      .eq("id", 1)
      .single<BookingSettings>(),
  ]);

  if (settingsRes.error || scheduleRes.error || shopRes.error || bookingRes.error) {
    const error = settingsRes.error ?? scheduleRes.error ?? shopRes.error ?? bookingRes.error;
    throw new Error(`Could not load public settings: ${error?.message}`);
  }

  return {
    settings: settingsRes.data,
    weeklySchedule: scheduleRes.data,
    shopSettings: shopRes.data,
    bookingSettings: bookingRes.data,
  };
}
