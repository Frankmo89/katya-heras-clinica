"use client";

import { useEffect, useRef, useState } from "react";

export type HeroVideoSource = {
  src: string;
  /** CSS media query — e.g. "(max-width: 767px)" so phones skip desktop files */
  media?: string;
  type?: string;
};

export type HeroVideoProps = {
  sources: HeroVideoSource[];
  poster: string;
  className?: string;
};

/** Subset of the Network Information API (not in TypeScript's DOM types). */
type NetworkInformationLike = { saveData?: boolean; effectiveType?: string };

/**
 * Content-agnostic full-bleed hero video.
 * Parent supplies sources + poster; this component owns:
 * - loading order: the poster paints first (it is the LCP image) and the
 *   video is attached only after the page has loaded. A `<video autoPlay>`
 *   downloads the whole MP4 at once whatever `preload` says, so attaching
 *   it later is what keeps it from competing with the page.
 * - data saver / 2G: poster only
 * - muted via ref + defaultMuted (React `muted` alone is unreliable on iOS)
 * - programmatic play() with catch → static poster fallback (no native play button)
 * - prefers-reduced-motion → poster only
 */
export function HeroVideo({ sources, poster, className }: HeroVideoProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  // iOS Low Power Mode / data saver reject play() and leave a native play-button
  // overlay on the poster — looks broken. Fall back to a plain <img> instead.
  const [videoFailed, setVideoFailed] = useState(false);
  const [pageLoaded, setPageLoaded] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduceMotion(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // Wait for the page's own load event, then for an idle moment.
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    if (
      connection?.saveData ||
      connection?.effectiveType === "slow-2g" ||
      connection?.effectiveType === "2g"
    ) {
      return; // keep the poster
    }

    let cancelled = false;
    let idleId: number | undefined;
    let timeoutId: number | undefined;
    const allow = () => {
      if (!cancelled) setPageLoaded(true);
    };
    const schedule = () => {
      // Safari has no requestIdleCallback; fall back to a short timeout.
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(allow, { timeout: 2000 });
      } else {
        timeoutId = window.setTimeout(allow, 300);
      }
    };

    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("load", schedule);
      if (idleId !== undefined && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, []);

  const showVideo = sources.length > 0 && pageLoaded && !reduceMotion && !videoFailed;
  // Stable key so changing source list remounts and re-attempts play
  const sourcesKey = sources.map((s) => `${s.media ?? ""}:${s.src}`).join("|");

  useEffect(() => {
    if (!showVideo) return;
    const video = videoRef.current;
    if (!video) return;

    // React's `muted` prop alone is unreliable on iOS Safari for autoplay policy —
    // set muted / defaultMuted on the DOM node (and the HTML attribute) before play().
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute("muted", "");
    video.playsInline = true;

    const attempt = video.play();
    if (attempt !== undefined) {
      attempt.catch(() => setVideoFailed(true));
    }
  }, [showVideo, sourcesKey]);

  if (!showVideo) {
    return (
      // Plain <img>: the same URL is the <video> poster, so the swap to the
      // video shows no flash. fetchPriority because this is the LCP image.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={poster}
        alt=""
        className={className}
        aria-hidden
        fetchPriority="high"
        decoding="async"
      />
    );
  }

  return (
    <video
      ref={videoRef}
      className={className}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      poster={poster}
      aria-hidden
      controls={false}
      disablePictureInPicture
      // Decorative background — no keyboard focus
      tabIndex={-1}
    >
      {sources.map((s) => (
        <source
          key={`${s.media ?? "default"}-${s.src}`}
          src={s.src}
          type={s.type ?? "video/mp4"}
          {...(s.media ? { media: s.media } : {})}
        />
      ))}
    </video>
  );
}
