"use client";

import Image from "next/image";
import { canOptimizeImage } from "@/lib/imageSrc";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import type { Service, ServiceTone } from "@/data/services";
import { useLanguage } from "@/context/LanguageContext";
import { useClinicSettings } from "@/context/ClinicSettingsContext";
import { formatPrice } from "@/lib/format";

const surfaceBadge: Record<ServiceTone, string> = {
  green: "bg-[var(--color-surface-green)] text-[var(--color-text)]",
  pink:  "bg-[var(--color-surface-pink)]  text-[var(--color-text)]",
  blue:  "bg-[var(--color-surface-blue)]  text-[var(--color-text)]",
};

interface ServiceCardProps {
  svc: Service;
  /** Load the photo right away. Only for a card that is in view on load. */
  eagerImage?: boolean;
}

export function ServiceCard({ svc, eagerImage = false }: ServiceCardProps) {
  const { lang } = useLanguage();
  const { settings } = useClinicSettings();
  const copy = lang === "es" ? svc.es : svc.en;
  // Badge label: last word of the localised service name
  const badgeLabel = copy.name.split(" ").at(-1) ?? copy.name;

  return (
    <div className="flex h-full flex-col gap-4 rounded-2xl bg-[var(--color-background)] p-8 shadow-[var(--shadow-sm)] transition-all duration-500 hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)]">

      {/* Image — falls back to a tinted placeholder when the service has no hero image */}
      <div className="relative -mx-8 -mt-8 mb-1 aspect-[16/10] overflow-hidden rounded-t-2xl">
        {svc.heroImage ? (
          // Lazy by default: cards below the fold or off-screen in the
          // carousel load only when they come near the viewport.
          <Image
            src={svc.heroImage}
            alt={copy.name}
            fill
            sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
            loading={eagerImage ? "eager" : "lazy"}
            fetchPriority={eagerImage ? "high" : "auto"}
            unoptimized={!canOptimizeImage(svc.heroImage)}
            className="object-cover"
          />
        ) : (
          <div
            className={`flex h-full w-full items-center justify-center font-serif text-5xl text-black/[0.08] ${surfaceBadge[svc.tone]}`}
          >
            {copy.name.charAt(0)}
          </div>
        )}
      </div>

      {/* Tone badge */}
      <span
        className={`self-start rounded-full px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.16em] ${surfaceBadge[svc.tone]}`}
      >
        {badgeLabel}
      </span>

      {/* Name */}
      <h3 className="font-serif text-2xl font-normal leading-[1.2] text-[var(--color-text)]">
        {copy.name}
      </h3>

      {/* Tagline */}
      <p className="font-serif text-base italic leading-[1.4] text-[var(--color-bronze)]">
        {copy.tagline}
      </p>

      {/* Description */}
      <p className="flex-1 text-sm leading-[1.6] text-[var(--color-text-muted)]">
        {copy.desc}
      </p>

      {/* Meta row: duration + price */}
      <div className="flex items-center justify-between border-t border-[rgba(30,41,59,0.08)] pt-4">
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--color-text-muted)]">
          <Clock size={14} strokeWidth={1.5} />
          {svc.duration}&nbsp;min
        </span>
        <span className="font-serif text-[22px] text-[var(--color-text)]">
          {formatPrice(Number(svc.price.replace(/,/g, '')), settings.currency)}
        </span>
      </div>

      {/* Ghost CTA — renders as <Link> (no nested button-in-anchor) */}
      <Link
        href={`/servicios/${svc.id}`}
        className="inline-flex items-center gap-2 py-2 font-sans text-sm uppercase tracking-widest text-[var(--color-text)] transition-colors duration-300 hover:text-[var(--color-bronze)]"
      >
        {lang === "es" ? "Reservar" : "Book"} <ArrowRight size={14} strokeWidth={1.5} />
      </Link>

    </div>
  );
}
