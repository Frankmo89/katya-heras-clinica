"use client";

import { useState, useEffect } from "react";
import { Check, Calendar, Clock, ArrowRight, MapPin, MessageCircle, AlertCircle } from "lucide-react";
import type { Service } from "@/data/services";
import { Button } from "@/components/ui/Button";
import { supabase } from "@/lib/supabase";
import { useClinicSettings } from "@/context/ClinicSettingsContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatPrice, type Currency } from "@/lib/format";
import { resolveMapsUrl } from "@/lib/clinicSettings";
import { BookingCalendar, type PickedSlot } from "@/components/ui/BookingCalendar";

const UNAVAILABLE_SERVICE_NOTE = {
  es: "El servicio de tu enlace ya no está disponible para reservar. Elige otra sesión de la lista.",
  en: "The service from your link is no longer available to book. Please choose another session from the list.",
};

// Every visible string of the flow, in both languages. Spanish wording is
// unchanged from the original page; English is a direct translation.
const COPY = {
  es: {
    disabledTitle: "Reservas temporalmente desactivadas",
    disabledBody: "Las reservas en línea no están disponibles en este momento. Por favor contáctanos directamente por",
    chooseService: "Elige un servicio",
    noServices: "No hay servicios disponibles en este momento.",
    noServicesCta: "Escríbenos por WhatsApp.",
    continue: "Continuar",
    genericError: (phone: string) =>
      `No pudimos confirmar tu reserva. Por favor intenta de nuevo o llámanos al ${phone}.`,
    changingNote: (ref: string) =>
      `Estás cambiando la fecha de tu cita ${ref}. Esa cita se cancela en cuanto confirmes la nueva.`,
    confirmedLabel: "Reserva confirmada",
    confirmedHeading: "Te espero.",
    refPre: "Tu referencia es",
    refPost: "Katya te confirmará por WhatsApp o por teléfono.",
    replacedNote: (ref: string) => `Tu cita anterior (${ref}) quedó cancelada.`,
    replaceFailed: (ref: string) =>
      `Tu nueva cita está confirmada, pero no pudimos cancelar la anterior (${ref}). Escríbenos por WhatsApp para cancelarla.`,
    session: "Sesión",
    dateTime: "Fecha y hora",
    arriveEarly: "Llega 5 min antes",
    clinic: "Clínica",
    address: "Dirección",
    openMaps: "Abrir en Google Maps",
    addToCalendar: "Añadir al calendario",
    print: "Imprimir",
    confirmWhatsapp: "Confirmar por WhatsApp",
    confirmation: "Confirmación",
    whatToBring: "Qué traer",
    whatToBringDefault:
      "Ropa cómoda y elástica\nEstudios médicos previos si los tienes\nUna botella de agua\nDiez minutos de margen para llegar sin prisa",
    arrival: "Cómo llegar relajada",
    arrivalDefault:
      "Estacionamiento gratuito en la calle paralela\nA 4 cuadras de la Línea Internacional\nCafé y té de bienvenida desde 10 min antes",
    policyLabel: "Política de cancelación",
    policyText:
      "Puedes mover o cancelar la cita hasta 24 horas antes sin costo. Después de ese plazo, se cobra el 50% para liberar el bloque a otra persona.",
    cancelledMsg: "Cita cancelada. Te esperamos en otra ocasión.",
    cancelConfirmQ: "¿Confirmar cancelación?",
    cancelling: "Cancelando…",
    yesCancel: "Sí, cancelar",
    back: "Volver",
    changeDate: "Cambiar fecha",
    cancel: "Cancelar",
    cancelError: "No se pudo cancelar. Contáctanos directamente.",
    closingLine: "\u201cEl cuerpo agradece, antes incluso de ser tocado, que alguien se haya hecho tiempo.\u201d",
    icsDescription: (ref: string) =>
      `Sesión confirmada — ${ref}. Llega 5 min antes. Política de cancelación: 24 h.`,
  },
  en: {
    disabledTitle: "Online booking is paused",
    disabledBody: "Online booking isn't available right now. Please contact us directly on",
    chooseService: "Choose a service",
    noServices: "No services are available right now.",
    noServicesCta: "Message us on WhatsApp.",
    continue: "Continue",
    genericError: (phone: string) =>
      `We couldn't confirm your booking. Please try again or call us at ${phone}.`,
    changingNote: (ref: string) =>
      `You're changing the date of booking ${ref}. That booking is cancelled as soon as you confirm the new one.`,
    confirmedLabel: "Booking confirmed",
    confirmedHeading: "See you soon.",
    refPre: "Your reference is",
    refPost: "Katya will confirm by WhatsApp or by phone.",
    replacedNote: (ref: string) => `Your previous booking (${ref}) was cancelled.`,
    replaceFailed: (ref: string) =>
      `Your new booking is confirmed, but we couldn't cancel the previous one (${ref}). Please message us on WhatsApp to cancel it.`,
    session: "Session",
    dateTime: "Date and time",
    arriveEarly: "Arrive 5 min early",
    clinic: "Clinic",
    address: "Address",
    openMaps: "Open in Google Maps",
    addToCalendar: "Add to calendar",
    print: "Print",
    confirmWhatsapp: "Confirm on WhatsApp",
    confirmation: "Confirmation",
    whatToBring: "What to bring",
    whatToBringDefault:
      "Comfortable, stretchy clothes\nPrevious medical studies, if you have them\nA bottle of water\nTen minutes to spare so you arrive unhurried",
    arrival: "Getting here",
    arrivalDefault:
      "Free parking on the parallel street\n4 blocks from the international border\nWelcome coffee and tea from 10 min before",
    policyLabel: "Cancellation policy",
    policyText:
      "You can move or cancel your appointment up to 24 hours before at no cost. After that, 50% is charged to free the slot for someone else.",
    cancelledMsg: "Appointment cancelled. We hope to see you another time.",
    cancelConfirmQ: "Cancel this appointment?",
    cancelling: "Cancelling…",
    yesCancel: "Yes, cancel",
    back: "Back",
    changeDate: "Change date",
    cancel: "Cancel",
    cancelError: "We couldn't cancel it. Please contact us directly.",
    closingLine: "\u201cThe body is grateful, even before it is touched, that someone made time for it.\u201d",
    icsDescription: (ref: string) =>
      `Session confirmed — ${ref}. Arrive 5 min early. Cancellation policy: 24 h.`,
  },
} as const;

