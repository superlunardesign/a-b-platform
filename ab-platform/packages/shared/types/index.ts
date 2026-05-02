// packages/shared/types/index.ts
// Shared TypeScript types used across dashboard and plugin
// Run `pnpm supabase:types` to regenerate supabase.ts after schema changes

export type TestStatus = "draft" | "running" | "paused" | "completed";
export type ConversionType = "url" | "element_click" | "form_submit";
export type EventType = "pageview" | "click" | "scroll" | "conversion";
export type Variant = "control" | "variant";

export interface ABTest {
  id: string;
  site_id: string;
  name: string;
  status: TestStatus;
  control_url: string;
  variant_url: string;
  control_percentage: number;
  variant_percentage: number;
  conversion_type: ConversionType;
  conversion_value: string;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
}

export interface Site {
  id: string;
  owner_id: string;
  name: string;
  domain: string;
  created_at: string;
}

export interface Session {
  id: string;
  site_id: string;
  test_id: string;
  visitor_id: string;
  variant: Variant;
  page_url: string;
  viewport_width: number | null;
  viewport_height: number | null;
  user_agent: string | null;
  created_at: string;
}

export interface ABEvent {
  id: string;
  session_id: string;
  test_id: string;
  type: EventType;
  x: number | null;
  y: number | null;
  scroll_depth: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface TestStats {
  test_id: string;
  name: string;
  status: TestStatus;
  site_id: string;
  control_sessions: number;
  variant_sessions: number;
  total_sessions: number;
  control_conversions: number;
  variant_conversions: number;
}

export interface ScrollDepthBucket {
  test_id: string;
  variant: Variant;
  depth_bucket: number;
  session_count: number;
}
