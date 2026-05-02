-- ============================================================
-- AB Platform — Initial Schema
-- ============================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ============================================================
-- SITES
-- ============================================================
create table public.sites (
  id          uuid primary key default uuid_generate_v4(),
  owner_id    uuid references auth.users(id) on delete cascade not null,
  name        text not null,
  domain      text not null,                -- e.g. "yoursite.com"
  created_at  timestamptz default now() not null
);

comment on table public.sites is 'A website the plugin is installed on';

-- ============================================================
-- TESTS
-- ============================================================
create type public.test_status as enum ('draft', 'running', 'paused', 'completed');
create type public.conversion_type as enum ('url', 'element_click', 'form_submit');

create table public.tests (
  id                    uuid primary key default uuid_generate_v4(),
  site_id               uuid references public.sites(id) on delete cascade not null,
  name                  text not null,
  status                public.test_status default 'draft' not null,

  -- URLs
  control_url           text not null,      -- original page URL
  variant_url           text not null,      -- challenger page URL

  -- Traffic split (must sum to 100)
  control_percentage    integer not null default 50 check (control_percentage between 1 and 99),
  variant_percentage    integer not null default 50 check (variant_percentage between 1 and 99),

  -- Conversion goal
  conversion_type       public.conversion_type not null,
  -- Value interpretation depends on conversion_type:
  --   url          → URL string or pattern (supports trailing /* wildcard)
  --   element_click → DOM element ID
  --   form_submit  → submit button DOM ID (or form ID)
  conversion_value      text not null,

  -- Timestamps
  created_at            timestamptz default now() not null,
  started_at            timestamptz,
  ended_at              timestamptz,

  constraint percentages_sum_100 check (control_percentage + variant_percentage = 100)
);

comment on table public.tests is 'An A/B test definition';
comment on column public.tests.conversion_value is
  'For url: pattern like /thank-you/* | For element_click or form_submit: DOM element id';

-- ============================================================
-- SESSIONS
-- ============================================================
create table public.sessions (
  id               uuid primary key default uuid_generate_v4(),
  site_id          uuid references public.sites(id) on delete cascade not null,
  test_id          uuid references public.tests(id) on delete cascade not null,
  visitor_id       text not null,     -- hashed/pseudonymous, from localStorage
  variant          text not null check (variant in ('control', 'variant')),
  page_url         text not null,
  viewport_width   integer,
  viewport_height  integer,
  user_agent       text,
  created_at       timestamptz default now() not null
);

comment on table public.sessions is 'One visitor session participating in a test';

create index sessions_test_id_idx on public.sessions(test_id);
create index sessions_visitor_id_idx on public.sessions(visitor_id);
create index sessions_created_at_idx on public.sessions(created_at);

-- ============================================================
-- EVENTS
-- ============================================================
create type public.event_type as enum ('pageview', 'click', 'scroll', 'conversion');

create table public.events (
  id            uuid primary key default uuid_generate_v4(),
  session_id    uuid references public.sessions(id) on delete cascade not null,
  test_id       uuid references public.tests(id) on delete cascade not null,
  type          public.event_type not null,

  -- Heatmap coordinates: percentage of viewport (0.0–100.0)
  -- NULL for non-positional events (scroll, conversion)
  x             numeric(6,2),
  y             numeric(6,2),

  -- Scroll depth: 0–100 percentage of page height reached
  -- Only set for type = 'scroll'
  scroll_depth  integer check (scroll_depth between 0 and 100),

  -- Extra data: element id, url matched, etc.
  metadata      jsonb default '{}'::jsonb,

  created_at    timestamptz default now() not null
);

comment on table public.events is 'Individual tracking events from the plugin';
comment on column public.events.x is 'Click X position as % of viewport width (0-100)';
comment on column public.events.y is 'Click Y position as % of viewport height (0-100)';

create index events_test_id_idx on public.events(test_id);
create index events_session_id_idx on public.events(session_id);
create index events_type_idx on public.events(type);
create index events_created_at_idx on public.events(created_at);

-- Partial index for heatmap queries (clicks with coordinates)
create index events_click_heatmap_idx on public.events(test_id, x, y)
  where type = 'click' and x is not null and y is not null;

-- ============================================================
-- VIEWS — for dashboard analytics
-- ============================================================

-- Per-test summary stats
create view public.test_stats as
select
  t.id as test_id,
  t.name,
  t.status,
  t.site_id,

  -- Session counts
  count(distinct s.id) filter (where s.variant = 'control') as control_sessions,
  count(distinct s.id) filter (where s.variant = 'variant') as variant_sessions,
  count(distinct s.id) as total_sessions,

  -- Conversion counts (sessions that have at least one conversion event)
  count(distinct s.id) filter (
    where s.variant = 'control'
    and exists (
      select 1 from public.events e
      where e.session_id = s.id and e.type = 'conversion'
    )
  ) as control_conversions,

  count(distinct s.id) filter (
    where s.variant = 'variant'
    and exists (
      select 1 from public.events e
      where e.session_id = s.id and e.type = 'conversion'
    )
  ) as variant_conversions

from public.tests t
left join public.sessions s on s.test_id = t.id
group by t.id, t.name, t.status, t.site_id;

-- Scroll depth distribution per test+variant
create view public.scroll_depth_distribution as
select
  e.test_id,
  s.variant,
  -- Bucket scroll depth into 10% bands
  (floor(e.scroll_depth / 10) * 10)::integer as depth_bucket,
  count(distinct e.session_id) as session_count
from public.events e
join public.sessions s on s.id = e.session_id
where e.type = 'scroll' and e.scroll_depth is not null
group by e.test_id, s.variant, depth_bucket
order by e.test_id, s.variant, depth_bucket;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table public.sites enable row level security;
alter table public.tests enable row level security;
alter table public.sessions enable row level security;
alter table public.events enable row level security;

-- Sites: owner only
create policy "Sites: owner access"
  on public.sites for all
  using (owner_id = auth.uid());

-- Tests: via site ownership
create policy "Tests: owner access via site"
  on public.tests for all
  using (
    exists (
      select 1 from public.sites
      where id = tests.site_id and owner_id = auth.uid()
    )
  );

-- Sessions: readable by site owner, insertable by service role (plugin → edge function)
create policy "Sessions: owner read"
  on public.sessions for select
  using (
    exists (
      select 1 from public.sites
      where id = sessions.site_id and owner_id = auth.uid()
    )
  );

-- Events: readable by site owner
create policy "Events: owner read"
  on public.events for select
  using (
    exists (
      select 1 from public.sessions s
      join public.sites si on si.id = s.site_id
      where s.id = events.session_id and si.owner_id = auth.uid()
    )
  );

-- Service role can insert sessions and events (used by Edge Function)
-- No policy needed — service_role bypasses RLS

-- ============================================================
-- FUNCTIONS
-- ============================================================

-- Get active tests for a given site domain (called by plugin)
create or replace function public.get_active_tests(p_domain text)
returns table (
  id uuid,
  name text,
  control_url text,
  variant_url text,
  control_percentage integer,
  variant_percentage integer,
  conversion_type public.conversion_type,
  conversion_value text
)
language sql
security definer
stable
as $$
  select
    t.id,
    t.name,
    t.control_url,
    t.variant_url,
    t.control_percentage,
    t.variant_percentage,
    t.conversion_type,
    t.conversion_value
  from public.tests t
  join public.sites s on s.id = t.site_id
  where s.domain = p_domain
    and t.status = 'running';
$$;
