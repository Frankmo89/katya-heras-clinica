"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { authHeaders } from "@/lib/authFetch";
import { useClinicSettings } from "@/context/ClinicSettingsContext";
import { instagramHandleFromUrl } from "@/lib/clinicSettings";
import {
  PUBLICIDAD_TONE_PRESETS,
  type PublicidadTonePresetId,
} from "@/lib/publicidadTone";
import type { PublicidadPack } from "@/lib/publicidadPack";
import {
  Megaphone,
  Loader2,
  Copy,
  Check,
  Sparkles,
  ThumbsUp,
  ThumbsDown,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

type FolderFilter = "all" | "escuela" | "libros" | "tesis";

type ChannelId = "ig_story" | "ig_post" | "fb" | "articulo";

/** What /api/ai/publicidad returns: the checked pack plus server fields. */
type Pack = PublicidadPack & {
  topic: string;
  citations?: { title?: string; source_folder?: string }[];
  lowGrounding?: boolean;
  warnings?: string[];
  eventId?: string | null;
  model?: string | null;
  prompt_version?: string;
  tone?: string;
  tone_preset?: string | null;
};

type ApiResponse = Partial<Pack> & { error?: string };

/** Reads a JSON body without throwing on HTML error pages (e.g. a 504). */
async function readJson(res: Response): Promise<ApiResponse | null> {
  const text = await res.text();
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as ApiResponse) : null;
  } catch {
    return null;
  }
}

/** A Spanish message Katya can act on, whatever went wrong. */
function errorMessage(status: number, body: ApiResponse | null): string {
  if (status === 401) return "Tu sesión venció. Vuelve a iniciar sesión.";
  if (body?.error) return body.error;
  if (status === 504) {
    return "Tardó más de un minuto y el servidor la cortó. Espera un minuto e intenta de nuevo.";
  }
  return `El servidor respondió con error ${status}. Intenta de nuevo; si se repite, avísale a Frank.`;
}

/** Joins the parts of a post, skipping empty ones. */
function joinParts(...parts: (string | undefined)[]): string {
  return parts.map((p) => (p ?? "").trim()).filter(Boolean).join("\n\n");
}

const FILTERS: { id: FolderFilter; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "escuela", label: "Escuela" },
  { id: "libros", label: "Libros" },
  { id: "tesis", label: "Tesis" },
];

const SUGGESTIONS = [
  "Osteopatía visceral",
  "Masaje tailandés para espalda",
  "Kinesiotape / VNM lumbar",
  "Cuidados de cuello y cervicales",
  "Fascia / liberación miofascial",
];

const CHANNEL_LABELS: Record<ChannelId, string> = {
  ig_story: "Historia IG",
  ig_post: "Post IG",
  fb: "Facebook",
  articulo: "Artículo",
};

/** Soft client-side check for obvious placeholder phones in CTA text. */
const FAKE_PHONE_RE =
  /\b(?:555[-.\s]?\d{3}[-.\s]?\d{4}|123[-.\s]?4567|000[-.\s]?0000|\+52\s*555)\b/i;

function collectCtaTexts(pack: Pack): string[] {
  const out: string[] = [];
  if (pack.instagram_historia?.cta) out.push(pack.instagram_historia.cta);
  if (pack.facebook_post?.cta) out.push(pack.facebook_post.cta);
  if (pack.instagram_post?.caption) out.push(pack.instagram_post.caption);
  if (pack.articulo_corto) out.push(pack.articulo_corto);
  return out;
}

function hasSuspiciousFakePhone(pack: Pack): boolean {
  return collectCtaTexts(pack).some((t) => FAKE_PHONE_RE.test(t));
}