// "15:00" → "15:00 h" (Spanish) or "3:00 PM" (English).
function formatTime(hhmm: string, lang: "es" | "en"): string {
  if (lang === "es") return `${hhmm} h`;
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

// ── Step indicator ────────────────────────────────────────────────────────
function StepIndicator({
  n,
  label,
  active,
  done,
}: {
  n: string;
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 transition-opacity duration-400 ${active || done ? "opacity-100" : "opacity-50"}`}>
      <div
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-serif text-[13px] transition-all duration-400 ${
          done
            ? "bg-[var(--color-bronze)] text-white"
            : active
            ? "border border-[var(--color-bronze)] bg-[var(--color-surface-pink)] text-[var(--color-text)]"
            : "border border-[rgba(30,41,59,0.15)] bg-transparent text-[var(--color-text)]"
        }`}
      >
        {done ? <Check size={14} strokeWidth={1.5} /> : n}
      </div>
      <span
        className={`text-[13px] text-[var(--color-text)] ${active ? "font-medium" : "font-normal"}`}
      >
        {label}
      </span>
    </div>
  );
}

// ── Shared input class ────────────────────────────────────────────────────
const fieldCls =
  "w-full rounded-xl border border-[rgba(30,41,59,0.12)] bg-[var(--color-background)] px-4 py-3 font-sans text-base text-[var(--color-text)] transition-colors focus:border-[var(--color-bronze)] focus:outline-none";
