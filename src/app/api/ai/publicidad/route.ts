import { NextResponse } from "next/server";
import {
  GroqUnavailableError,
  PUBLICIDAD_PROMPT_VERSION,
  groqChatWithFallback,
  logMarketingEvent,
} from "@/lib/ai-learning";
import { toneForPreset } from "@/lib/publicidadTone";
import {
  getOsteoAuthHeaders,
  invalidateOsteoAuthCache,
  parseJsonSafe,
} from "@/lib/osteoragClient";
import { createClient } from "@supabase/supabase-js";
import { requireStaffSession } from "@/lib/requireStaffSession";
import { instagramHandleFromUrl } from "@/lib/clinicSettings";
import { normalizePack } from "@/lib/publicidadPack";

export const runtime = "nodejs";
export const maxDuration = 60;

type FolderFilter = "escuela" | "libros" | "tesis" | "all";
const FOLDER_FILTERS: readonly FolderFilter[] = ["all", "escuela", "libros", "tesis"];

/** Time budget inside Vercel's 60 s limit. */
const REQUEST_BUDGET_MS = 55_000;
const CORPUS_TIMEOUT_MS = 20_000;
/** Kept free for Groq when the corpus call is slow. */
const GROQ_RESERVE_MS = 22_000;
const GROQ_TIMEOUT_MS = 25_000;
const CORPUS_CHARS = 4_000;

type Stage = "osteorag_auth" | "corpus" | "groq" | "parse";

/** A failure with the stage it happened in and a message Katya can act on. */
class StageError extends Error {
  readonly stage: Stage;
  readonly httpStatus: number;
  readonly detail: string;
  readonly upstreamStatus: number | undefined;
  constructor(
    stage: Stage,
    userMessage: string,
    httpStatus: number,
    detail: string,
    upstreamStatus?: number,
  ) {
    super(userMessage);
    this.stage = stage;
    this.httpStatus = httpStatus;
    this.detail = detail;
    this.upstreamStatus = upstreamStatus;
  }
}

const RETRY_LATER = "Intenta de nuevo; si se repite, avísale a Frank.";

function env(name: string): string {
  return String(process.env[name] ?? "").trim();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
}

type ClinicContact = {
  line: string;
  whatsapp: string | null;
  email: string | null;
  igHandle: string | null;
  hasContact: boolean;
};

async function clinicContact(): Promise<ClinicContact> {
  const empty: ClinicContact = {
    line: "",
    whatsapp: null,
    email: null,
    igHandle: null,
    hasContact: false,
  };
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return empty;
  try {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await supabase
      .from("clinic_settings")
      .select("whatsapp_number, contact_email, instagram_url, facebook_url")
      .eq("id", 1)
      .maybeSingle();
    if (!data) return empty;
    const whatsapp = String(data.whatsapp_number || "").trim() || null;
    const email = String(data.contact_email || "").trim() || null;
    const igUrl = String(data.instagram_url || "").trim() || null;
    const igHandle = instagramHandleFromUrl(igUrl);
    const facebook = String(data.facebook_url || "").trim() || null;
    const parts: string[] = [];
    if (whatsapp) parts.push(`WhatsApp: ${whatsapp}`);
    if (email) parts.push(`Email: ${email}`);
    if (igHandle) parts.push(`Instagram: ${igHandle}`);
    else if (igUrl) parts.push(`Instagram: ${igUrl}`);
    if (facebook) parts.push(`Facebook: ${facebook}`);
    return {
      line: parts.join(" · "),
      whatsapp,
      email,
      igHandle,
      hasContact: Boolean(whatsapp || email || igHandle || igUrl),
    };
  } catch {
    return empty;
  }
}

type Citation = { title?: string; source_folder?: string };

function citationList(value: unknown): Citation[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const r = asRecord(item);
    return {
      title: typeof r.title === "string" ? r.title : undefined,
      source_folder: typeof r.source_folder === "string" ? r.source_folder : undefined,
    };
  });
}

/**
 * Asks the OsteoRAG Worker for material on the topic. On a 401 (stale
 * cached token) it logs in again and retries once.
 */
