// supabase/functions/tests/index.ts
// Returns active tests for a given site domain
// Called by the browser plugin on every page load
// GET /functions/v1/tests?site_id=xxx

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const siteId = url.searchParams.get("site_id");
  const domain = url.searchParams.get("domain");

  if (!siteId && !domain) {
    return new Response("Missing site_id or domain param", { status: 400, headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  let query = supabase
    .from("tests")
    .select(`
      id,
      name,
      control_url,
      variant_url,
      control_percentage,
      variant_percentage,
      conversion_type,
      conversion_value,
      sites!inner(id, domain)
    `)
    .eq("status", "running");

  if (siteId) {
    query = query.eq("site_id", siteId);
  } else if (domain) {
    query = query.eq("sites.domain", domain);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Tests fetch error:", error);
    return new Response("Failed to fetch tests", { status: 500, headers: corsHeaders });
  }

  // Strip the joined site data before returning
  const tests = (data ?? []).map((t: Record<string, unknown>) => {
    const { sites: _sites, ...rest } = t;
    return rest;
  });

  return new Response(JSON.stringify(tests), {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      // Cache for 60 seconds — reduces cold starts, tests don't change often
      "Cache-Control": "public, max-age=60",
    },
  });
});
