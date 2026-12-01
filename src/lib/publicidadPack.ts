/**
 * Shape and checks for the Publicidad pack the model returns.
 *
 * The model's JSON is never trusted as is: every field is coerced to the
 * type the page expects (a string list sent as one string, a number where
 * text belongs…), so a malformed answer shows up as an empty card instead
 * of crashing the page. Pure functions: safe on server and client.
 */

export interface PublicidadPack {
  estrategia: {
    objetivo: string;
    angulo: string;
    publico: string;
    calendario_sugerido: string[];
  };
  articulo_corto: string;
  datos_curiosos: string[];
  tips_en_casa: string[];
  instagram_historia: { texto_pantalla: string; texto_apoyo: string; cta: string };
  instagram_post: { caption: string; hashtags: string[]; idea_visual: string };
  facebook_post: { texto: string; cta: string };
  disclaimer: string;
}

/** Instagram's limit since December 2025. */
export const MAX_HASHTAGS = 5;

export const DEFAULT_DISCLAIMER =
  "Contenido informativo. No sustituye una valoración profesional.";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

/** A list of strings; a single string is split into lines. */
function list(value: unknown, max: number): string[] {
  const items = Array.isArray(value)
    ? value.map(text)
    : typeof value === "string"
      ? value.split(/\n+/).map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
      : [];
  return items.filter(Boolean).slice(0, max);
}

function hashtagList(value: unknown): { tags: string[]; dropped: number } {
  const raw = Array.isArray(value)
    ? value.map(text)
    : typeof value === "string"
      ? value.split(/[\s,]+/)
      : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of raw) {
    const word = item.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    tags.push(`#${word}`);
  }
  return { tags: tags.slice(0, MAX_HASHTAGS), dropped: Math.max(0, tags.length - MAX_HASHTAGS) };
}

const PROMISE_RE =
  /(?<!\p{L})(cura|curan|curar|curará|elimina|eliminar|garantiza|garantizado|garantizados|milagro|milagroso|milagrosa|100\s?%)(?!\p{L})/giu;
/** A negation up to two words before the match, in the same sentence: "sin pretender curar", "no cura". */
const NEGATED_RE =
  /(?:^|[^\p{L}])(no|sin|ni|nunca|jamás|pretende|pretender|pretendemos)(?:[^\p{L}.!?;]+\p{L}+){0,2}[^\p{L}.!?;]*$/iu;

/** True when the text promises results; negated mentions don't count. */
function promisesResults(text: string): boolean {
  for (const match of text.matchAll(PROMISE_RE)) {
    const before = text.slice(Math.max(0, match.index - 40), match.index);
    if (!NEGATED_RE.test(before)) return true;
  }
  return false;
}

const PERSONAL_RE = /¿\s*(sufres|padeces|te duele|tienes dolor)/i;

/** Coerces the model's JSON and lists what Katya should check before posting. */
export function normalizePack(raw: unknown): { pack: PublicidadPack; warnings: string[] } {
  const root = record(raw);
  const estrategia = record(root.estrategia);
  const historia = record(root.instagram_historia);
  const igPost = record(root.instagram_post);
  const fbPost = record(root.facebook_post);
  const { tags, dropped } = hashtagList(igPost.hashtags);

  const pack: PublicidadPack = {
    estrategia: {
      objetivo: text(estrategia.objetivo),
      angulo: text(estrategia.angulo),
      publico: text(estrategia.publico),
      calendario_sugerido: list(estrategia.calendario_sugerido, 5),
    },
    articulo_corto: text(root.articulo_corto),
    datos_curiosos: list(root.datos_curiosos, 5),
    tips_en_casa: list(root.tips_en_casa, 4),
    instagram_historia: {
      texto_pantalla: text(historia.texto_pantalla),
      texto_apoyo: text(historia.texto_apoyo),
      cta: text(historia.cta),
    },
    instagram_post: {
      caption: text(igPost.caption),
      hashtags: tags,
      idea_visual: text(igPost.idea_visual),
    },
    facebook_post: { texto: text(fbPost.texto), cta: text(fbPost.cta) },
    disclaimer: text(root.disclaimer) || DEFAULT_DISCLAIMER,
  };

  const warnings: string[] = [];
  const allText = JSON.stringify(pack);
  if (/tijuana/i.test(allText)) {
    warnings.push("Menciona Tijuana, pero la clínica está en Tecate. Corrígelo antes de publicar.");
  }
  if (promisesResults(allText)) {
    warnings.push("Hay frases que suenan a promesa de resultados (cura, elimina, garantiza). Suavízalas antes de publicar.");
  }
  if (PERSONAL_RE.test(allText)) {
    warnings.push("Hay preguntas tipo «¿Sufres de…?». Si pagas el anuncio en Meta, lo pueden rechazar.");
  }
  if (dropped > 0) {
    warnings.push(`Se quitaron ${dropped} hashtags: Instagram acepta máximo ${MAX_HASHTAGS}.`);
  }
  return { pack, warnings };
}
