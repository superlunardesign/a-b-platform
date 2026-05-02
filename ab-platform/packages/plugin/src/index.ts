/**
 * AB Platform Browser Plugin
 * 
 * Drop-in script for A/B testing. Handles:
 * - Variant assignment (deterministic, stored in localStorage)
 * - URL masking via History API + fetch + DOM swap
 * - Click heatmap tracking (x/y as % of viewport)
 * - Scroll depth tracking (max % reached per session)
 * - Conversion tracking (URL match, element click, form submit)
 * - Event batching + flush to ingestion API
 * 
 * Usage:
 *   <script>
 *     window.AB_CONFIG = { siteId: 'xxx', apiUrl: 'https://...' };
 *   </script>
 *   <script src="ab.js" async></script>
 */

interface ABConfig {
  siteId: string;
  apiUrl: string;       // base URL of Supabase functions, no trailing slash
  debug?: boolean;
}

interface ABTest {
  id: string;
  name: string;
  control_url: string;
  variant_url: string;
  control_percentage: number;
  variant_percentage: number;
  conversion_type: "url" | "element_click" | "form_submit";
  conversion_value: string;
}

interface QueuedEvent {
  type: "pageview" | "click" | "scroll" | "conversion";
  x?: number;
  y?: number;
  scroll_depth?: number;
  metadata?: Record<string, unknown>;
  created_at: string;
}

// ─────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────

function log(msg: string, ...args: unknown[]): void {
  const cfg = (window as unknown as { AB_CONFIG?: ABConfig }).AB_CONFIG;
  if (cfg?.debug) console.log(`[AB]`, msg, ...args);
}

/** FNV-32a hash — fast, good distribution, no crypto needed */
function fnv32a(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = (hash * 0x01000193) >>> 0;
  }
  return hash;
}

/** Deterministic 0–99 bucket for a visitor+test pair */
function getBucket(visitorId: string, testId: string): number {
  return fnv32a(visitorId + testId) % 100;
}

/** Generate a UUID v4 without crypto.randomUUID for older browsers */
function generateVisitorId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Get or create a stable visitor ID */
function getVisitorId(): string {
  const key = "_ab_vid";
  let id = localStorage.getItem(key);
  if (!id) {
    id = generateVisitorId();
    localStorage.setItem(key, id);
  }
  return id;
}

/** Check if a URL matches a pattern (supports trailing /* wildcard and path-only) */
function urlMatchesPattern(url: string, pattern: string): boolean {
  if (!pattern) return false;

  // Normalize: if pattern starts with /, treat as path-only match
  if (pattern.startsWith("/")) {
    const path = new URL(url).pathname;
    return pathMatchesPattern(path, pattern);
  }

  // Wildcard at end
  if (pattern.endsWith("/*")) {
    const base = pattern.slice(0, -2); // remove /*
    return url.startsWith(base);
  }

  return url === pattern;
}

function pathMatchesPattern(path: string, pattern: string): boolean {
  if (pattern.endsWith("/*")) {
    return path.startsWith(pattern.slice(0, -2));
  }
  return path === pattern;
}

/** Clamp a value between min and max */
function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

// ─────────────────────────────────────────────────
// URL Masking
// ─────────────────────────────────────────────────

/**
 * Load the variant URL content into the current page via fetch + DOM swap,
 * while keeping the browser URL unchanged (or showing control URL).
 * 
 * Note: this only works for same-origin variant URLs OR when the variant
 * server allows CORS from the control domain.
 */
async function loadVariantContent(variantUrl: string): Promise<void> {
  try {
    log("Loading variant content from:", variantUrl);

    const res = await fetch(variantUrl, {
      credentials: "same-origin",
      headers: { "X-AB-Fetch": "1" }, // so the variant server can detect
    });

    if (!res.ok) {
      log("Variant fetch failed:", res.status);
      return;
    }

    const html = await res.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    // Replace head (title, meta, styles) while keeping our script alive
    const currentScripts = Array.from(document.querySelectorAll("script[data-ab]"));
    document.head.innerHTML = doc.head.innerHTML;
    currentScripts.forEach((s) => document.head.appendChild(s));

    // Replace body
    document.body.innerHTML = doc.body.innerHTML;

    // Re-execute inline scripts from the fetched page
    doc.body.querySelectorAll("script").forEach((oldScript) => {
      const newScript = document.createElement("script");
      if (oldScript.src) {
        newScript.src = oldScript.src;
        newScript.async = oldScript.async;
      } else {
        newScript.textContent = oldScript.textContent;
      }
      document.body.appendChild(newScript);
    });

    log("Variant content loaded successfully");
  } catch (err) {
    log("Error loading variant content:", err);
  }
}

