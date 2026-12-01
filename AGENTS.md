# Project AI Agent Rules — Katya Heras Clinic

> **STOP.** This is NOT the Next.js from your training data. Read `node_modules/next/dist/docs/` before writing any routing, data-fetching, or metadata code. Breaking changes exist.

---

## Git workflow

**All work happens on `dev`. Never commit or push to `master` without explicit approval.** `dev` builds as a Vercel preview, not production — push there freely. Before merging `dev` into `master`, give the user the preview URL to test and list any SQL migrations they must run first. Merge to `master` only when the user explicitly says so.

---

## Katya's agent — content edits only

If you are working for **Katya** (the clinic owner), these rules override the Git workflow above. Frank maintains the code and is the only one who merges and releases.

### First: is it a code change at all?
Most content lives in the database and Katya edits it herself at `/admin`, with no code:
- Services (names, descriptions, prices, duration, photos, English text): `/admin/servicios`
- Hero title and subtitle, "Nosotros" text and photos, testimonials, address, WhatsApp, Instagram: `/admin/configuracion`
- Clinic hours, closed days, blocked hours, booking rules: `/admin/configuracion`
- Products: `/admin/tienda`

If the change is one of these, tell Katya where to make it in `/admin` and stop.

### What you may change in code
- Text inside the `COPY` / `copy` objects of these files, in both Spanish and English:
  - `src/components/ui/HomeHeroSection.tsx`, `HomeServicesSection.tsx`, `HomePhilosophySection.tsx`, `HomeLocationSection.tsx`, `SiteFooter.tsx`
  - `src/app/nosotros/NosotrosContent.tsx`
  - `src/app/servicios/ServiciosContent.tsx`, `src/app/servicios/[id]/ServiceDetailContent.tsx`
  - `src/app/tienda/TiendaContent.tsx`
- Images in `public/`: JPG or WebP, under 500 KB each. Replace a file with the same name, or add a new one.
- Small Tailwind class changes (spacing, size, alignment) in the files above.

### What you must not change
- Anything else, including: `supabase/`, `src/app/api/`, `src/app/admin/`, `src/lib/`, `src/context/`, `src/proxy.ts`, `src/app/globals.css`, `next.config.ts`, `package.json`, `package-lock.json`, `vercel.json`, `.env*`, `AGENTS.md`, `CLAUDE.md`.
- No logic: no new imports, hooks, props, data fetching, or components.
- No Supabase settings, SQL, or migrations.

If a request needs any of this, stop and tell Katya to ask Frank.

### How to submit
1. Start from the latest `dev`: `git checkout dev && git pull`.
2. Create a branch: `katya/<short-description>` (for example `katya/hero-text`).
3. Make one change per branch. Change Spanish and English together; if you don't have the English text, ask Katya.
4. Push the branch and open a pull request **into `dev`**. Describe the change in plain Spanish and add a before/after screenshot for visual changes.
5. Never push to `dev` or `master`, never open a pull request into `master`, and never merge a pull request. Frank reviews, merges, and releases.

### Content rules
- The clinic is in **Tecate, B.C.** Never write "Tijuana" in visible text.
- Keep the tone clinical, warm, and clear. Avoid spa clichés.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15, App Router, Turbopack |
| Language | TypeScript 5, strict mode |
| Styling | Tailwind CSS 4 |
| Database | Supabase — PostgreSQL (RLS enforced) |
| Storage | Supabase Storage (signed public URLs) |
| State | React Context only — no Redux, no Zustand |

---

## Component Model

- **Default to Server Components.** Every file in `src/app/` is a server component unless it requires interactivity.
- **Add `"use client"` only when the component uses:** `useState`, `useEffect`, `useLayoutEffect`, `useRef`, event handlers, browser APIs, or any React context hook.
- **Never mix concerns.** If a server component needs to pass interactive behavior to a child, extract a dedicated `"use client"` leaf component — do not promote the whole tree.
- Layouts in `src/app/admin/layout.tsx` and `src/app/layout.tsx` are the correct place to provide context. Do not add providers inside pages.

---

## Supabase Rules

- **Never expose `SUPABASE_SERVICE_ROLE_KEY` in any file that is or could become a client component.** It belongs only in `src/app/api/` route handlers.
- **Always depend on RLS** for data protection. Do not replicate access control in application code.
- The **`clinic_settings` table always has exactly one row (`id = 1`).** Query it with `.eq("id", 1).single()`. Never insert; always `UPDATE ... WHERE id = 1`.
- **JSONB columns** (`testimonials_list`, `history_records`): always define and validate types before rendering. The `Testimonial` type is exported from `src/components/ui/TestimonialCarousel.tsx`. Use it.
- **Migrations** live in `supabase/migrations/` as sequentially numbered SQL files (`0001_...` → `0017_...`). New migrations must continue the sequence and use `IF NOT EXISTS` / `IF EXISTS` guards so they are safe to replay.

---

## TypeScript

- **Never use `any`.** Define explicit interfaces for every Supabase response and component prop.
- Type Supabase payloads at the call site — do not cast with `as`.
- Prefer `type` for unions and aliases; use `interface` for extensible component props.

---

## Tailwind CSS

- **Mobile-first always.** Base styles target mobile; use `md:` and `lg:` to scale up. Never write desktop-first overrides.
- Standard scale values are preferred. Arbitrary values (`text-[clamp(...)]`, `max-w-[1200px]`, `px-[22px]`) are acceptable for design-precision requirements — do not avoid them when they are the right tool.
- **CSS custom properties** are defined in `src/app/globals.css` and drive the design system. Use them — do not hardcode hex values:
  - `--color-bronze`, `--color-bronze-hover`
  - `--color-text`, `--color-text-muted`
  - `--color-background`, `--color-background-soft`
  - `--color-surface-green`, `--color-surface-blue`, `--color-surface-pink`
  - `--shadow-sm`, `--shadow-md`

---

## Performance & UX Patterns

- **Prefer SSR for content pages.** Fetch in async server components; pass data as props to client leaves.
- **Eliminate layout shift** in carousels and computed-layout components using `useLayoutEffect` with a container `ref` — not `useEffect`, not media query listeners.
- **`setInterval` in carousels:** use a `useRef` to track current index (avoids stale closures) and a `resetKey` state variable (incremented on manual navigation) as the `useEffect` dependency to restart the timer cleanly.
- **Avoid client-side fetches** for data that is available at render time. Only use `useEffect` + fetch for truly dynamic, user-triggered data loads (e.g., availability slots after a date is selected).

---

## Project Conventions

- Public UI components live in `src/components/ui/`.
- Admin-only components live in `src/components/admin/`.
- Global contexts (`ClinicSettingsContext`, `LanguageContext`) are in `src/context/` — read them with their exported hooks, do not access `useContext` directly.
- Utility functions and the Supabase client are in `src/lib/`.
- Static typed data (services, products) lives in `src/data/` — do not fetch this from the database at runtime.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
