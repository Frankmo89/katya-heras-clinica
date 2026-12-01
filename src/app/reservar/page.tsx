import { createClient } from "@supabase/supabase-js";
import { mapDbService, type DbService } from "@/data/services";
import { ReservarFlow } from "./ReservarFlow";

export const metadata = {
  title: "Reservar cita · Katya Heras Clínica de Osteopatía",
  description:
    "Agenda tu sesión de osteopatía o masaje clínico en Tecate, B.C. Elige servicio, fecha y hora en tres pasos.",
};

// Server-rendered so step 1 (the service list) is in the first HTML. Before,
// the whole flow waited for the browser behind a Suspense fallback of null,
// so the footer jumped down when the page appeared (Lighthouse CLS 0.76 on
// mobile). Reading searchParams makes this page render per request, which
// also keeps the active-service list current.
export default async function ReservarPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { service } = await searchParams;
  const requestedServiceId = typeof service === "string" && service !== "" ? service : null;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );

  const { data, error } = await supabase
    .from("services")
    .select("id, title_es, title_en, subtitle_es, subtitle_en, description_es, description_en, duration_minutes, price, tone")
    .eq("is_active", true)
    .order("created_at");

  if (error) console.error("[reservar] Error fetching services:", error.message);

  const services = (data ?? []).map((row) => mapDbService(row as DbService));

  return <ReservarFlow services={services} requestedServiceId={requestedServiceId} />;
}