async function markPublished(
  eventId: string | undefined,
  text: string,
  channel: ChannelId,
): Promise<boolean> {
  if (!eventId || !text.trim()) return false;
  try {
    const res = await fetch("/api/ai/publicidad/publish", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify({ eventId, text, channel }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch {
          window.prompt("No se pudo copiar. Selecciona el texto y cópialo:", text);
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-500 hover:border-[var(--color-bronze)] hover:text-[var(--color-bronze)]"
    >
      {ok ? <Check size={12} /> : <Copy size={12} />}
      {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

function PublishBtn({
  text,
  eventId,
  channel,
  published,
  onPublished,
}: {
  text: string;
  eventId?: string;
  channel: ChannelId;
  published: boolean;
  onPublished: (channel: ChannelId) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function publish() {
    if (!eventId || !text.trim() || busy) return;
    setBusy(true);
    setErr(null);
    const ok = await markPublished(eventId, text, channel);
    setBusy(false);
    if (ok) onPublished(channel);
    else setErr("No se pudo marcar");
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void publish()}
        disabled={!eventId || busy || !text.trim()}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
          published
            ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
            : "bg-[var(--color-bronze)] text-white hover:bg-[var(--color-bronze-hover)]"
        }`}
      >
        {busy ? (
          <Loader2 size={12} className="animate-spin" />
        ) : (
          <CheckCircle2 size={12} />
        )}
        {published ? "Publicado ✓" : "Listo / Publicado"}
      </button>
      {err && <span className="text-[10px] text-red-600">{err}</span>}
    </div>
  );
}

function Card({
  title,
  children,
  copyText,
  eventId,
  channel,
  publishedChannels,
  onPublished,
}: {
  title: string;
  children: React.ReactNode;
  copyText?: string;
  eventId?: string;
  channel?: ChannelId;
  publishedChannels?: Set<ChannelId>;
  onPublished?: (channel: ChannelId) => void;
}) {
  const isPublished = !!(channel && publishedChannels?.has(channel));
  return (
    <div
      className={`rounded-2xl border bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] ${
        isPublished
          ? "border-emerald-200 ring-1 ring-emerald-100"
          : "border-slate-100"
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-bronze)]">
          {title}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {copyText ? <CopyBtn text={copyText} /> : null}
          {copyText && channel && onPublished ? (
            <PublishBtn
              text={copyText}
              eventId={eventId}
              channel={channel}
              published={isPublished}
              onPublished={onPublished}
            />
          ) : null}
        </div>
      </div>
      {isPublished && channel && (
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
          <CheckCircle2 size={12} />
          Marcado como publicado · {CHANNEL_LABELS[channel]}
        </div>
      )}
      {children}
    </div>
  );
}

function OutcomeForm({
  eventId,
  highlight,
}: {
  eventId: string;
  highlight?: boolean;
}) {
  const [leads, setLeads] = useState("");
  const [bookings, setBookings] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setErr(null);
    setSaved(false);
    try {
      const res = await fetch("/api/ai/publicidad/outcome", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(await authHeaders()),
        },
        body: JSON.stringify({
          eventId,
          leads: leads === "" ? null : Number(leads),
          bookings: bookings === "" ? null : Number(bookings),
          notes: notes || null,
        }),
      });
      if (!res.ok) throw new Error(errorMessage(res.status, await readJson(res)));
      setSaved(true);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  const leadChips = ["0", "1", "2", "3"];
  const bookingChips = ["0", "1"];

  return (
    <div
      className={`rounded-2xl border border-dashed p-5 transition ${
        highlight
          ? "border-[var(--color-bronze)] bg-[rgba(192,138,94,0.08)] ring-1 ring-[rgba(192,138,94,0.25)]"
          : "border-slate-200 bg-slate-50/80"
      }`}
    >
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-bronze)]">
        Resultados esta semana
      </h3>
      <p className="mt-1 text-[12px] text-slate-500">
        {highlight
          ? "Ahora puedes anotar leads / citas para el loop de aprendizaje."
          : "Tras publicar, anota leads / citas (un clic) para el loop de aprendizaje."}
      </p>

      <div className="mt-3 space-y-3">
        <div>
          <p className="text-[12px] font-medium text-slate-600">Leads</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {leadChips.map((v) => (
              <button
                key={`lead-${v}`}
                type="button"
                onClick={() => {
                  setLeads(v);
                  setSaved(false);
                }}
                className={`rounded-full px-3 py-1 text-[12px] transition ${
                  leads === v
                    ? "bg-[var(--color-bronze)] text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-[var(--color-bronze)]"
                }`}
              >
                {v === "3" ? "3+" : v}
              </button>
            ))}
            <input
              type="number"
              min={0}
              value={leads}
              onChange={(e) => {
                setLeads(e.target.value);
                setSaved(false);
              }}
              placeholder="Otro"
              className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[12px] outline-none focus:border-[var(--color-bronze)]"
            />
          </div>
        </div>

        <div>
          <p className="text-[12px] font-medium text-slate-600">Citas</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {bookingChips.map((v) => (
              <button
                key={`book-${v}`}
                type="button"
                onClick={() => {
                  setBookings(v);
                  setSaved(false);
                }}
                className={`rounded-full px-3 py-1 text-[12px] transition ${
                  bookings === v
                    ? "bg-[var(--color-bronze)] text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-[var(--color-bronze)]"
                }`}
              >
                {v}
              </button>
            ))}
            <input
              type="number"
              min={0}
              value={bookings}
              onChange={(e) => {
                setBookings(e.target.value);
                setSaved(false);
              }}
              placeholder="Otro"
              className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[12px] outline-none focus:border-[var(--color-bronze)]"
            />
          </div>
        </div>

        <label className="block text-[12px] text-slate-600">
          Notas
          <input
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setSaved(false);
            }}
            placeholder="Ej. IG stories funcionó"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--color-bronze)]"
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || (leads === "" && bookings === "" && !notes.trim())}
          className="rounded-lg bg-[var(--color-bronze)] px-4 py-2 text-[12px] font-medium text-white hover:bg-[var(--color-bronze-hover)] disabled:opacity-50"
        >
          {saving ? "Guardando…" : "Guardar resultado"}
        </button>
        {saved && (
          <span className="text-[12px] text-emerald-700">
            Guardado ✓
            {leads !== "" || bookings !== ""
              ? ` · ${leads || "0"} leads · ${bookings || "0"} citas`
              : ""}
          </span>
        )}
        {err && <span className="text-[12px] text-red-600">{err}</span>}
        <Link
          href="/admin/insights"
          className="ml-auto text-[12px] text-[var(--color-bronze)] underline-offset-2 hover:underline"
        >
          Ver en Insights
        </Link>
      </div>
    </div>
  );
}