async function askCorpus(
  topic: string,
  folderFilter: FolderFilter,
  deadline: number,
): Promise<{ answer: string; citations: Citation[] }> {
  const message = [
    "Eres un asistente de estudio osteopático / masaje / kinesiotape con corpus citado.",
    "NO diagnostiques ni inventes. Extrae hechos útiles, definiciones, tips seguros de autocuidado en casa, curiosidades ancladas al material.",
    `Tema: ${topic}`,
    "Devuelve un resumen denso con: qué es, beneficios generales (sin promesas médicas), datos curiosos del material, y 2–4 ideas de cosas suaves para hacer en casa si el corpus lo permite.",
    "Si no hay suficiente material, dilo.",
  ].join("\n\n");

  for (let attempt = 0; attempt < 2; attempt++) {
    const auth = await getOsteoAuthHeaders();
    if (!auth.ok) {
      throw new StageError(
        "osteorag_auth",
        `No se pudo entrar a la biblioteca de estudio (OsteoRAG). ${RETRY_LATER}`,
        auth.status === 401 ? 502 : 503,
        auth.error,
        auth.status,
      );
    }

    const timeout = Math.min(CORPUS_TIMEOUT_MS, deadline - Date.now() - GROQ_RESERVE_MS);
    if (timeout < 3_000) {
      throw new StageError("corpus", "La biblioteca de estudio tardó demasiado. Intenta de nuevo en un minuto.", 504, "no time left for corpus");
    }

    let upstream: Response;
    try {
      upstream = await fetch(`${auth.base}/api/chat`, {
        method: "POST",
        headers: auth.headers,
        body: JSON.stringify({ message, folderFilter }),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      throw new StageError(
        "corpus",
        isTimeout(err)
          ? "La biblioteca de estudio tardó demasiado en responder. Intenta de nuevo en un minuto."
          : `No hubo conexión con la biblioteca de estudio. ${RETRY_LATER}`,
        504,
        err instanceof Error ? `${err.name}: ${err.message}` : String(err),
      );
    }

    if (upstream.status === 401 && attempt === 0) {
      invalidateOsteoAuthCache();
      continue;
    }

    const bodyText = await upstream.text();
    const json = asRecord(parseJsonSafe(bodyText));
    if (!upstream.ok) {
      throw new StageError(
        "corpus",
        `La biblioteca de estudio respondió con error (${upstream.status}). ${RETRY_LATER}`,
        502,
        (typeof json.error === "string" ? json.error : bodyText).slice(0, 300),
        upstream.status,
      );
    }
    return {
      answer: typeof json.answer === "string" ? json.answer : "",
      citations: citationList(json.citations),
    };
  }
  throw new StageError("corpus", `La biblioteca de estudio rechazó el acceso. ${RETRY_LATER}`, 502, "401 after re-login", 401);
}

function buildSystemPrompt(tone: string, contact: ClinicContact): string {
  const ctaRules = contact.hasContact
    ? [
        "Reglas de CTA (obligatorias):",
        contact.whatsapp
          ? `- Prefiere WhatsApp (${contact.whatsapp}) en los CTAs cuando haga falta un canal de contacto.`
          : "- No hay WhatsApp en configuración; no inventes uno.",
        !contact.whatsapp && contact.email
          ? `- Si no hay WhatsApp, usa el email (${contact.email}).`
          : "",
        !contact.whatsapp && !contact.email && contact.igHandle
          ? `- Si no hay WhatsApp ni email, usa Instagram ${contact.igHandle}.`
          : "",
        contact.igHandle
          ? `- En piezas de Instagram puedes mencionar ${contact.igHandle} (handle real).`
          : "- No hay handle de Instagram configurado; no inventes @handles.",
        "- NUNCA inventes teléfonos, WhatsApp, emails ni handles.",
      ]
        .filter(Boolean)
        .join("\n")
    : [
        "Reglas de CTA (obligatorias):",
        "- No hay contacto en Configuración: CTA suave sin inventar números.",
        '- Usa frases como "Agenda en la clínica", "Reserva en la web" o "Escríbenos por DM".',
        "- NUNCA inventes teléfonos, WhatsApp, emails ni handles.",
      ].join("\n");

  return `
Eres la estratega de contenido de Katya Heras, clínica de osteopatía y terapia manual en Tecate, Baja California, cerca de la frontera con San Diego.
Servicios: osteopatía estructural y visceral, masaje terapéutico (incluido masaje tailandés) y kinesiotape / vendaje neuromuscular.

Material: usa SOLO los hechos del material de estudio que te paso. No inventes estudios ni cifras, y no agregues consejos genéricos (agua, dieta, horas de sueño) que no estén en el material. No digas que algo está comprobado científicamente si el material no lo dice.

Ubicación: la clínica está en Tecate, B.C. Nunca escribas "Tijuana" ni uses hashtags de Tijuana.

Tono: ${tone}. Español de México, tuteo respetuoso. Clínico, cálido y claro. Sin frases de spa ("consiéntete", "desconéctate", "paz interior", "energía", "detox").

Reglas de salud (publicidad en México y anuncios de Meta), obligatorias:
- No prometas curar, eliminar ni garantizar resultados, ni des plazos ("en una sesión"). Usa "puede ayudar", "apoya", "favorece".
- No digas que trata o cura enfermedades. No diagnostiques.
- No uses testimonios de pacientes, casos ni "antes y después", y no los propongas en el calendario.
- No le digas al lector que tiene un padecimiento ni le preguntes si lo tiene ("¿Sufres de…?", "tu dolor de espalda"). Habla en general o en tercera persona ("cuando la zona lumbar se tensa…").
- Tips en casa: solo si el material los respalda y son seguros para cualquier adulto; sin cantidades ni ejercicios intensos.

Contacto real de la clínica (úsalo SOLO en CTAs): ${contact.line || "ninguno configurado; no pongas teléfono ni email"}.
${ctaRules}

Devuelve JSON estricto con:
- "estrategia": { "objetivo": string, "angulo": string, "publico": string (sin atribuirle padecimientos), "calendario_sugerido": string[] (3–5 ideas de posts para la semana, sin testimonios) }
- "articulo_corto": string (120–180 palabras, estilo blog de clínica)
- "datos_curiosos": string[] (2–4, sacados del material; si no hay, [])
- "tips_en_casa": string[] (2–3, del material; si no hay, [])
- "instagram_historia": { "texto_pantalla": string (máx. 90 caracteres), "texto_apoyo": string (1–2 líneas), "cta": string (máx. 45 caracteres) }
- "instagram_post": { "caption": string (máx. 600 caracteres; la idea principal en los primeros 110), "hashtags": string[] (3–5, específicos del tema), "idea_visual": string (sin fotos de stock de spa) }
- "facebook_post": { "texto": string (120–220 palabras, conversacional), "cta": string }
- "disclaimer": string (una línea: contenido informativo, no sustituye una valoración profesional)

Responde SOLO con JSON válido.
`;
}

/**
 * Publicidad: corpus (OsteoRAG) → estrategia + piezas redes (Groq).
 * Every failure after the staff check is logged as a generate_error event.
 */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const deadline = startedAt + REQUEST_BUDGET_MS;

  if (!(await requireStaffSession(request))) {
    return NextResponse.json(
      { error: "Tu sesión venció o no tiene permiso. Vuelve a iniciar sesión." },
      { status: 401 },
    );
  }

  const body = asRecord(await request.json().catch(() => null));
  const topic = String(body.topic || "").trim();
  const folderParam = String(body.folderFilter || "all");
  const folderFilter: FolderFilter =
    FOLDER_FILTERS.find((f) => f === folderParam) ?? "all";
  const tonePresetId = String(body.tone_preset || body.tonePreset || "").trim();
  const preset = toneForPreset(tonePresetId);
  const tone = String(
    body.tone || preset?.tone || "cálido, cercano, humano; sin exagerar promesas",
  )
    .trim()
    .slice(0, 300);
  const resolvedPresetId = preset?.id ?? (tonePresetId || null);

  if (!topic || topic.length < 3) {
    return NextResponse.json(
      { error: "Escribe un tema (ej. osteopatía visceral)." },
      { status: 400 },
    );
  }
  if (topic.length > 200) {
    return NextResponse.json({ error: "Tema demasiado largo." }, { status: 400 });
  }

  const groqKey = env("GROQ_API_KEY");
  if (!groqKey) {
    return NextResponse.json(
      { error: "Falta GROQ_API_KEY en el servidor. Avísale a Frank." },
      { status: 503 },
    );
  }

  let lastModel: string | null = null;
  try {
    const [corpus, contact] = await Promise.all([
      askCorpus(topic, folderFilter, deadline),
      clinicContact(),
    ]);

    // Thin material: lower the temperature and tell the model to stay general.
    const lowGrounding =
      corpus.citations.length === 0 ||
      corpus.answer.trim().length < 300 ||
      /no (hay|encontr[ée]|tengo) (suficiente )?(material|información)/i.test(corpus.answer);

    const citationTitles = corpus.citations
      .map((c) => c.title || "")
      .filter(Boolean);

    const userPrompt = [
      `Tema: ${topic}`,
      lowGrounding
        ? "AVISO: el material sobre este tema es escaso. No agregues datos que no estén abajo; deja datos_curiosos y tips_en_casa vacíos y escribe de forma general, sin cifras."
        : "",
      `Material del corpus (con citas implícitas en el texto):\n${corpus.answer.slice(0, CORPUS_CHARS)}`,
      `Citas disponibles (títulos): ${JSON.stringify(citationTitles.slice(0, 12))}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    let raw: string;
    try {
      const result = await groqChatWithFallback({
        apiKey: groqKey,
        temperature: lowGrounding ? 0.2 : 0.55,
        json: true,
        timeoutMs: GROQ_TIMEOUT_MS,
        deadline,
        reasoningEffort: "low",
        maxCompletionTokens: 3_000,
        messages: [
          { role: "system", content: buildSystemPrompt(tone, contact) },
          { role: "user", content: userPrompt },
        ],
      });
      raw = result.raw;
      lastModel = result.model;
    } catch (err) {
      if (err instanceof GroqUnavailableError) {
        lastModel = err.lastModel;
        const keyRejected = err.status === 401 || err.status === 403;
        throw new StageError(
          "groq",
          keyRejected
            ? "El generador de textos no acepta la clave del servidor. Avísale a Frank."
            : "El generador de textos está saturado o no respondió a tiempo. Espera un minuto y vuelve a intentar.",
          keyRejected ? 502 : 503,
          err.message,
          err.status,
        );
      }
      throw err;
    }

    const parsed = parseJsonSafe(raw);
    if (!parsed || typeof parsed !== "object") {
      throw new StageError("parse", "La respuesta del generador llegó incompleta. Intenta de nuevo.", 502, raw.slice(0, 300));
    }
    const { pack, warnings } = normalizePack(parsed);
    if (lowGrounding) {
      warnings.unshift(
        "Había poco material de estudio sobre este tema, así que el texto es más general. Revísalo antes de publicar.",
      );
    }

    const eventId = await logMarketingEvent({
      event_type: "generate",
      topic,
      folder_filter: folderFilter,
      prompt_version: PUBLICIDAD_PROMPT_VERSION,
      model: lastModel,
      output_draft: JSON.stringify({
        articulo_corto: pack.articulo_corto,
        estrategia: pack.estrategia,
        instagram_post: pack.instagram_post,
        facebook_post: pack.facebook_post,
      }),
      citation_titles: citationTitles,
      meta: {
        tone,
        tone_preset: resolvedPresetId,
        has_clinic_contact: contact.hasContact,
        ig_handle: contact.igHandle,
        low_grounding: lowGrounding,
        warnings,
        duration_ms: Date.now() - startedAt,
      },
    });

    // Server-owned fields go last so nothing in the pack can replace them.
    return NextResponse.json({
      ...pack,
      topic,
      folderFilter,
      corpusPreview: corpus.answer.slice(0, 500),
      citations: corpus.citations,
      lowGrounding,
      warnings,
      eventId,
      model: lastModel,
      prompt_version: PUBLICIDAD_PROMPT_VERSION,
      tone,
      tone_preset: resolvedPresetId,
    });
  } catch (err) {
    const stageErr =
      err instanceof StageError
        ? err
        : new StageError(
            "parse",
            `Algo falló al generar la campaña. ${RETRY_LATER}`,
            500,
            err instanceof Error ? `${err.name}: ${err.message}` : String(err),
          );
    console.error("publicidad", stageErr.stage, stageErr.detail);
    await logMarketingEvent({
      event_type: "generate_error",
      topic,
      folder_filter: folderFilter,
      prompt_version: PUBLICIDAD_PROMPT_VERSION,
      model: lastModel,
      output_draft: `Falló en ${stageErr.stage}: ${stageErr.detail.slice(0, 200)}`,
      meta: {
        stage: stageErr.stage,
        upstream_status: stageErr.upstreamStatus ?? null,
        detail: stageErr.detail.slice(0, 300),
        duration_ms: Date.now() - startedAt,
        tone_preset: resolvedPresetId,
      },
    });
    return NextResponse.json(
      { error: stageErr.message, stage: stageErr.stage },
      { status: stageErr.httpStatus },
    );
  }
}