// ─────────────────────────────────────────────────
// Event Queue & Flush
// ─────────────────────────────────────────────────

class EventQueue {
  private queue: QueuedEvent[] = [];
  private flushInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly config: ABConfig,
    private readonly test: ABTest,
    private readonly visitorId: string,
    private readonly variant: "control" | "variant"
  ) {}

  push(event: QueuedEvent): void {
    this.queue.push(event);
    log("Event queued:", event.type, event);
  }

  startAutoFlush(intervalMs = 5000): void {
    this.flushInterval = setInterval(() => this.flush(), intervalMs);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") this.flush();
    });

    window.addEventListener("beforeunload", () => this.flush());
  }

  flush(): void {
    if (this.queue.length === 0) return;

    const batch = this.queue.splice(0);
    const payload = {
      site_id: this.config.siteId,
      test_id: this.test.id,
      visitor_id: this.visitorId,
      variant: this.variant,
      page_url: window.location.href,
      viewport_width: window.innerWidth,
      viewport_height: window.innerHeight,
      user_agent: navigator.userAgent,
      events: batch,
    };

    const url = `${this.config.apiUrl}/events`;

    // Use sendBeacon when available for beforeunload reliability
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, JSON.stringify(payload));
    } else {
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch((err) => log("Flush error:", err));
    }

    log("Flushed", batch.length, "events");
  }

  destroy(): void {
    if (this.flushInterval) clearInterval(this.flushInterval);
  }
}

// ─────────────────────────────────────────────────
// Tracking Listeners
// ─────────────────────────────────────────────────

function setupClickTracking(queue: EventQueue): void {
  document.addEventListener("click", (e: MouseEvent) => {
    const x = clamp((e.clientX / window.innerWidth) * 100, 0, 100);
    const y = clamp((e.clientY / window.innerHeight) * 100, 0, 100);

    const target = e.target as HTMLElement;
    const elementId = target?.id || undefined;
    const tagName = target?.tagName?.toLowerCase();

    queue.push({
      type: "click",
      x: parseFloat(x.toFixed(2)),
      y: parseFloat(y.toFixed(2)),
      metadata: {
        element_id: elementId,
        tag: tagName,
        text: target?.textContent?.trim().slice(0, 50),
      },
      created_at: new Date().toISOString(),
    });
  });
}

function setupScrollTracking(queue: EventQueue): void {
  let maxScrollPct = 0;
  let lastReportedPct = 0;
  const REPORT_THRESHOLD = 10; // report every 10% increment

  const onScroll = (): void => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight
    );
    const viewportHeight = window.innerHeight;
    const scrollablePx = docHeight - viewportHeight;

    if (scrollablePx <= 0) return;

    const pct = clamp(Math.round((scrollTop / scrollablePx) * 100), 0, 100);

    if (pct > maxScrollPct) {
      maxScrollPct = pct;

      // Report in increments to avoid flooding
      if (maxScrollPct - lastReportedPct >= REPORT_THRESHOLD || maxScrollPct >= 100) {
        lastReportedPct = maxScrollPct;
        queue.push({
          type: "scroll",
          scroll_depth: maxScrollPct,
          created_at: new Date().toISOString(),
        });
      }
    }
  };

  window.addEventListener("scroll", onScroll, { passive: true });
}

