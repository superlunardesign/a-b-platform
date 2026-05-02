# CLAUDE.md — Instructions for Claude Code

This file tells Claude Code how to work in this repository effectively.

## Project Overview

This is a self-hosted A/B testing platform built as a pnpm monorepo. It consists of:

1. **`packages/plugin`** — A vanilla TypeScript browser snippet (`ab.js`) that handles variant assignment, URL masking, and event tracking
2. **`packages/dashboard`** — A Next.js 14 App Router admin dashboard for creating tests and viewing analytics
3. **`packages/shared`** — Shared TypeScript types
4. **`supabase/`** — Database schema (Postgres via Supabase) and Edge Functions (Deno)

## Commands

```bash
# Install all packages
pnpm install

# Run dashboard dev server
cd packages/dashboard && pnpm dev

# Build the plugin (outputs dist/ab.js)
cd packages/plugin && pnpm build

# Watch plugin in dev
cd packages/plugin && pnpm dev

# Local Supabase
supabase start
supabase db push          # apply migrations
supabase gen types typescript --local > packages/shared/types/supabase.ts

# Type check everything
pnpm type-check
```

## Key Architecture Decisions

### Variant Assignment (Plugin)
Variants are assigned client-side using an FNV-32a hash of `visitorId + testId` mod 100. This is deterministic — no server round-trip needed, same visitor always gets the same variant. The visitor ID is a UUID stored in `localStorage` under `_ab_vid`.

### URL Masking
When a visitor is assigned to the variant, the plugin fetches the variant URL content and swaps the DOM while keeping the browser URL unchanged. This uses `fetch()` + `document.documentElement.innerHTML` replacement. Important: **only works for same-origin variant URLs or cross-origin with CORS headers**.

### Event Batching
Events are queued in memory and flushed:
- Every 5 seconds via `setInterval`
- On `visibilitychange` (tab goes background)
- On `beforeunload`

Uses `navigator.sendBeacon` when available for reliable tab-close flushing.

### Heatmap Storage
Click positions are stored as **percentages of the viewport** (0–100), not pixel coordinates. This makes them resolution-independent and allows overlaying on any page width.

## Database

**Always run `supabase gen types typescript` after any schema change.** The generated types go in `packages/shared/types/supabase.ts`.

Key tables:
- `sites` — a website the plugin is installed on
- `tests` — an A/B test with URLs, traffic split, and conversion goal
- `sessions` — one visitor session in a test (one per visitor per test per day)
- `events` — individual tracking events (pageview, click, scroll, conversion)

Key views (used by dashboard queries):
- `test_stats` — aggregated sessions and conversions per test
- `scroll_depth_distribution` — scroll depth bucketed by 10% bands

## Edge Functions

Located in `supabase/functions/`. Two functions:

1. **`events/`** — POST endpoint. Receives event batches from the plugin. Creates/finds session, inserts events. Uses service role key to bypass RLS.
2. **`tests/`** — GET endpoint. Returns active tests for a site. Called by the plugin on page load. Cached for 60s.

Deploy with: `supabase functions deploy events` and `supabase functions deploy tests`

## Dashboard Pages

| Route | File | Notes |
|---|---|---|
| `/` | `app/page.tsx` | Site list (server component) |
| `/sites/new` | `app/sites/new/page.tsx` | Create site form |
| `/sites/[siteId]` | `app/sites/[siteId]/page.tsx` | Site detail + install snippet + test list |
| `/tests/new` | `app/tests/new/page.tsx` | Create test wizard (needs `?site_id=xxx`) |
| `/tests/[testId]` | `app/tests/[testId]/page.tsx` | Test results + stats |
| `/tests/[testId]/heatmap` | `app/tests/[testId]/heatmap/page.tsx` | Full-screen heatmap viewer |

API Routes:
- `PATCH /api/tests/[testId]/status` — change test status (start/pause/complete)

## Components

- `StatCard` — metric display card
- `ConversionChart` — client component, fetches and renders conversions over time
- `ScrollDepthChart` — renders scroll depth bar chart using Recharts
- `InstallSnippet` — shows copyable `<script>` snippet for site installation
- `TestStatusControls` — start/pause/end test buttons

## What To Build Next (Phase 2)

When continuing development, focus on these in order:

1. **Auth** — Add Supabase Auth to the dashboard (email/password or magic link). Currently the dashboard assumes an authenticated user but there's no login page yet. Create `app/auth/` pages and middleware.

2. **Add `TestStatusControls` to the test results page** — It's built but not yet wired into `app/tests/[testId]/page.tsx`. Import it and pass `testId` and `currentStatus`.

3. **Heatmap screenshot overlay** — The heatmap viewer shows a wireframe placeholder. To show the actual page underneath, consider: (a) using a `<iframe>` of the control URL as the background layer, or (b) storing a screenshot URL on the test record and displaying it as an `<img>` behind the canvas.

4. **Statistical significance display** — The Chi-squared calculation exists in the test results page but the significance banner only shows when sessions >= 30. Consider adding a progress bar toward significance.

5. **Plugin CDN serving** — Add a simple static file server or Vercel route to serve `dist/ab.js` with proper `Cache-Control` and CORS headers.

6. **Multi-test support** — The plugin currently only activates the first matching test. Add support for running multiple tests on different pages of the same site.

## Common Gotchas

- **Supabase RLS**: Sessions and events are inserted via the service role key in Edge Functions (bypasses RLS). Dashboard reads use the anon key with RLS policies. If you add new tables, remember to add RLS policies.
- **`supabase gen types`**: Must be re-run after ANY schema change or the TypeScript types will be out of date.
- **Plugin CORS**: The plugin fetches variant URLs via `fetch()`. If the variant is on a different domain, that domain must send `Access-Control-Allow-Origin: *` (or the specific control domain). Same-origin variants work without any CORS config.
- **`sendBeacon` + JSON**: `sendBeacon` sends as `text/plain` by default; we pass a string so the Edge Function parses it as JSON. Keep this in mind if debugging network requests.
- **pnpm workspaces**: All `pnpm install` commands should be run from the repo root. To add a dep to a specific package: `pnpm --filter dashboard add recharts`.
