# Hero media assets (Fase 2 — Clip 01)

Real footage from Katya's Swedish massage practice video (prone back massage, no patient face).
Wired into `HomeHeroSection` → `HeroVideo` via the paths below.

## Files

| File | Role |
|------|------|
| `hero-mobile.mp4` | Mobile `<source>` — **native vertical** (no landscape crop), ~720×1292 |
| `hero-desktop.mp4` | Desktop `<source>` — **style B** only: vertical footage centered, left/right filled with heavily blurred enlarged same frame (no A-crop, no A/B toggle) |
| `hero-poster.webp` | Poster + reduced-motion / autoplay-failure fallback |

## Trim / encode notes (Fase 2)

- **Source:** Swedish practice video `ed3d3584ecd869413c9a9374e4f4f0b750619e5a5d69922230270943e7d51f93.mp4` (~176s, 1080×1920, HEVC)
- **Trim used:** **84.0s – 100.0s** (16s hands-on-back loop; Katya alone, teacher enters at ~100s)
- **Codec:** H.264 (`libx264`), **no audio** (`-an`), `yuv420p`, `+faststart`
- **Mobile:** native vertical, width ≤720, target **&lt;3 MB**
- **Desktop:** 1280×720 style-B blur fill, target **&lt;8 MB**
- **Poster:** still from ~86s of source (2s into trim)

## Compression targets

- Mobile: under **1 MB**, **540 px** wide
- Desktop: under **1 MB**, 1280×720
- Prefer short loops (≈10–20 s) so autoplay stays reliable on cellular

### Web re-encode (2026-11-30)

Lighthouse measured the 2.7 MB mobile file as half of the home page's weight. Both files were re-encoded from the previous versions (same 16 s loop, no visible difference behind the hero scrim):

```bash
ffmpeg -i hero-mobile.mp4  -an -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -vf "scale=540:-2" -movflags +faststart hero-mobile.mp4   # 2.7 MB → 677 KB
ffmpeg -i hero-desktop.mp4 -an -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart hero-desktop.mp4                    # 3.1 MB → 781 KB
```

`HeroVideo` also attaches the video only after the page's load event, so the poster is what paints first; data-saver and 2G connections keep the poster only.

## Example ffmpeg (reference)

```bash
# Mobile — native vertical
ffmpeg -ss 84 -t 16 -i ed3d3584ecd869413c9a9374e4f4f0b750619e5a5d69922230270943e7d51f93.mp4 -an -c:v libx264 -pix_fmt yuv420p \
  -vf "scale=720:-2" -crf 27 -movflags +faststart public/hero/hero-mobile.mp4

# Desktop — style B blurred-background fill
ffmpeg -ss 84 -t 16 -i ed3d3584ecd869413c9a9374e4f4f0b750619e5a5d69922230270943e7d51f93.mp4 -an -c:v libx264 -pix_fmt yuv420p \
  -filter_complex "\
[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,gblur=sigma=56[bg];\
[0:v]scale=-2:720[fg];\
[bg][fg]overlay=(W-w)/2:(H-h)/2:format=auto,format=yuv420p" \
  -crf 22 -movflags +faststart public/hero/hero-desktop.mp4

# Poster
ffmpeg -ss 86 -i ed3d3584ecd869413c9a9374e4f4f0b750619e5a5d69922230270943e7d51f93.mp4 -frames:v 1 -vf "scale=720:-2" \
  -c:v libwebp -quality 85 public/hero/hero-poster.webp
```
