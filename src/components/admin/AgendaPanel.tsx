"use client";

// Agenda tab of /admin/citas: one day at a time. Shows the day's
// appointments, the start times still open (one row per time, not one per
// service), and the hours closed by hand. Closing an hour or a day writes
// to blocked_slots / schedule_exceptions, so the nightly job respects it,
// and deletes the slots already open for it (see src/lib/slotSync.ts).

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Lock, LockOpen, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Service } from "@/data/services";
import { useClinicSettings } from "@/context/ClinicSettingsContext";
import {
  addDaysToDateKey,
  clinicTimeKey,
  clinicTodayIso,
  clinicWallClockToIso,
  weekdayOfDateKey,
} from "@/lib/clinicTimezone";
import {
  BLOCK_MINUTES,
  fetchOpenSlotsForDay,
  regenerateDay,
  removeOpenSlotsInWindow,
  removeOpenSlotsOnDay,
} from "@/lib/slotSync";

/** Days shown in the strip, and how far ahead slots are generated. */
const STRIP_DAYS = 14;
const WINDOW_DAYS = 60;
const CLOSED_HERE = "Cerrado desde Citas";

export interface AgendaBooking {
  id: string;
  service_id: string;
  date: string;
  time: string;
  patient_name: string;
}

interface AgendaPanelProps {
  services: Service[];
  bookings: AgendaBooking[];
  onFeedback: (fb: { type: "success" | "error"; message: string }) => void;
  /** Bump to reload the day, e.g. after a manual booking. */
  refreshKey: number;
}

interface BlockRow {
  id: string;
  blocked_time: string;
  reason: string | null;
}

interface ExceptionRow {
  exception_date: string;
  is_closed: boolean;
  open_time: string | null;
  close_time: string | null;
}

interface DayData {
  day: string;
  token: string;
  /** When the data arrived; slots before this are hidden. */
  loadedAt: number;
  slots: { id: string; service_id: string | null; start_time: string }[];
  blocks: BlockRow[];
  error: string | null;
}

type Row =
  | { kind: "booking"; time: string; booking: AgendaBooking }
  | { kind: "open"; time: string; serviceIds: string[] }
  | { kind: "blocked"; time: string; block: BlockRow };

type Pending = { kind: "day" } | { kind: "hour"; time: string } | null;

const hhmm = (t: string | null) => (t ?? "").slice(0, 5);

/** Formats a calendar date key; UTC so the browser zone can't shift it. */
function dateLabel(dateKey: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("es-MX", { ...opts, timeZone: "UTC" });
}

async function loadDay(day: string, token: string): Promise<DayData> {
  const [slotsRes, blocksRes] = await Promise.all([
    fetchOpenSlotsForDay(day),
    supabase
      .from("blocked_slots")
      .select("id, blocked_time, reason")
      .eq("blocked_date", day)
      .order("blocked_time")
      .overrideTypes<BlockRow[], { merge: false }>(),
  ]);
  return {
    day,
    token,
    loadedAt: Date.now(),
    slots: slotsRes.slots,
    blocks: blocksRes.data ?? [],
    error: slotsRes.error ?? blocksRes.error?.message ?? null,
  };
}

