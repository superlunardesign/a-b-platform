# AB Platform — Split Testing & Analytics

A self-hosted A/B testing platform with a lightweight JavaScript plugin, heatmap analytics, and a Next.js dashboard. Built to be dropped into any website via a `<script>` tag.

## Project Structure

```
ab-platform/
├── packages/
│   ├── plugin/          # Vanilla JS browser plugin (the <script> snippet)
│   ├── dashboard/       # Next.js 14 admin dashboard
│   └── shared/          # Shared TypeScript types
├── supabase/
│   ├── migrations/      # Database schema
│   └── functions/       # Edge Functions (event ingestion API)
└── docs/                # Architecture notes
```

## Core Features

- **A/B / Split Testing**: Route X% of traffic to variant URL, mask URL to show control
- **Heatmaps**: Click heatmap (aggregated grid), scroll depth heatmap
- **Conversion Tracking**: Tag a conversion as:
  - URL match (exact or prefix with wildcard, e.g. `/thank-you/*`)
  - Element click (by div/button ID)
  - Form submission (by submit button ID)
- **Analytics Dashboard**: Per-test stats, conversion rates, heatmap overlay viewer

---

## Tech Stack

| Layer | Technology |
|---|---|
| Database & Auth | Supabase (Postgres + RLS + Edge Functions) |
| Dashboard | Next.js 14 App Router + Tailwind + shadcn/ui |
| Charts / Heatmaps | Recharts + custom canvas heatmap renderer |
| Plugin | Vanilla TypeScript → bundled with esbuild |
| Deployment | Vercel (dashboard) + Supabase (backend) |

---

## Getting Started

### Prerequisites
- Node.js 20+
- pnpm (workspace-based monorepo)
- Supabase CLI
- Vercel CLI (optional, for deployment)

### 1. Install dependencies
```bash
pnpm install
```

### 2. Set up Supabase
```bash
supabase init
supabase start          # local dev
supabase db push        # apply migrations
```

### 3. Configure environment variables

Copy `.env.example` to `.env.local` in `packages/dashboard/`:
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_PLUGIN_URL=http://localhost:3001/ab.js
```

Copy `.env.example` in `supabase/functions/`:
```
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
```

### 4. Run the dashboard
```bash
cd packages/dashboard
pnpm dev
```

### 5. Build the plugin
```bash
cd packages/plugin
pnpm build       # outputs dist/ab.js
pnpm dev         # watch mode
```

---

## Plugin Usage

Drop this into any site's `<head>`:

```html
<script>
  window.AB_CONFIG = {
    siteId: 'your-site-id',
    apiUrl: 'https://your-supabase-project.supabase.co/functions/v1'
  };