export default function PublicidadPage() {
  const { settings } = useClinicSettings();
  const [topic, setTopic] = useState("");
  const [folderFilter, setFolderFilter] = useState<FolderFilter>("all");
  const [tonePreset, setTonePreset] =
    useState<PublicidadTonePresetId>("calido");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pack, setPack] = useState<Pack | null>(null);
  const [rated, setRated] = useState<-1 | 1 | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [publishedChannels, setPublishedChannels] = useState<Set<ChannelId>>(
    () => new Set(),
  );

  const selectedTone =
    PUBLICIDAD_TONE_PRESETS.find((p) => p.id === tonePreset) ??
    PUBLICIDAD_TONE_PRESETS[0];

  const igHandle = useMemo(
    () => instagramHandleFromUrl(settings.instagram_url),
    [settings.instagram_url],
  );

  const ctaParts = useMemo(() => {
    const parts: string[] = [];
    const wa = (settings.whatsapp_number || "").trim();
    const email = (settings.contact_email || "").trim();
    if (wa) parts.push(`WhatsApp ${wa}`);
    if (igHandle) parts.push(igHandle);
    else if ((settings.instagram_url || "").trim())
      parts.push(String(settings.instagram_url).trim());
    if (!wa && email) parts.push(email);
    return parts;
  }, [settings.whatsapp_number, settings.contact_email, settings.instagram_url, igHandle]);

  const hasClinicContact = ctaParts.length > 0;

  function onPublished(channel: ChannelId) {
    setPublishedChannels((prev) => {
      const next = new Set(prev);
      next.add(channel);
      return next;
    });
  }

  async function generate(t?: string) {
    const final = (t ?? topic).trim();
    if (!final || loading) return;
    setTopic(final);
    setLoading(true);
    setError(null);
    setPack(null);
    setRated(null);
    setRatingError(null);
    setPublishedChannels(new Set());
    try {
      const res = await fetch("/api/ai/publicidad", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({
          topic: final,
          folderFilter,
          tone: selectedTone.tone,
          tone_preset: selectedTone.id,
        }),
        signal: AbortSignal.timeout(70_000),
      });
      const body = await readJson(res);
      if (!res.ok || !body || body.error || !body.topic) {
        throw new Error(errorMessage(res.status, body));
      }
      setPack(body as Pack);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "TimeoutError") {
        setError("No hubo respuesta en 70 segundos. Revisa tu conexión e intenta de nuevo.");
      } else if (err instanceof TypeError) {
        setError("No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.");
      } else {
        setError(err instanceof Error ? err.message : "Error desconocido");
      }
    } finally {
      setLoading(false);
    }
  }

  // Copied posts carry the disclaimer; the story is too short for it.
  const igCaption = pack
    ? joinParts(pack.instagram_post.caption, pack.disclaimer, pack.instagram_post.hashtags.join(" "))
    : "";
  const articleCopy = pack ? joinParts(pack.articulo_corto, pack.disclaimer) : "";
  const fbCopy = pack
    ? joinParts(pack.facebook_post.texto, pack.facebook_post.cta, pack.disclaimer)
    : "";
  const eventId = pack?.eventId ?? undefined;
  const hasStrategy = Boolean(
    pack &&
      (pack.estrategia.objetivo ||
        pack.estrategia.angulo ||
        pack.estrategia.publico ||
        pack.estrategia.calendario_sugerido.length),
  );
  const hasStory = Boolean(pack?.instagram_historia.texto_pantalla || pack?.instagram_historia.texto_apoyo);

  const citationTitles =
    pack?.citations?.map((c) => c.title || "").filter(Boolean) || [];

  const publishedList = [...publishedChannels];

  async function sendRating(value: 1 | -1) {
    if (!pack || rated !== null) return;
    setRated(value);
    setRatingError(null);
    try {
      const res = await fetch("/api/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({
          rating: value,
          source: "publicidad",
          relatedEventId: eventId,
          topicOrQuestion: pack.topic,
          outputPreview: pack.articulo_corto,
          promptVersion: pack.prompt_version,
          ...(value === -1 && citationTitles.length
            ? { downvoted_sources: citationTitles, citationTitles }
            : {}),
        }),
      });
      if (!res.ok) throw new Error(errorMessage(res.status, await readJson(res)));
    } catch (err: unknown) {
      setRated(null);
      setRatingError(err instanceof Error ? err.message : "No se pudo guardar tu respuesta.");
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-8">
      <div>
        <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--color-bronze)]">
          Marketing · Corpus
        </p>
        <h1 className="mt-2 font-serif text-3xl text-slate-800">Publicidad</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--color-text-muted)]">
          Saca información del material de estudio (OsteoRAG) y genera estrategia,
          artículo corto, datos curiosos, tips en casa e historias / posts para
          Instagram y Facebook. No diagnostica ni inventa estudios.
        </p>
      </div>

      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-[0_2px_16px_rgba(0,0,0,0.04)]">
        <div className="mb-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFolderFilter(f.id)}
              className={`rounded-full px-3 py-1.5 text-[11px] uppercase tracking-wider transition ${
                folderFilter === f.id
                  ? "bg-[var(--color-bronze)] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="mb-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-bronze)]">
            Tono
          </p>
          <div className="flex flex-wrap gap-2">
            {PUBLICIDAD_TONE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setTonePreset(p.id)}
                title={p.tone}
                className={`rounded-full px-3 py-1.5 text-[12px] transition ${
                  tonePreset === p.id
                    ? "bg-[var(--color-bronze)] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`mb-4 rounded-xl px-3.5 py-2.5 text-[12px] ${
            hasClinicContact
              ? "border border-slate-100 bg-slate-50/80 text-slate-600"
              : "border border-amber-100 bg-amber-50/80 text-amber-900"
          }`}
        >
          {hasClinicContact ? (
            <p>
              <span className="font-medium text-slate-700">CTAs usarán:</span>{" "}
              {ctaParts.join(" · ")}
              {" · "}
              <Link
                href="/admin/configuracion"
                className="text-[var(--color-bronze)] underline-offset-2 hover:underline"
              >
                Editar en Configuración
              </Link>
            </p>
          ) : (
            <p className="flex flex-wrap items-start gap-1.5">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                Sin contacto en Configuración — los CTAs serán suaves (sin
                inventar teléfonos).{" "}
                <Link
                  href="/admin/configuracion"
                  className="font-medium text-[var(--color-bronze)] underline-offset-2 hover:underline"
                >
                  Añadir WhatsApp / Instagram
                </Link>
              </span>
            </p>
          )}
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => generate(s)}
              className="rounded-full border border-slate-200 px-3 py-1.5 text-[12px] text-slate-600 hover:border-[var(--color-bronze)] hover:text-[var(--color-bronze)] disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && generate()}
            placeholder="Ej. osteopatía visceral, kinesiotape lumbar…"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-[var(--color-bronze)] focus:bg-white focus:ring-2 focus:ring-[rgba(192,138,94,0.18)]"
          />
          <button
            type="button"
            onClick={() => generate()}
            disabled={loading || !topic.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--color-bronze)] px-6 py-3 text-sm font-medium text-white hover:bg-[var(--color-bronze-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Generando…
              </>
            ) : (
              <>
                <Sparkles size={16} /> Generar campaña
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-5 py-4 text-sm text-red-600">
          {error}
        </div>
      )}

      {pack && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <Megaphone size={16} className="text-[var(--color-bronze)]" />
            Tema: <span className="font-medium text-slate-800">{pack.topic}</span>
            {(pack.tone_preset || pack.tone) && (
              <span className="rounded-full bg-[rgba(192,138,94,0.12)] px-2 py-0.5 text-[10px] text-[var(--color-bronze)]">
                Tono:{" "}
                {PUBLICIDAD_TONE_PRESETS.find((p) => p.id === pack.tone_preset)
                  ?.label ||
                  pack.tone_preset ||
                  "personalizado"}
              </span>
            )}
            {pack.model && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">
                {pack.model}
                {pack.prompt_version ? ` · ${pack.prompt_version}` : ""}
              </span>
            )}
          </div>

          {hasSuspiciousFakePhone(pack) && (
            <div className="flex flex-wrap items-start gap-2 rounded-xl border border-amber-100 bg-amber-50/80 px-4 py-2.5 text-[12px] text-amber-900">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                Parece que un CTA incluye un teléfono tipo placeholder (555- /
                123-4567). Revisa antes de publicar — preferimos el contacto de{" "}
                <Link
                  href="/admin/configuracion"
                  className="font-medium text-[var(--color-bronze)] underline-offset-2 hover:underline"
                >
                  Configuración
                </Link>
                .
              </span>
            </div>
          )}

          {!!pack.warnings?.length && (
            <div className="rounded-xl border border-amber-100 bg-amber-50/80 px-4 py-3 text-[12px] text-amber-900">
              <p className="mb-1 flex items-center gap-1.5 font-medium">
                <AlertTriangle size={14} className="shrink-0" /> Revisa antes de publicar
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {pack.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {publishedList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50/80 px-4 py-2.5 text-[12px] text-emerald-800">
              <CheckCircle2 size={14} className="shrink-0" />
              <span className="font-medium">Marcado como publicado:</span>
              {publishedList.map((ch) => (
                <span
                  key={ch}
                  className="rounded-full bg-white px-2.5 py-0.5 text-[11px] ring-1 ring-emerald-100"
                >
                  {CHANNEL_LABELS[ch]}
                </span>
              ))}
            </div>
          )}

          {hasStrategy && (
            <Card title="Estrategia">
              <div className="space-y-2 text-sm text-slate-700">
                {pack.estrategia.objetivo && (
                  <p>
                    <span className="font-medium">Objetivo: </span>
                    {pack.estrategia.objetivo}
                  </p>
                )}
                {pack.estrategia.angulo && (
                  <p>
                    <span className="font-medium">Ángulo: </span>
                    {pack.estrategia.angulo}
                  </p>
                )}
                {pack.estrategia.publico && (
                  <p>
                    <span className="font-medium">Público: </span>
                    {pack.estrategia.publico}
                  </p>
                )}
                {!!pack.estrategia.calendario_sugerido?.length && (
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {pack.estrategia.calendario_sugerido.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            {pack.articulo_corto && (
              <Card
                title="Artículo / newsletter"
                copyText={articleCopy}
                eventId={eventId}
                channel="articulo"
                publishedChannels={publishedChannels}
                onPublished={onPublished}
              >
                <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-slate-700">
                  {pack.articulo_corto}
                </p>
              </Card>
            )}
            <div className="space-y-5">
              {!!pack.datos_curiosos?.length && (
                <Card title="Datos curiosos">
                  <ul className="space-y-2 text-sm text-slate-700">
                    {pack.datos_curiosos.map((d, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-bronze)]" />
                        {d}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {!!pack.tips_en_casa?.length && (
                <Card title="Cosas para hacer en casa">
                  <ul className="space-y-2 text-sm text-slate-700">
                    {pack.tips_en_casa.map((d, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        {d}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {hasStory && (
              <Card
                title="Historia Instagram"
                eventId={eventId}
                channel="ig_story"
                publishedChannels={publishedChannels}
                onPublished={onPublished}
                copyText={[
                  pack.instagram_historia.texto_pantalla,
                  pack.instagram_historia.texto_apoyo,
                  pack.instagram_historia.cta,
                ]
                  .filter(Boolean)
                  .join("\n")}
              >
                <p className="font-serif text-lg text-slate-800">
                  {pack.instagram_historia.texto_pantalla}
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  {pack.instagram_historia.texto_apoyo}
                </p>
                <p className="mt-3 text-[12px] font-medium text-[var(--color-bronze)]">
                  {pack.instagram_historia.cta}
                </p>
              </Card>
            )}
            {pack.instagram_post.caption && (
              <Card
                title="Post Instagram"
                copyText={igCaption}
                eventId={eventId}
                channel="ig_post"
                publishedChannels={publishedChannels}
                onPublished={onPublished}
              >
                <p className="whitespace-pre-wrap text-sm text-slate-700">
                  {pack.instagram_post.caption}
                </p>
                <p className="mt-3 text-[12px] text-slate-500">
                  {pack.instagram_post.hashtags.join(" ")}
                </p>
                {pack.instagram_post.idea_visual && (
                  <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[12px] text-slate-500">
                    Visual: {pack.instagram_post.idea_visual}
                  </p>
                )}
              </Card>
            )}
            {pack.facebook_post.texto && (
              <Card
                title="Post Facebook"
                eventId={eventId}
                channel="fb"
                publishedChannels={publishedChannels}
                onPublished={onPublished}
                copyText={fbCopy}
              >
                <p className="whitespace-pre-wrap text-sm text-slate-700">
                  {pack.facebook_post.texto}
                </p>
                <p className="mt-3 text-[12px] font-medium text-[var(--color-bronze)]">
                  {pack.facebook_post.cta}
                </p>
              </Card>
            )}
          </div>

          {!!pack.citations?.length && (
            <Card title="Fuentes del corpus">
              <ul className="space-y-1 text-[12px] text-slate-500">
                {pack.citations.slice(0, 8).map((c, i) => (
                  <li key={i}>
                    {c.title}
                    {c.source_folder ? ` · ${c.source_folder}` : ""}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="flex items-center gap-2">
            <span className="text-[12px] text-slate-500">¿Sirvió esta campaña?</span>
            <button
              type="button"
              disabled={rated !== null}
              onClick={() => void sendRating(1)}
              className={`rounded-lg border px-2.5 py-1 text-[12px] ${rated === 1 ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
            >
              <ThumbsUp size={12} className="inline" /> Sí
            </button>
            <button
              type="button"
              disabled={rated !== null}
              onClick={() => void sendRating(-1)}
              className={`rounded-lg border px-2.5 py-1 text-[12px] ${rated === -1 ? "border-red-300 bg-red-50 text-red-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
            >
              <ThumbsDown size={12} className="inline" /> No
            </button>
            {ratingError && <span className="text-[12px] text-red-600">{ratingError}</span>}
          </div>

          {eventId && (
            <OutcomeForm
              eventId={eventId}
              highlight={publishedList.length > 0}
            />
          )}

          {pack.disclaimer && (
            <p className="text-[11px] italic text-slate-400">{pack.disclaimer}</p>
          )}
        </div>
      )}
    </div>
  );
}
