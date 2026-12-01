/**
 * Whether next/image may optimize this URL.
 *
 * True for files in /public and for public objects in this project's
 * Supabase Storage (the host allowed in next.config.ts). Anything else —
 * an image pasted from another site, say — is passed through unoptimized
 * instead of failing with a 400.
 */
const supabaseBase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const supabasePublicPrefix = supabaseBase ? `${supabaseBase}/storage/v1/object/public/` : "";

export function canOptimizeImage(src: string): boolean {
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  return supabasePublicPrefix !== "" && src.startsWith(supabasePublicPrefix);
}
