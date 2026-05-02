// packages/dashboard/src/app/api/tests/[testId]/status/route.ts
// PATCH /api/tests/:testId/status  { status: 'running' | 'paused' | 'completed' }

import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { testId: string } }
) {
  const supabase = createClient();
  const { status } = await req.json();

  const validStatuses = ["running", "paused", "completed", "draft"];
  if (!validStatuses.includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const updateData: Record<string, unknown> = { status };

  if (status === "running") updateData.started_at = new Date().toISOString();
  if (status === "completed") updateData.ended_at = new Date().toISOString();

  const { error } = await supabase
    .from("tests")
    .update(updateData)
    .eq("id", params.testId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