// ── WhatsApp deep-link builder ───────────────────────────────────────────────
// This message is composed on the PATIENT's phone and sent BY them, so it
// goes out in whichever language they booked in — unlike the internal
// notification email (handleConfirm, below), which always goes to Katya in
// Spanish regardless of the patient's own language.
function buildWhatsAppUrl(
  whatsappNumber: string,
  lang: "es" | "en",
  p: {
    bookingId: string;
    patientName: string;
    serviceName: string;
    duration: number;
    price: number;
    currency: Currency;
    date: Date;
    time: string;
  }
): string {
  // Strip everything that isn’t a digit — wa.me expects pure digits in intl format
  const clean = whatsappNumber.replace(/\D/g, "");
  const formattedDate = p.date.toLocaleDateString(lang === "es" ? "es-MX" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const msgEs = [
    "Hola, acabo de agendar una cita \uD83C\uDF3F",
    "",
    `Ref: ${p.bookingId}`,
    `Paciente: ${p.patientName}`,
    `Servicio: ${p.serviceName} (${p.duration}\u00a0min \u00b7 ${formatPrice(p.price, p.currency)})`,
    `Fecha: ${formattedDate} a las ${p.time}\u00a0h`,
  ].join("\n");
  const msgEn = [
    "Hi, I just booked a session \ud83c\udf3f",
    "",
    `Ref: ${p.bookingId}`,
    `Patient: ${p.patientName}`,
    `Service: ${p.serviceName} (${p.duration}\u00a0min \u00b7 ${formatPrice(p.price, p.currency)})`,
    `Date: ${formattedDate} at ${formatTime(p.time, "en")}`,
  ].join("\n");
  const msg = lang === "es" ? msgEs : msgEn;
  return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
}
// ── Booking flow ──────────────────────────────────────────────────────────
// Rendered by the server page (./page.tsx), which already fetched the active
// services and read ?service=<id>. Step 1 therefore arrives in the first
// HTML: no loading skeletons, no layout shift, no Suspense fallback.
//
// Only active services reach this component, which is what makes a hidden
// service impossible to book: a stale or hand-crafted ?service=<id> is only
// honored if it is in this list. An inactive or unknown id preselects
// nothing; the patient sees the full list plus a note explaining why.
function initialServiceId(services: Service[], requestedId: string | null): string {
  if (requestedId == null) return services[0]?.id ?? "";
  return services.some((s) => s.id === requestedId) ? requestedId : "";
}

interface ReservarFlowProps {
  services: Service[];
  requestedServiceId: string | null;
}

export function ReservarFlow({ services, requestedServiceId }: ReservarFlowProps) {
  const [step,      setStep]      = useState(1);
  const [serviceId, setServiceId] = useState(() => initialServiceId(services, requestedServiceId));
  const requestedServiceUnavailable =
    requestedServiceId != null && !services.some((s) => s.id === requestedServiceId);
  const [date,      setDate]      = useState<Date | null>(null);
  const [time,      setTime]      = useState<string | null>(null);
  const [name,      setName]      = useState("");
  const [email,     setEmail]     = useState("");
  const [phone,     setPhone]     = useState("");
  const [notes,     setNotes]     = useState("");
  const [bookingId, setBookingId] = useState("");   // booking_ref shown to the patient
  const [bookingUuid, setBookingUuid] = useState(""); // bookings.id, for notifications
  // Set by "Cambiar fecha": the booking to cancel once the new one is
  // confirmed. Cancelling first would lose the patient's slot if they leave
  // halfway. (The calendar never offers times overlapping the current
  // booking, because confirm_booking already removed those slots.)
  const [replacing, setReplacing] = useState<{ id: string; ref: string; email: string } | null>(null);
  const [replaceResult, setReplaceResult] = useState<{ ref: string; ok: boolean } | null>(null);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState<string | null>(null);

  // The picked slot, straight from BookingCalendar — its startIso is the
  // authoritative value handed to confirm_booking; displayDate/displayTime
  // are clinic (Tecate) wall-clock, safe for the browser-local display code below.
  const [selectedSlot, setSelectedSlot] = useState<PickedSlot | null>(null);

  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError,   setCancelError]   = useState<string | null>(null);
  const [cancelled,     setCancelled]     = useState(false);

  // A slot from a different service must never reach step 3 — clear the
  // pick whenever the chosen service changes. BookingCalendar re-fetches
  // per service internally.
  useEffect(() => {
    const reset = () => {
      setDate(null);
      setTime(null);
      setSelectedSlot(null);
    };
    reset();
  }, [serviceId]);


  const { settings: clinicInfo, bookingSettings } = useClinicSettings();
  const { lang } = useLanguage();
  const c = COPY[lang];
  const currency = clinicInfo.currency;
  const svc = services.find((s) => s.id === serviceId);
  // Service name/tagline/description in whichever language the visitor is
  // browsing in — mapDbService() already falls back to Spanish when the
  // English field is empty, so this is safe even for services that only
  // have a Spanish translation filled in.
  const svcCopy = svc ? (lang === "es" ? svc.es : svc.en) : null;

  // Same shape check the database applies to new bookings
  // (bookings_patient_email_format, migration 0041), so the patient sees
  // a hint here instead of a generic error after pressing Confirm.
  const emailLooksInvalid =
    email.trim() !== "" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const detailsComplete =
    name.trim() !== "" && phone.trim() !== "" && email.trim() !== "" && !emailLooksInvalid;

  // Generate an .ics file in-memory and trigger download.
  // RFC 5545 minimal — works with Apple Calendar, Google, Outlook.
  // Start comes from the slot's own instant (selectedSlot.startIso), not
  // from the display date + time, which would be read in the visitor's
  // time zone and land at the wrong hour for anyone outside Pacific time.
  const downloadIcs = () => {
    if (!selectedSlot || !svc || !svcCopy) return;
    const start    = new Date(selectedSlot.startIso);
    const end      = new Date(start.getTime() + svc.duration * 60_000);
    const fmt      = (d: Date) =>
      d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Katya Heras Clinica//Booking//ES",
      "BEGIN:VEVENT",
      `UID:${bookingId || "kh"}-${Date.now()}@katyaheras.app`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${svcCopy.name} · Katya Heras Clínica`,
      `LOCATION:${clinicInfo.physical_address.replace(/,/g, "\\,")}`,
      `DESCRIPTION:${c.icsDescription(bookingId).replace(/,/g, "\\,")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href     = url;
    a.download = `${bookingId || "cita"}-katya-heras.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Submit booking via the confirm_booking RPC (see
  // 0032_confirm_booking_rpc.sql) — a single atomic transaction that
  // re-checks availability, inserts the booking, and clears every
  // now-overlapping available_slots row (across all services), instead of
  // the old two-step "insert, then best-effort mark this one slot taken".
  // The confirmation ref is never generated client-side — it's only ever
  // the one confirm_booking returns on success.
  //
  // p_slot_start is the exact start_time ISO string from the picked slot
  // (selectedSlot.startIso), not a client-rebuilt Date from `date` + `time`
  // — those two are display strings derived from BookingCalendar's clinic-local
  // conversion and are only ever used for on-screen display downstream.
  // Tells Katya a booking was cancelled. The route looks the booking up by
  // (id, ref) and only sends if it is really cancelled in the database.
  const notifyClinicCancel = (id: string, ref: string) => {
    if (!id || !ref) return;
    fetch("/api/send-booking-notification", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId: id, bookingRef: ref, actionType: "CANCEL" }),
    }).catch((err: unknown) => {
      console.warn("[booking] Clinic cancellation email failed:", err);
    });
  };

  const handleConfirm = async () => {
    if (!selectedSlot || !date || !time || !name.trim() || !email.trim() || !phone.trim() || !svc) return;

    setLoading(true);
    setError(null);

    const { data, error: rpcError } = await supabase.rpc("confirm_booking", {
      p_service_id:    serviceId,
      p_slot_start:    selectedSlot.startIso,
      p_patient_name:  name.trim(),
      p_patient_email: email.trim(),
      p_patient_phone: phone.trim(),
      p_notes:         notes.trim() || null,
    });

    const result = data?.[0] as
      | { success: boolean; booking_id: string | null; booking_ref: string | null; error_code: string | null }
      | undefined;

    if (rpcError || !result?.success) {
      setLoading(false);
      console.error("confirm_booking error:", rpcError?.message, result?.error_code);
      if (
        result?.error_code === "slot_taken" ||
        result?.error_code === "slot_blocked" ||
        result?.error_code === "slot_unavailable"
      ) {
        // The picked slot is gone (raced by someone else, blocked, or stale
        // because the nightly regeneration didn't run) — staying on step 3
        // with the same selection would just fail the same way again if the
        // patient hits Confirmar a second time. Clear it and send them back
        // to the calendar, which remounts fresh (BookingCalendar re-queries
        // available_slots on mount) so the stale slot can't be re-offered.
        setSelectedSlot(null);
        setDate(null);
        setTime(null);
        setError(
          lang === "es"
            ? "Ese horario acaba de ocuparse. Elige otro."
            : "That time slot was just taken. Please pick another."
        );
        setStep(2);
      } else {
        setError(c.genericError(clinicInfo.whatsapp_number));
      }
      return;
    }

    // Fire-and-forget internal + patient notifications — the booking is
    // already confirmed in the DB. Neither is awaited: the patient sees the
    // success screen immediately either way. Both routes look the booking
    // up server-side by (bookingId, bookingRef) and derive every recipient
    // and displayed field from the database themselves — the client no
    // longer sends patientEmail/clinicEmail/content directly, since that
    // used to let anyone POST arbitrary recipients through either route.
    if (result.booking_id) {
      fetch("/api/send-booking-notification", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId:  result.booking_id,
          bookingRef: result.booking_ref,
          actionType: "CREATE",
        }),
      }).catch((err: unknown) => {
        console.warn("[booking] Clinic notification email failed:", err);
      });

      fetch("/api/send-patient-confirmation", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId:  result.booking_id,
          bookingRef: result.booking_ref,
          lang,
        }),
      }).catch((err: unknown) => {
        console.warn("[booking] Patient confirmation email failed:", err);
      });
    }

    // "Cambiar fecha": the new booking is confirmed, so now cancel the old
    // one (with the email it was booked under) and tell the clinic.
    if (replacing) {
      const { data: oldCancelled, error: cancelErr } = await supabase.rpc("cancel_booking", {
        ref:   replacing.ref,
        email: replacing.email,
      });
      const ok = !cancelErr && oldCancelled === true;
      if (cancelErr) console.error("Cancel previous booking error:", cancelErr);
      if (ok) notifyClinicCancel(replacing.id, replacing.ref);
      setReplaceResult({ ref: replacing.ref, ok });
      setReplacing(null);
    }

    setLoading(false);

    // Only reach here on confirmed DB success — safe to show the ref.
    setBookingId(result.booking_ref ?? "");
    setBookingUuid(result.booking_id ?? "");
    setStep(4);
  };

  // Keeps the current booking until the new one is confirmed (see
  // handleConfirm). Before, this only reset the form, so picking a new time
  // left two active bookings.
  const handleModify = () => {
    if (bookingId) {
      setReplacing({ id: bookingUuid, ref: bookingId, email: email.trim() });
    }
    setReplaceResult(null);
    setDate(null);
    setTime(null);
    setSelectedSlot(null);
    setBookingId("");
    setBookingUuid("");
    setCancelled(false);
    setCancelConfirm(false);
    setStep(2);
  };

  const handleCancel = async () => {
    if (!bookingId) return;
    setCancelLoading(true);
    setCancelError(null);
    // cancel_booking is a security definer RPC (see
    // 0026_cancel_booking_rpc.sql) — it binds booking_ref + patient_email
    // to the same row inside the function itself, since there's no longer
    // an anon RLS policy on bookings.is_cancelled at all. It returns
    // `false` (not an error) for a wrong email, an unknown ref, or an
    // already-cancelled booking, so this can't be used to probe whether a
    // ref exists.
    const { data: cancelled, error } = await supabase.rpc("cancel_booking", {
      ref: bookingId,
      email: email.trim(),
    });
    setCancelLoading(false);
    if (error || !cancelled) {
      if (error) console.error("Cancel booking error:", error);
      setCancelError(c.cancelError);
      return;
    }
    notifyClinicCancel(bookingUuid, bookingId);
    setCancelled(true);
    setCancelConfirm(false);
  };

  return (
    <div className="pb-0 pt-[72px]">
      <div className="mx-auto max-w-[920px] px-5 md:px-8">

        {/* Page header */}
        <p className="mb-4 text-xs uppercase tracking-[0.2em] text-[var(--color-bronze)]">
          {lang === "es" ? "Reservar" : "Book"}
        </p>
        <h1 className="mb-8 md:mb-14 font-serif text-[clamp(2.5rem,4vw,3.5rem)] font-light leading-[1.05] tracking-[-0.01em] text-[var(--color-text)]">
          {lang === "es" ? "Tres pasos. Sin prisas." : "Three steps. No rush."}
        </h1>

        {/* ── Bookings disabled banner ──────────────────────────────── */}
        {!bookingSettings.is_booking_enabled ? (
          <div className="rounded-2xl bg-[var(--color-background)] p-12 text-center shadow-[var(--shadow-sm)]">
            <div className="mx-auto mb-6 inline-flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-background-soft)]">
              <MessageCircle size={28} strokeWidth={1.5} className="text-[var(--color-bronze)]" />
            </div>
            <h2 className="mb-4 font-serif text-[clamp(1.8rem,3vw,2.5rem)] font-light text-[var(--color-text)]">
              {c.disabledTitle}
            </h2>
            <p className="mx-auto max-w-[480px] text-[16px] leading-[1.65] text-[var(--color-text-muted)]">
              {c.disabledBody}{" "}
              <a
                href={`https://wa.me/${clinicInfo.whatsapp_number.replace(/\D/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--color-bronze)] underline underline-offset-2 hover:text-[var(--color-bronze-hover)]"
              >
                WhatsApp
              </a>
              .
            </p>
          </div>
        ) : (
          <>
        {/* ── Stepper ──────────────────────────────────────────────── */}
        <div className="mb-8 flex flex-wrap gap-8 rounded-2xl bg-[var(--color-background-soft)] px-5 py-4 md:px-8 md:py-6">
          <StepIndicator n="1" label={lang === "es" ? "Servicio" : "Service"}     active={step === 1} done={step > 1} />
          <StepIndicator n="2" label={lang === "es" ? "Fecha y hora" : "Date & time"} active={step === 2} done={step > 2} />
          <StepIndicator n="3" label={lang === "es" ? "Tus datos" : "Your details"}    active={step === 3} done={step > 3} />
          <StepIndicator n="4" label={lang === "es" ? "Listo" : "Done"}        active={step === 4} done={false} />
        </div>

        {/* ── Step 1: Service selector ─────────────────────────────── */}
        {step === 1 && (
          <div className="rounded-2xl bg-[var(--color-background)] p-6 md:p-10 shadow-[var(--shadow-sm)]">
            <h2 className="mb-6 font-serif text-[24px] font-normal text-[var(--color-text)]">
              {c.chooseService}
            </h2>
            {requestedServiceUnavailable && (
              <div className="mb-6 flex items-start gap-3 rounded-xl bg-[var(--color-surface-pink)] px-5 py-4">
                <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-bronze)]" />
                <p className="text-[13px] leading-[1.6] text-[var(--color-text)]">
                  {UNAVAILABLE_SERVICE_NOTE[lang]}
                </p>
              </div>
            )}
            {services.length === 0 ? (
              <div className="rounded-xl bg-[var(--color-background-soft)] p-8 text-center">
                <p className="text-[14px] text-[var(--color-text-muted)]">
                  {c.noServices}{" "}
                  <a
                    href={`https://wa.me/${clinicInfo.whatsapp_number.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--color-bronze)] underline-offset-2 hover:underline"
                  >
                    {c.noServicesCta}
                  </a>
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {services.map((s) => {
                  const sel = serviceId === s.id;
                  const sCopy = lang === "es" ? s.es : s.en;
                  return (
                    <label
                      key={s.id}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border px-6 py-[18px] transition-all duration-300 ${
                        sel
                          ? "border-[var(--color-bronze)] bg-[rgba(192,138,94,0.08)]"
                          : "border-[rgba(30,41,59,0.08)] bg-[var(--color-background)] hover:border-[rgba(30,41,59,0.16)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="svc"
                        checked={sel}
                        onChange={() => setServiceId(s.id)}
                        className="sr-only"
                      />
                      <div>
                        <p className="mb-0.5 font-serif text-[18px] text-[var(--color-text)]">
                          {sCopy.name}
                        </p>
                        <p className="text-[13px] text-[var(--color-text-muted)]">
                          {s.duration} min · {formatPrice(Number(s.price.replace(/,/g, '')), currency)}
                        </p>
                      </div>
                      <div
                        className={`inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border transition-all duration-300 ${
                          sel
                            ? "border-[var(--color-bronze)] bg-[var(--color-bronze)] text-white"
                            : "border-[rgba(30,41,59,0.2)] bg-transparent"
                        }`}
                      >
                        {sel && <Check size={12} strokeWidth={2} />}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
            <div className="mt-8 flex justify-end">
              <Button
                variant="primary"
                onClick={() => setStep(2)}
                disabled={!svc}
                icon={<ArrowRight size={14} strokeWidth={1.5} />}
              >
                {c.continue}
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 2: Date & time ──────────────────────────────────── */}
        {step === 2 && svc && (
          <div className="rounded-2xl bg-[var(--color-background)] p-5 md:p-10 shadow-[var(--shadow-sm)]">
            <h2 className="mb-1 font-serif text-[20px] md:text-[24px] font-normal text-[var(--color-text)]">
              {lang === "es" ? "Elige fecha y hora" : "Choose a date and time"}
            </h2>
            <p className="mb-4 text-[13px] text-[var(--color-text-muted)]">
              {svcCopy?.name} · {svc.duration} min
            </p>

            {replacing && (
              <div className="mb-4 flex items-start gap-3 rounded-xl bg-[var(--color-surface-blue)] px-5 py-4">
                <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-text-muted)]" />
                <p className="text-[13px] leading-[1.6] text-[var(--color-text)]">{c.changingNote(replacing.ref)}</p>
              </div>
            )}

            {error && (
              <div className="mb-4 flex items-start gap-3 rounded-xl bg-[var(--color-surface-pink)] px-5 py-4">
                <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-bronze)]" />
                <p className="text-[13px] leading-[1.6] text-[var(--color-text)]">{error}</p>
              </div>
            )}

            <BookingCalendar
              serviceId={serviceId}
              selectedSlotId={selectedSlot?.id ?? null}
              onSelectSlot={(slot) => {
                setError(null);
                setDate(slot.displayDate);
                setTime(slot.displayTime);
                setSelectedSlot(slot);
              }}
            />

            <div className="mt-6 flex justify-between">
              <Button variant="secondary" onClick={() => setStep(1)}>
                {lang === "es" ? "Volver" : "Back"}
              </Button>
              <Button
                variant="primary"
                onClick={() => setStep(3)}
                disabled={!selectedSlot}
                icon={<ArrowRight size={14} strokeWidth={1.5} />}
              >
                {lang === "es" ? "Continuar" : "Continue"}
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 3: Contact details ──────────────────────────────── */}
        {step === 3 && svc && (
          <div className="rounded-2xl bg-[var(--color-background)] p-6 md:p-10 shadow-[var(--shadow-sm)]">
            <h2 className="mb-7 font-serif text-[24px] font-normal text-[var(--color-text)]">
              {lang === "es" ? "Tus datos" : "Your details"}
            </h2>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="booking-name" className="mb-1.5 block text-xs uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
                  {lang === "es" ? "Nombre" : "Name"}
                </label>
                <input
                  id="booking-name"
                  name="name"
                  autoComplete="name"
                  maxLength={120}
                  className={fieldCls}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={lang === "es" ? "Cómo te llamas" : "Your full name"}
                />
              </div>
              <div>
                <label htmlFor="booking-phone" className="mb-1.5 block text-xs uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
                  {lang === "es" ? "Teléfono" : "Phone"}
                </label>
                <input
                  id="booking-phone"
                  name="tel"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={30}
                  className={fieldCls}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={lang === "es" ? "+52 665 ..." : "+1 619 ... or +52 665 ..."}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="booking-email" className="mb-1.5 block text-xs uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
                  Email
                </label>
                <input
                  id="booking-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  className={fieldCls}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={lang === "es" ? "hola@ejemplo.mx" : "hello@example.com"}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="booking-notes" className="mb-1.5 block text-xs uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
                  {lang === "es" ? "Notas para la sesión" : "Notes for your session"}
                </label>
                <textarea
                  id="booking-notes"
                  name="notes"
                  maxLength={1000}
                  className={fieldCls}
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={lang === "es" ? "Cuéntanos qué te trae por aquí…" : "Tell us what brings you in…"}
                />
              </div>
            </div>

            {/* Booking summary */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--color-background-soft)] p-6">
              <div>
                <p className="mb-1 font-serif text-[18px] text-[var(--color-text)]">
                  {svcCopy?.name}
                </p>
                <div className="flex flex-wrap gap-3.5 text-[13px] text-[var(--color-text-muted)]">
                  {date && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar size={13} strokeWidth={1.5} />
                      {date.toLocaleDateString(lang === "es" ? "es-MX" : "en-US", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })}
                    </span>
                  )}
                  {time && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock size={13} strokeWidth={1.5} />
                      {formatTime(time, lang)}
                    </span>
                  )}
                </div>
              </div>
              <p className="font-serif text-[22px] text-[var(--color-text)]">
                {formatPrice(Number(svc.price.replace(/,/g, '')), currency)}
              </p>
            </div>

            <div className="mt-8 flex justify-between gap-4">
              <Button variant="secondary" onClick={() => setStep(2)}>{lang === "es" ? "Volver" : "Back"}</Button>
              <div className="flex flex-col items-end gap-3">
                {error && (
                  <div className="flex max-w-[400px] items-start gap-3 rounded-xl bg-[var(--color-surface-pink)] px-5 py-4 text-right">
                    <p className="text-[13px] leading-[1.6] text-[var(--color-text)]">
                      {error}
                    </p>
                  </div>
                )}
                <Button
                  variant="primary"
                  onClick={handleConfirm}
                  disabled={loading || !detailsComplete}
                  icon={
                    loading ? (
                      <svg
                        className="animate-spin"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                      </svg>
                    ) : (
                      <ArrowRight size={14} strokeWidth={1.5} />
                    )
                  }
                >
                  {loading
                    ? lang === "es" ? "Confirmando…" : "Confirming…"
                    : lang === "es" ? "Confirmar reserva" : "Confirm booking"}
                </Button>
                {!loading && !detailsComplete && (
                  <p className="max-w-[260px] text-right text-[13px] leading-[1.5] text-[var(--color-text-muted)]">
                    {emailLooksInvalid
                      ? lang === "es"
                        ? "Revisa tu email; parece incompleto."
                        : "Check your email; it looks incomplete."
                      : lang === "es"
                        ? "Escribe tu nombre, teléfono y email para confirmar."
                        : "Enter your name, phone and email to confirm."}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Step 4: Confirmation ─────────────────────────────────── */}
        {step === 4 && svc && (
          <div className="flex flex-col gap-5 pb-24">

            {/* Hero confirmation card */}
            <div className="rounded-2xl border border-[rgba(30,41,59,0.06)] bg-[var(--color-background)] px-10 pb-9 pt-12 text-center shadow-[var(--shadow-sm)]">
              <div className="mx-auto mb-6 inline-flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-surface-green)] text-[var(--color-bronze)]">
                <Check size={28} strokeWidth={1.5} />
              </div>
              <p className="mb-3 font-sans text-[11px] uppercase tracking-[0.2em] text-[var(--color-text-muted)]">
                {c.confirmedLabel} · {bookingId}
              </p>
              <h2 className="mb-4 font-serif text-[clamp(2.25rem,3.4vw,3rem)] font-light leading-[1.1] text-[var(--color-text)]">
                {c.confirmedHeading}
              </h2>
              <p className="mx-auto max-w-[480px] text-[16px] leading-[1.65] text-[var(--color-text-muted)]">
                {c.refPre}{" "}
                <strong className="font-medium text-[var(--color-text)]">{bookingId}</strong>.{" "}
                {c.refPost}
              </p>
              {replaceResult && (
                <p
                  className={`mx-auto mt-5 max-w-[480px] rounded-xl px-5 py-3 text-[14px] leading-[1.6] text-[var(--color-text)] ${
                    replaceResult.ok ? "bg-[var(--color-surface-green)]" : "bg-[var(--color-surface-pink)]"
                  }`}
                >
                  {replaceResult.ok ? c.replacedNote(replaceResult.ref) : c.replaceFailed(replaceResult.ref)}
                </p>
              )}
            </div>

            {/* Session details + map */}
            <div className="overflow-hidden rounded-2xl shadow-[var(--shadow-sm)]">

              {/* Summary row */}
              <div className="grid grid-cols-1 gap-8 border-b border-[rgba(30,41,59,0.08)] bg-[var(--color-background)] p-10 sm:grid-cols-2">
                <div>
                  <p className="mb-2.5 text-xs uppercase tracking-[0.2em] text-[var(--color-bronze)]">
                    {c.session}
                  </p>
                  <p className="mb-1.5 font-serif text-[22px] font-normal leading-[1.2] text-[var(--color-text)]">
                    {svcCopy?.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[14px] text-[var(--color-text-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock size={13} strokeWidth={1.5} /> {svc.duration} min
                    </span>
                    <span className="text-[rgba(30,41,59,0.2)]">·</span>
                    <span className="tabular-nums">{formatPrice(Number(svc.price.replace(/,/g, '')), currency)}</span>
                  </div>
                </div>
                <div>
                  <p className="mb-2.5 text-xs uppercase tracking-[0.2em] text-[var(--color-bronze)]">
                    {c.dateTime}
                  </p>
                  <p className="mb-1.5 font-serif text-[22px] font-normal leading-[1.2] text-[var(--color-text)]">
                    {date?.toLocaleDateString(lang === "es" ? "es-MX" : "en-US", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[14px] text-[var(--color-text-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar size={13} strokeWidth={1.5} /> {time ? formatTime(time, lang) : ""}
                    </span>
                    <span className="text-[rgba(30,41,59,0.2)]">·</span>
                    <span>{c.arriveEarly}</span>
                  </div>
                </div>
              </div>

              {/* Abstract map + address */}
              <div className="grid grid-cols-1 border-b border-[rgba(30,41,59,0.08)] md:grid-cols-[1.4fr_1fr]">
                {/* Stylized no-API map */}
                <div
                  className="relative min-h-[240px] overflow-hidden"
                  style={{
                    background:
                      "linear-gradient(135deg, #EEF2F2 0%, #E1F5FE 60%, #F1E3D6 100%)",
                  }}
                >
                  <svg
                    viewBox="0 0 400 240"
                    preserveAspectRatio="xMidYMid slice"
                    className="absolute inset-0 h-full w-full opacity-55"
                  >
                    <g stroke="rgba(30,41,59,0.18)" strokeWidth="0.8" fill="none">
                      <path d="M 0 80 L 400 90" />
                      <path d="M 0 140 L 400 130" />
                      <path d="M 0 200 L 400 195" />
                      <path d="M 60 0 L 50 240" />
                      <path d="M 160 0 L 150 240" />
                      <path d="M 280 0 L 290 240" />
                      <path d="M 360 0 L 365 240" />
                    </g>
                    <ellipse cx="320" cy="60" rx="50" ry="28" fill="rgba(170,200,170,0.28)" />
                    <ellipse cx="100" cy="180" rx="42" ry="22" fill="rgba(170,200,170,0.22)" />
                  </svg>
                  {/* Bronze map pin */}
                  <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-full flex-col items-center">
                    <div
                      className="flex h-11 w-11 -rotate-45 items-center justify-center bg-[var(--color-bronze)] shadow-[0_8px_16px_rgba(192,138,94,0.4)]"
                      style={{ borderRadius: "50% 50% 50% 0" }}
                    >
                      <span className="rotate-45 font-serif text-[18px] leading-none text-white">
                        K
                      </span>
                    </div>
                    <div className="mt-2.5 rounded-full bg-white px-2.5 py-1 font-sans text-[11px] uppercase tracking-[0.08em] text-[var(--color-text)] shadow-[var(--shadow-sm)]">
                      {c.clinic}
                    </div>
                  </div>
                </div>

                {/* Address column */}
                <div className="flex flex-col gap-3.5 bg-[var(--color-background)] p-9">
                  <p className="text-xs uppercase tracking-[0.2em] text-[var(--color-bronze)]">
                    {c.address}
                  </p>
                  <p className="font-serif text-[18px] font-normal leading-[1.4] text-[var(--color-text)]">
                    {clinicInfo.physical_address}
                  </p>
                  <a
                    href={resolveMapsUrl(clinicInfo.maps_url, clinicInfo.physical_address)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1.5 text-[13px] tracking-[0.04em] text-[var(--color-bronze)] transition-colors hover:text-[var(--color-bronze-hover)]"
                  >
                    {c.openMaps}{" "}
                    <ArrowRight size={12} strokeWidth={1.5} />
                  </a>
                </div>
              </div>

              {/* Actions bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--color-background-soft)] px-8 py-6">
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="primary"
                    onClick={downloadIcs}
                    icon={<Calendar size={14} strokeWidth={1.5} />}
                  >
                    {c.addToCalendar}
                  </Button>
                  <Button variant="secondary" onClick={() => window.print()}>
                    {c.print}
                  </Button>
                  {date && time && (
                    // Sent in the patient's own language (lang) — this
                    // message is composed on their phone, unlike the
                    // internal notification email which always goes to
                    // Katya in Spanish.
                    <a
                      href={buildWhatsAppUrl(clinicInfo.whatsapp_number, lang, {
                        bookingId,
                        patientName: name,
                        serviceName: svcCopy?.name ?? "",
                        duration: svc.duration,
                        price: Number(svc.price.replace(/,/g, '')),
                        currency,
                        date,
                        time,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--color-whatsapp)] px-6 py-2.5 font-sans text-sm uppercase tracking-widest text-white shadow-sm transition-all duration-200 hover:bg-[var(--color-whatsapp-hover)]"
                    >
                      <MessageCircle size={14} strokeWidth={1.5} />
                      <span>{c.confirmWhatsapp}</span>
                    </a>
                  )}
                </div>
                <p className="font-sans text-[12px] tracking-[0.04em] text-[var(--color-text-muted)]">
                  {c.confirmation} ·{" "}
                  <span className="text-[var(--color-text)]">{bookingId}</span>
                </p>
              </div>
            </div>

            {/* What to bring + how to arrive */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="rounded-2xl bg-[var(--color-background)] p-8 shadow-[var(--shadow-sm)]">
                <p className="mb-3.5 text-xs uppercase tracking-[0.2em] text-[var(--color-bronze)]">
                  {c.whatToBring}
                </p>
                <ul className="flex list-none flex-col gap-3 p-0 text-[14px] leading-[1.6] text-[var(--color-text)]">
                  {(clinicInfo.instructions_pre_appointment ?? c.whatToBringDefault)
                    .split("\n")
                    .filter(Boolean)
                    .map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check
                          size={14}
                          strokeWidth={1.5}
                          className="mt-0.5 shrink-0 text-[var(--color-bronze)]"
                        />
                        {item}
                      </li>
                    ))}
                </ul>
              </div>

              <div className="rounded-2xl bg-[var(--color-background)] p-8 shadow-[var(--shadow-sm)]">
                <p className="mb-3.5 text-xs uppercase tracking-[0.2em] text-[var(--color-bronze)]">
                  {c.arrival}
                </p>
                <ul className="flex list-none flex-col gap-3 p-0 text-[14px] leading-[1.6] text-[var(--color-text-muted)]">
                  {(clinicInfo.instructions_arrival ?? c.arrivalDefault)
                    .split("\n")
                    .filter(Boolean)
                    .map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <MapPin
                          size={14}
                          strokeWidth={1.5}
                          className="mt-0.5 shrink-0 text-[var(--color-bronze)]"
                        />
                        {item}
                      </li>
                    ))}
                </ul>
              </div>
            </div>

            {/* Cancellation policy */}
            <div
              className="flex flex-wrap items-center justify-between gap-5 rounded-2xl px-8 py-8"
              style={{ background: "rgba(192, 138, 94, 0.10)" }}
            >
              <div className="max-w-[520px]">
                <p className="mb-2 text-xs uppercase tracking-[0.2em] text-[var(--color-bronze-hover)]">
                  {c.policyLabel}
                </p>
                <p className="m-0 text-[14px] leading-[1.6] text-[var(--color-text)]">
                  {c.policyText}
                </p>
              </div>
              {cancelled ? (
                <p className="text-sm font-medium text-emerald-600">
                  {c.cancelledMsg}
                </p>
              ) : cancelConfirm ? (
                <div className="flex flex-col gap-2">
                  <p className="text-[13px] font-medium text-[var(--color-text)]">{c.cancelConfirmQ}</p>
                  {cancelError && (
                    <p className="text-xs text-red-500">{cancelError}</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleCancel}
                      disabled={cancelLoading}
                      className="cursor-pointer rounded-full border border-red-200 bg-red-50 px-5 py-2 font-sans text-[13px] text-red-600 transition-colors hover:bg-red-100 disabled:opacity-60"
                    >
                      {cancelLoading ? c.cancelling : c.yesCancel}
                    </button>
                    <button
                      onClick={() => { setCancelConfirm(false); setCancelError(null); }}
                      className="cursor-pointer rounded-full border border-[rgba(30,41,59,0.15)] bg-white px-5 py-2 font-sans text-[13px] text-[var(--color-text)] transition-colors hover:bg-[var(--color-background-soft)]"
                    >
                      {c.back}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  <button
                    onClick={handleModify}
                    className="cursor-pointer rounded-full border border-[rgba(30,41,59,0.15)] bg-white px-5 py-2.5 font-sans text-[13px] text-[var(--color-text)] transition-colors hover:bg-[var(--color-background-soft)]"
                  >
                    {c.changeDate}
                  </button>
                  <button
                    onClick={() => setCancelConfirm(true)}
                    className="cursor-pointer rounded-full border border-[rgba(30,41,59,0.15)] bg-transparent px-5 py-2.5 font-sans text-[13px] text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)]"
                  >
                    {c.cancel}
                  </button>
                </div>
              )}
            </div>

            {/* Closing poetic line */}
            <p className="mt-6 text-center font-serif text-[18px] italic leading-[1.5] text-[var(--color-bronze)]">
              {c.closingLine}
            </p>

          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
}