function setupConversionTracking(queue: EventQueue, test: ABTest): void {
  const { conversion_type, conversion_value } = test;

  const trackConversion = (metadata?: Record<string, unknown>): void => {
    queue.push({
      type: "conversion",
      metadata: { conversion_type, conversion_value, ...metadata },
      created_at: new Date().toISOString(),
    });
    log("Conversion tracked!", conversion_type, conversion_value);
  };

  if (conversion_type === "url") {
    // Check current URL immediately
    if (urlMatchesPattern(window.location.href, conversion_value)) {
      trackConversion({ matched_url: window.location.href });
    }

    // Also check on popstate (SPA navigation)
    window.addEventListener("popstate", () => {
      if (urlMatchesPattern(window.location.href, conversion_value)) {
        trackConversion({ matched_url: window.location.href });
      }
    });

    return;
  }

  if (conversion_type === "element_click") {
    const tryAttach = (): void => {
      const el = document.getElementById(conversion_value);
      if (el) {
        el.addEventListener("click", () => {
          trackConversion({ element_id: conversion_value });
        });
        log("Conversion listener attached to #" + conversion_value);
      }
    };

    tryAttach();
    // If element wasn't in DOM yet (e.g. loaded dynamically), retry on DOMContentLoaded
    if (document.readyState !== "complete") {
      document.addEventListener("DOMContentLoaded", tryAttach);
    }
    return;
  }

  if (conversion_type === "form_submit") {
    const tryAttach = (): void => {
      const btn = document.getElementById(conversion_value);
      if (!btn) return;

      // Prefer to listen on the form, fall back to button click
      const form = btn.closest("form");
      if (form) {
        form.addEventListener("submit", () => {
          trackConversion({ element_id: conversion_value });
        });
        log("Conversion listener attached to form containing #" + conversion_value);
      } else {
        btn.addEventListener("click", () => {
          trackConversion({ element_id: conversion_value });
        });
        log("Conversion listener attached to button #" + conversion_value);
      }
    };

    tryAttach();
    if (document.readyState !== "complete") {
      document.addEventListener("DOMContentLoaded", tryAttach);
    }
  }
}

// ─────────────────────────────────────────────────
// Main Initialization
// ─────────────────────────────────────────────────

async function init(): Promise<void> {
  const config = (window as unknown as { AB_CONFIG?: ABConfig }).AB_CONFIG;

  if (!config?.siteId || !config?.apiUrl) {
    console.warn("[AB] Missing AB_CONFIG. Plugin not initialized.");
    return;
  }

  // Fetch active tests for this site
  let tests: ABTest[] = [];
  try {
    const res = await fetch(
      `${config.apiUrl}/tests?site_id=${encodeURIComponent(config.siteId)}`
    );
    if (res.ok) {
      tests = await res.json();
    }
  } catch (err) {
    log("Failed to fetch tests:", err);
    return;
  }

  if (tests.length === 0) {
    log("No active tests for this site.");
    return;
  }

  const visitorId = getVisitorId();
  const currentUrl = window.location.href;

  for (const test of tests) {
    // Only activate if the current page matches the control URL
    const isOnControlPage =
      currentUrl === test.control_url ||
      currentUrl.startsWith(test.control_url.replace(/\/$/, ""));

    if (!isOnControlPage) {
      log(`Skipping test "${test.name}" — not on control URL`);
      continue;
    }

    // Determine variant assignment
    const bucket = getBucket(visitorId, test.id);
    const variant: "control" | "variant" =
      bucket < test.control_percentage ? "control" : "variant";

    log(`Test "${test.name}": bucket=${bucket}, assigned=${variant}`);

    // Set up event tracking
    const queue = new EventQueue(config, test, visitorId, variant);

    // Track pageview
    queue.push({
      type: "pageview",
      metadata: { url: currentUrl, variant },
      created_at: new Date().toISOString(),
    });

    // If variant, load variant content while masking URL
    if (variant === "variant") {
      await loadVariantContent(test.variant_url);
    }

    // Set up all listeners
    setupClickTracking(queue);
    setupScrollTracking(queue);
    setupConversionTracking(queue, test);

    // Start flushing
    queue.startAutoFlush(5000);

    // Only run one test at a time per page (can expand later)
    break;
  }
}

// Run after DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