export function AgendaPanel({ services, bookings, onFeedback, refreshKey }: AgendaPanelProps) {
  const { weeklySchedule } = useClinicSettings();
  const today = clinicTodayIso();
  const lastDay = addDaysToDateKey(today, WINDOW_DAYS);

  const [stripStart, setStripStart] = useState(today);
  const [selectedDay, setSelectedDay] = useState(today);
  const [reloadKey, setReloadKey] = useState(0);
  const [dayData, setDayData] = useState<DayData | null>(null);
  const [exceptions, setExceptions] = useState<Map<string, ExceptionRow>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  const [showExtra, setShowExtra] = useState(false);
  const [extraService, setExtraService] = useState("");
  const [extraTime, setExtraTime] = useState("");

  const token = `${reloadKey}:${refreshKey}`;

  useEffect(() => {
    let active = true;
    loadDay(selectedDay, token).then((data) => {
      if (active) setDayData(data);
    });
    return () => {
      active = false;
    };
  }, [selectedDay, token]);

  useEffect(() => {
    let active = true;
    supabase
      .from("schedule_exceptions")
      .select("exception_date, is_closed, open_time, close_time")
      .gte("exception_date", today)
      .lte("exception_date", lastDay)
      .overrideTypes<ExceptionRow[], { merge: false }>()
      .then(({ data }) => {
        if (active) setExceptions(new Map((data ?? []).map((e) => [e.exception_date, e])));
      });
    return () => {
      active = false;
    };
  }, [today, lastDay, reloadKey]);

  const loading = !dayData || dayData.day !== selectedDay;
  const serviceName = (id: string | null) => services.find((s) => s.id === id)?.es.name ?? "Servicio";
  const reload = () => setReloadKey((k) => k + 1);

  const bookingsByDay = useMemo(() => {
    const map = new Map<string, AgendaBooking[]>();
    for (const b of bookings) map.set(b.date, [...(map.get(b.date) ?? []), b]);
    return map;
  }, [bookings]);

  const dayBookings = useMemo(() => bookingsByDay.get(selectedDay) ?? [], [bookingsByDay, selectedDay]);

  /** "Cerrado", "09:00–18:00" or "Horario especial …" for a day. */
  function dayStatus(dateKey: string): { open: boolean; label: string; closedHere: boolean } {
    const ex = exceptions.get(dateKey);
    if (ex) {
      return ex.is_closed
        ? { open: false, label: "Cerrado", closedHere: true }
        : { open: true, label: `Horario especial ${hhmm(ex.open_time)}–${hhmm(ex.close_time)}`, closedHere: false };
    }
    const week = weeklySchedule.find((d) => d.day_of_week === weekdayOfDateKey(dateKey));
    if (!week) return { open: true, label: "", closedHere: false };
    return week.is_open
      ? { open: true, label: `${hhmm(week.open_time)}–${hhmm(week.close_time)}`, closedHere: false }
      : { open: false, label: "Cerrado (horario semanal)", closedHere: false };
  }

  const rows = useMemo<Row[]>(() => {
    if (!dayData || dayData.day !== selectedDay) return [];
    const open = new Map<string, string[]>();
    for (const slot of dayData.slots) {
      if (Date.parse(slot.start_time) <= dayData.loadedAt) continue;
      const time = clinicTimeKey(slot.start_time);
      open.set(time, [...(open.get(time) ?? []), slot.service_id ?? ""]);
    }
    const all: Row[] = [
      ...dayBookings.map((booking): Row => ({ kind: "booking", time: hhmm(booking.time), booking })),
      ...[...open].map(([time, serviceIds]): Row => ({ kind: "open", time, serviceIds })),
      ...dayData.blocks.map((block): Row => ({ kind: "blocked", time: hhmm(block.blocked_time), block })),
    ];
    const order = { booking: 0, blocked: 1, open: 2 };
    return all.sort((a, b) => a.time.localeCompare(b.time) || order[a.kind] - order[b.kind]);
  }, [dayData, selectedDay, dayBookings]);

  const openTimes = rows.filter((r) => r.kind === "open").length;

  // ── Actions ────────────────────────────────────────────────────────────
  async function run(action: () => Promise<string | null>, success: string) {
    setBusy(true);
    const error = await action();
    setBusy(false);
    setPending(null);
    onFeedback(error ? { type: "error", message: error } : { type: "success", message: success });
    reload();
  }

  const closeHour = (time: string) =>
    run(async () => {
      const { error } = await supabase
        .from("blocked_slots")
        .insert({ blocked_date: selectedDay, blocked_time: time, reason: CLOSED_HERE });
      if (error && error.code !== "23505") return "No se pudo cerrar la hora.";
      const removed = await removeOpenSlotsInWindow(selectedDay, time);
      return removed.error ? "La hora quedó bloqueada, pero no se quitaron sus horarios." : null;
    }, `Cerrada ${time}. Nadie puede reservar a esa hora.`);

  const reopenHour = (block: BlockRow) =>
    run(async () => {
      const { error } = await supabase.from("blocked_slots").delete().eq("id", block.id);
      if (error) return "No se pudo abrir la hora.";
      const regen = await regenerateDay(selectedDay);
      return regen.error ? "Se quitó el bloqueo; los horarios volverán esta noche." : null;
    }, `Abierta ${hhmm(block.blocked_time)}.`);

  const closeDay = () =>
    run(async () => {
      const { error } = await supabase.from("schedule_exceptions").upsert(
        { exception_date: selectedDay, is_closed: true, open_time: null, close_time: null, reason: CLOSED_HERE },
        { onConflict: "exception_date" },
      );
      if (error) return "No se pudo cerrar el día.";
      const removed = await removeOpenSlotsOnDay(selectedDay);
      return removed.error ? "El día quedó cerrado, pero no se quitaron sus horarios." : null;
    }, "Día cerrado. Nadie puede reservar ese día.");

  const reopenDay = () =>
    run(async () => {
      const { error } = await supabase.from("schedule_exceptions").delete().eq("exception_date", selectedDay);
      if (error) return "No se pudo abrir el día.";
      const regen = await regenerateDay(selectedDay);
      return regen.error ? "El día se abrió; los horarios volverán esta noche." : null;
    }, "Día abierto con su horario normal.");

  const addExtra = () =>
    run(async () => {
      const { error } = await supabase
        .from("available_slots")
        .insert({ service_id: extraService, start_time: clinicWallClockToIso(selectedDay, extraTime) });
      if (error) return error.code === "23505" ? "Ya existe ese horario para este servicio." : "No se pudo abrir el horario.";
      setExtraTime("");
      return null;
    }, "Horario extra abierto.");

  // ── Render ─────────────────────────────────────────────────────────────
  const stripDays = Array.from({ length: STRIP_DAYS }, (_, i) => addDaysToDateKey(stripStart, i));
  const status = dayStatus(selectedDay);
  const canGoBack = stripStart > today;
  const canGoForward = addDaysToDateKey(stripStart, STRIP_DAYS) <= lastDay;

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.06)]">
      {/* Day strip */}
      <div className="flex items-center gap-1 border-b border-slate-50 px-2 py-3 md:px-4">
        <button
          type="button"
          onClick={() => setStripStart(addDaysToDateKey(stripStart, -7))}
          disabled={!canGoBack}
          aria-label="Semana anterior"
          className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-50 disabled:opacity-30"
        >
          <ChevronLeft size={18} />
        </button>
        <div className="flex flex-1 gap-1.5 overflow-x-auto pb-1">
          {stripDays.map((d) => {
            const selected = d === selectedDay;
            const closed = !dayStatus(d).open;
            const count = bookingsByDay.get(d)?.length ?? 0;
            return (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setSelectedDay(d);
                  setPending(null);
                  setExpanded(new Set());
                }}
                aria-pressed={selected}
                className={`flex min-h-11 w-14 shrink-0 flex-col items-center justify-center rounded-xl px-1 py-1.5 text-xs transition-colors ${
                  selected
                    ? "bg-[var(--color-bronze)] text-white"
                    : closed
                      ? "bg-slate-50 text-slate-400"
                      : "bg-slate-50 text-slate-700 hover:bg-[rgba(192,138,94,0.1)]"
                }`}
              >
                <span className="capitalize">{dateLabel(d, { weekday: "short" }).replace(".", "")}</span>
                <span className="text-base font-semibold tabular-nums leading-tight">{Number(d.slice(8))}</span>
                <span className={`text-[10px] leading-none ${selected ? "text-white/80" : "text-slate-400"}`}>
                  {closed ? "cerrado" : count > 0 ? `${count} cita${count > 1 ? "s" : ""}` : " "}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setStripStart(addDaysToDateKey(stripStart, 7))}
          disabled={!canGoForward}
          aria-label="Semana siguiente"
          className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-50 disabled:opacity-30"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Day header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
        <div>
          <h2 className="text-base font-semibold capitalize text-slate-800">
            {dateLabel(selectedDay, { weekday: "long", day: "numeric", month: "long" })}
          </h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            {status.label}
            {status.open && !loading && ` · ${openTimes} hora${openTimes === 1 ? "" : "s"} con espacio · ${dayBookings.length} cita${dayBookings.length === 1 ? "" : "s"}`}
          </p>
        </div>
        {pending?.kind === "day" ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600">
              ¿Cerrar todo el día?{dayBookings.length > 0 && ` Las ${dayBookings.length} citas no se cancelan.`}
            </span>
            <button type="button" disabled={busy} onClick={closeDay} className="min-h-9 rounded-lg bg-red-600 px-3 font-medium text-white disabled:opacity-50">
              Sí, cerrar
            </button>
            <button type="button" onClick={() => setPending(null)} className="min-h-9 rounded-lg px-3 text-slate-600 hover:bg-slate-50">
              No
            </button>
          </div>
        ) : status.closedHere ? (
          <button type="button" disabled={busy} onClick={reopenDay} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <LockOpen size={14} /> Abrir el día
          </button>
        ) : status.open ? (
          <button type="button" onClick={() => setPending({ kind: "day" })} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Lock size={14} /> Cerrar el día
          </button>
        ) : null}
      </div>

      {/* Timeline */}
      <div className="border-t border-slate-50 px-2 py-2 md:px-4">
        {loading ? (
          <p className="p-6 text-center text-sm text-[var(--color-text-muted)]">Cargando…</p>
        ) : dayData.error ? (
          <p className="p-6 text-center text-sm text-red-600">No se pudo cargar el día. Recarga la página.</p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center p-10 text-center">
            <CalendarDays size={22} className="mb-3 text-[var(--color-bronze)]" strokeWidth={1.5} />
            <p className="text-sm text-slate-600">{status.open ? "No quedan horarios ni citas este día." : "Día cerrado."}</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-50">
            {rows.map((row) => {
              const key = `${row.kind}-${row.time}-${row.kind === "booking" ? row.booking.id : row.kind === "blocked" ? row.block.id : ""}`;
              if (row.kind === "booking") {
                return (
                  <li key={key} className="flex items-center gap-3 px-2 py-3">
                    <span className="w-12 shrink-0 text-sm font-semibold tabular-nums text-slate-800">{row.time}</span>
                    <span className="h-8 w-1 shrink-0 rounded-full bg-[var(--color-bronze)]" aria-hidden />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">{row.booking.patient_name}</p>
                      <p className="truncate text-xs text-[var(--color-text-muted)]">Cita · {serviceName(row.booking.service_id)}</p>
                    </div>
                  </li>
                );
              }
              if (row.kind === "blocked") {
                return (
                  <li key={key} className="flex items-center gap-3 px-2 py-3">
                    <span className="w-12 shrink-0 text-sm tabular-nums text-slate-400">{row.time}</span>
                    <p className="min-w-0 flex-1 truncate text-xs text-slate-400">
                      Cerrada ({BLOCK_MINUTES} min){row.block.reason && row.block.reason !== CLOSED_HERE ? ` · ${row.block.reason}` : ""}
                    </p>
                    <button type="button" disabled={busy} onClick={() => reopenHour(row.block)} className="min-h-9 shrink-0 rounded-lg px-3 text-xs font-medium text-[var(--color-bronze)] hover:bg-[rgba(192,138,94,0.08)] disabled:opacity-50">
                      Abrir
                    </button>
                  </li>
                );
              }
              const isOpen = expanded.has(row.time);
              const confirming = pending?.kind === "hour" && pending.time === row.time;
              return (
                <li key={key} className="px-2 py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="w-12 shrink-0 text-sm font-medium tabular-nums text-slate-700">{row.time}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(row.time)) next.delete(row.time);
                          else next.add(row.time);
                          return next;
                        })
                      }
                      aria-expanded={isOpen}
                      className="inline-flex min-h-9 min-w-0 flex-1 items-center gap-1 text-left text-xs text-slate-500 hover:text-slate-700"
                    >
                      Libre · {row.serviceIds.length} servicio{row.serviceIds.length === 1 ? "" : "s"}
                      <ChevronDown size={13} className={`shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    {confirming ? (
                      <span className="flex shrink-0 items-center gap-1">
                        <button type="button" disabled={busy} onClick={() => closeHour(row.time)} className="min-h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white disabled:opacity-50">
                          Cerrar
                        </button>
                        <button type="button" onClick={() => setPending(null)} className="min-h-9 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-50">
                          No
                        </button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setPending({ kind: "hour", time: row.time })} className="min-h-9 shrink-0 rounded-lg px-3 text-xs text-slate-500 hover:bg-slate-50 hover:text-slate-700">
                        Cerrar hora
                      </button>
                    )}
                  </div>
                  {confirming && (
                    <p className="mt-1 pl-15 text-xs text-slate-500">
                      Bloquea {row.time} a {clinicTimeKey(new Date(Date.parse(clinicWallClockToIso(selectedDay, row.time)) + BLOCK_MINUTES * 60_000))} para
                      todos los servicios, también en las noches siguientes.
                    </p>
                  )}
                  {isOpen && (
                    <p className="mt-1 pl-15 text-xs leading-relaxed text-slate-500">
                      {row.serviceIds.map(serviceName).join(" · ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Extra slot */}
      <div className="border-t border-slate-50 px-4 py-4 md:px-6">
        {showExtra ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1">
              <label htmlFor="extra-service" className="mb-1.5 block text-xs uppercase tracking-[0.1em] text-[var(--color-text-muted)]">
                Servicio
              </label>
              <select
                id="extra-service"
                value={extraService}
                onChange={(e) => setExtraService(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-bronze)] md:text-sm"
              >
                <option value="">Elige un servicio</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>{s.es.name}</option>
                ))}
              </select>
            </div>
            <div className="w-32">
              <label htmlFor="extra-time" className="mb-1.5 block text-xs uppercase tracking-[0.1em] text-[var(--color-text-muted)]">
                Hora
              </label>
              <input
                id="extra-time"
                type="time"
                value={extraTime}
                onChange={(e) => setExtraTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-bronze)] md:text-sm"
              />
            </div>
            <button
              type="button"
              onClick={addExtra}
              disabled={!extraService || !extraTime || busy}
              className="min-h-11 rounded-xl bg-[var(--color-bronze)] px-5 text-sm font-medium text-white hover:bg-[var(--color-bronze-hover)] disabled:opacity-50"
            >
              Abrir horario
            </button>
            <button type="button" onClick={() => setShowExtra(false)} className="min-h-11 px-2 text-sm text-slate-500">
              Cancelar
            </button>
            <p className="w-full text-xs text-[var(--color-text-muted)]">
              Para el {dateLabel(selectedDay, { weekday: "long", day: "numeric", month: "long" })}, fuera del horario normal.
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowExtra(true)}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-[var(--color-bronze)]"
          >
            <Plus size={15} strokeWidth={2.25} /> Abrir un horario extra este día
          </button>
        )}
      </div>
    </div>
  );
}