</script>
<script src="https://your-cdn.com/ab.js" async></script>
```

The plugin will:
1. Fetch active tests for the `siteId` from the API
2. Assign the visitor to a variant (stable, stored in `localStorage`)
3. If assigned to the variant URL, load that URL's content via `fetch` + DOM swap while masking the browser URL using `history.replaceState`
4. Track clicks, scroll depth, and conversion events
5. Batch-send events to the ingestion Edge Function

---

## Database Schema Overview

See `supabase/migrations/001_initial_schema.sql` for full schema.

### Key Tables

**`sites`** — A site the plugin is installed on
```
id, name, domain, owner_id, created_at
```

**`tests`** — An A/B test
```
id, site_id, name, status (draft|running|paused|completed)
control_url, variant_url
control_percentage (e.g. 50), variant_percentage (e.g. 50)
conversion_type (url|element_click|form_submit)
conversion_value (url pattern, element id, or submit button id)
created_at, started_at, ended_at
```

**`sessions`** — A visitor session
```
id, site_id, test_id, variant (control|variant),
visitor_id (hashed), page_url, viewport_width, viewport_height,
created_at
```

**`events`** — All tracked events
```
id, session_id, test_id, type (click|scroll|conversion|pageview),
x (% of viewport width), y (% of viewport height),
scroll_depth (0-100), metadata (jsonb), created_at
```

---

## Plugin Architecture

### Variant Assignment

```
visitorId = localStorage.get('_ab_vid') ?? generateUUID()
hash = fnv32a(visitorId + testId)
bucket = hash % 100   // 0-99
assigned = bucket < test.control_percentage ? 'control' : 'variant'
```

This is deterministic — same visitor always gets same variant without a server round-trip.

### URL Masking

When a visitor is assigned to the **variant**:
1. Plugin fetches `variant_url` content via `fetch(variantUrl)`
2. Replaces `document.documentElement.innerHTML` with fetched HTML
3. Calls `history.replaceState({}, '', window.location.href)` — URL stays as-is
4. Re-executes inline scripts from the fetched page

⚠️ **CORS requirement**: The variant URL must either be same-origin OR the variant server must allow `fetch` from the control domain. For same-domain URL splits (e.g. `/landing-v1` vs `/landing-v2`) this is automatic.

### Event Batching

Events are queued in memory and flushed:
- Every 5 seconds
- On `visibilitychange` (tab close / background)
- On `beforeunload`

Sent to `POST /functions/v1/events` as a batch array.

---

## Heatmap Rendering

Click positions are stored as `x`/`y` percentages of the viewport (0–100). This makes them resolution-independent.

The dashboard renders heatmaps by:
1. Fetching all click events for a test+variant
2. Binning into a 100×100 grid
3. Rendering with a canvas-based Gaussian blur / radial gradient overlay on top of a screenshot of the page

Scroll depth is stored as the **maximum scroll percentage** reached per session, rendered as a horizontal band heatmap.

---

## Conversion Tracking Logic (Plugin)

The plugin sets up listeners based on `test.conversion_type`:

### `url` — URL match
```js
// Checks on every navigation/load
const matches = urlMatchesPattern(window.location.href, test.conversion_value)
// Pattern examples:
//   "https://site.com/thank-you"         → exact match
//   "https://site.com/thank-you/*"       → prefix/wildcard match
//   "/thank-you/*"                       → path-only wildcard
```

### `element_click` — Click on element by ID
```js
document.getElementById(test.conversion_value)
  ?.addEventListener('click', () => trackConversion())
```

### `form_submit` — Form submission via button ID
```js
document.getElementById(test.conversion_value)
  ?.closest('form')
  ?.addEventListener('submit', () => trackConversion())
// Also falls back to button click if no wrapping form
```

---

## Dashboard Pages

| Route | Description |
|---|---|
| `/` | Overview: all sites, active tests |
| `/sites/[siteId]` | Site detail: install snippet, list tests |
| `/tests/new` | Create test wizard |
| `/tests/[testId]` | Test results: stats, heatmaps, conversion funnel |
| `/tests/[testId]/heatmap` | Full-screen heatmap viewer |

---

## Development Roadmap

### Phase 1 (MVP — build this first)
- [ ] Supabase schema + RLS policies
- [ ] Event ingestion Edge Function
- [ ] Plugin: variant assignment + URL masking + event tracking
- [ ] Dashboard: create test, view basic stats (visits, conversions, conversion rate)

### Phase 2
- [ ] Heatmap renderer (click + scroll depth)
- [ ] Test status management (start / pause / end)
- [ ] Statistical significance calculator (Chi-squared)
- [ ] Multi-site support

### Phase 3
- [ ] Screenshot capture for heatmap overlay
- [ ] Multivariate testing (MVT)
- [ ] Funnel analysis
- [ ] Webhook on conversion
- [ ] Team / org support

---

## Claude Code Instructions

When building this project with Claude Code, work in this order:

1. **Supabase schema first** (`supabase/migrations/001_initial_schema.sql`)
2. **Edge Function** (`supabase/functions/events/index.ts`) — event ingestion endpoint
3. **Plugin** (`packages/plugin/src/`) — the browser snippet
4. **Dashboard API layer** (`packages/dashboard/src/lib/`) — Supabase client helpers
5. **Dashboard UI** — pages in order: sites → create test → test results → heatmap

Always run `supabase gen types typescript` after schema changes to regenerate types into `packages/shared/types/supabase.ts`.
