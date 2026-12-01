/**
 * Keeps available_slots in step with closures made in the admin panel.
 *
 * The nightly job (generate_available_slots, migration 0031) only ADDS
 * slots, and it skips times covered by blocked_slots or closed by
 * schedule_exceptions. So:
 *   - closing an hour or a day must also delete the slots already open
 *     for it, or patients can still pick them;
 *   - deleting a slot by hand is undone the next night unless the time is
 *     blocked first;
 *   - reopening must regenerate that day, or it stays empty until night.
 *
 * Browser-side, admin only: RLS limits these tables to staff.
 */
import { supabase } from "@/lib/supabase";
import { clinicDayBounds, clinicWallClockToIso } from "@/lib/clinicTimezone";

/** Length of one blocked_slots row, as the nightly job reads it. */
export const BLOCK_MINUTES = 30;

interface OpenSlotRow {
  id: string;
  service_id: string | null;
  start_time: string;
}

interface ServiceDurationRow {
  id: string;
  duration_minutes: number | null;
}

export interface SyncResult {
  count: number;
  error: string | null;
}

/** Unbooked slots that start on one clinic day, earliest first. */
export async function fetchOpenSlotsForDay(
  dateKey: string,
): Promise<{ slots: OpenSlotRow[]; error: string | null }> {
  const { from, to } = clinicDayBounds(dateKey);
  const { data, error } = await supabase
    .from("available_slots")
    .select("id, service_id, start_time")
    .eq("is_booked", false)
    .gte("start_time", from)
    .lt("start_time", to)
    .order("start_time")
    .overrideTypes<OpenSlotRow[], { merge: false }>();
  return { slots: data ?? [], error: error?.message ?? null };
}

/**
 * Deletes the open slots on `dateKey` whose session would overlap
 * [time, time + minutes), for every service. Uses each service's length,
 * the same test the nightly job uses for a blocked hour.
 */
export async function removeOpenSlotsInWindow(
  dateKey: string,
  time: string,
  minutes: number = BLOCK_MINUTES,
): Promise<SyncResult> {
  const [{ slots, error: slotsError }, durationsRes] = await Promise.all([
    fetchOpenSlotsForDay(dateKey),
    supabase
      .from("services")
      .select("id, duration_minutes")
      .overrideTypes<ServiceDurationRow[], { merge: false }>(),
  ]);
  if (slotsError) return { count: 0, error: slotsError };
  if (durationsRes.error) return { count: 0, error: durationsRes.error.message };

  const durations = new Map(
    (durationsRes.data ?? []).map((s) => [s.id, s.duration_minutes ?? BLOCK_MINUTES]),
  );
  const windowStart = Date.parse(clinicWallClockToIso(dateKey, time));
  const windowEnd = windowStart + minutes * 60_000;

  const ids = slots
    .filter((slot) => {
      const start = Date.parse(slot.start_time);
      const length = (slot.service_id && durations.get(slot.service_id)) || BLOCK_MINUTES;
      return start < windowEnd && start + length * 60_000 > windowStart;
    })
    .map((slot) => slot.id);

  if (ids.length === 0) return { count: 0, error: null };
  const { error } = await supabase.from("available_slots").delete().in("id", ids);
  return { count: error ? 0 : ids.length, error: error?.message ?? null };
}

/** Deletes every open slot on one clinic day. */
export async function removeOpenSlotsOnDay(dateKey: string): Promise<SyncResult> {
  const { from, to } = clinicDayBounds(dateKey);
  const { error, count } = await supabase
    .from("available_slots")
    .delete({ count: "exact" })
    .eq("is_booked", false)
    .gte("start_time", from)
    .lt("start_time", to);
  return { count: count ?? 0, error: error?.message ?? null };
}

/**
 * Re-runs the nightly generator for one day. It only adds missing slots,
 * so it is safe to call after reopening an hour or a day.
 */
export async function regenerateDay(dateKey: string): Promise<SyncResult> {
  const { data, error } = await supabase.rpc("generate_available_slots", {
    p_from: dateKey,
    p_to: dateKey,
  });
  return { count: typeof data === "number" ? data : 0, error: error?.message ?? null };
}

/**
 * Rebuilds one day from scratch: deletes its open slots, then regenerates
 * them from the current hours, blocks and closures. Use it when a day's
 * hours change. Extra slots added by hand on that day are lost.
 */
export async function resyncDay(dateKey: string): Promise<SyncResult> {
  const removed = await removeOpenSlotsOnDay(dateKey);
  if (removed.error) return removed;
  return regenerateDay(dateKey);
}
