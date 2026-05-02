// packages/dashboard/src/app/tests/[testId]/page.tsx
// Test results: conversion rates, visit counts, winner detection

import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Map } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { ConversionChart } from "@/components/ConversionChart";
import { ScrollDepthChart } from "@/components/ScrollDepthChart";
import { TestStatusControls } from "@/components/TestStatusControls";

interface TestPageProps {
  params: { testId: string };
}

function calcConversionRate(conversions: number, sessions: number): string {
  if (sessions === 0) return "0.00%";
  return ((conversions / sessions) * 100).toFixed(2) + "%";
}

/** Very simple Chi-squared significance check */
function calcSignificance(
  controlConv: number,
  controlTotal: number,
  variantConv: number,
  variantTotal: number
): { significant: boolean; confidence: number } {
  if (controlTotal < 30 || variantTotal < 30) return { significant: false, confidence: 0 };

  const crControl = controlConv / controlTotal;
  const crVariant = variantConv / variantTotal;
  const pooled = (controlConv + variantConv) / (controlTotal + variantTotal);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / controlTotal + 1 / variantTotal));

  if (se === 0) return { significant: false, confidence: 0 };

  const z = Math.abs(crVariant - crControl) / se;

  // Approximate p-value from z-score
  // 1.65 = 90%, 1.96 = 95%, 2.58 = 99%
  let confidence = 0;
  if (z >= 2.58) confidence = 99;
  else if (z >= 1.96) confidence = 95;
  else if (z >= 1.65) confidence = 90;

  return { significant: confidence >= 95, confidence };
}

export default async function TestResultsPage({ params }: TestPageProps) {
  const supabase = createClient();

  // Fetch test details
  const { data: test } = await supabase
    .from("tests")
    .select("*, sites(name, domain)")
    .eq("id", params.testId)
    .single();

  if (!test) notFound();

  // Fetch aggregated stats
  const { data: stats } = await supabase
    .from("test_stats")
    .select("*")
    .eq("test_id", params.testId)
    .single();

  // Fetch scroll depth distribution
  const { data: scrollData } = await supabase
    .from("scroll_depth_distribution")
    .select("*")
    .eq("test_id", params.testId);

  const cs = stats?.control_sessions ?? 0;
  const vs = stats?.variant_sessions ?? 0;
  const cc = stats?.control_conversions ?? 0;
  const vc = stats?.variant_conversions ?? 0;

  const significance = calcSignificance(cc, cs, vc, vs);
  const uplift =
    cs > 0 && vs > 0 && cc > 0
      ? (((vc / vs - cc / cs) / (cc / cs)) * 100).toFixed(1)
      : null;

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 p-8">
      <div className="max-w-6xl mx-auto">
        {/* Breadcrumb */}
        <Link
          href={`/sites/${test.site_id}`}
          className="flex items-center gap-2 text-gray-400 hover:text-white text-sm mb-6 transition-colors"
        >
          <ArrowLeft size={14} />
          {(test.sites as { name: string })?.name}
        </Link>

        {/* Header */}
        <div className="flex items-start justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-2xl font-bold">{test.name}</h1>
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-medium uppercase tracking-wide
                  ${test.status === "running" ? "bg-green-900/50 text-green-400" : ""}
                  ${test.status === "draft" ? "bg-gray-800 text-gray-400" : ""}
                  ${test.status === "paused" ? "bg-yellow-900/50 text-yellow-400" : ""}
                  ${test.status === "completed" ? "bg-gray-800 text-gray-300" : ""}
                `}
              >
                {test.status}
              </span>
            </div>
            <p className="text-gray-400 text-sm">
              Control: {test.control_percentage}% → {test.control_url}
              <br />
              Variant: {test.variant_percentage}% → {test.variant_url}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <TestStatusControls testId={params.testId} currentStatus={test.status} />
            <Link
              href={`/tests/${params.testId}/heatmap`}
              className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-white px-4 py-2 rounded-lg text-sm transition-colors"
            >
              <Map size={14} />
              View Heatmap
            </Link>
          </div>
        </div>

        {/* Stat Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard label="Control Visitors" value={cs.toLocaleString()} />
          <StatCard label="Variant Visitors" value={vs.toLocaleString()} />
          <StatCard
            label="Control Conversion"
            value={calcConversionRate(cc, cs)}
            sub={`${cc} conversions`}
          />
          <StatCard
            label="Variant Conversion"
            value={calcConversionRate(vc, vs)}
            sub={`${vc} conversions`}
            highlight={vc / vs > cc / cs}
          />
        </div>

        {/* Significance Banner */}
        {cs >= 30 && vs >= 30 && (
          <div
            className={`rounded-xl p-4 mb-8 flex items-center justify-between
              ${significance.significant ? "bg-green-900/30 border border-green-700/50" : "bg-gray-900 border border-gray-800"}
            `}
          >
            <div>
              {significance.significant ? (
                <>
                  <p className="font-semibold text-green-400">
                    Statistically significant result at {significance.confidence}% confidence
                  </p>
                  <p className="text-gray-300 text-sm mt-0.5">
                    {uplift && parseFloat(uplift) > 0
                      ? `Variant is performing ${uplift}% better than control`
                      : uplift
                      ? `Variant is performing ${Math.abs(parseFloat(uplift))}% worse than control`
                      : ""}
                  </p>
                </>
              ) : (
                <p className="text-gray-400 text-sm">
                  Not yet statistically significant — keep collecting data
                  {significance.confidence > 0 ? ` (currently ${significance.confidence}% confidence)` : ""}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Charts */}
        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
            <h2 className="font-semibold mb-4">Conversions Over Time</h2>
            <ConversionChart testId={params.testId} />
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
            <h2 className="font-semibold mb-4">Scroll Depth</h2>
            <ScrollDepthChart data={scrollData ?? []} />
          </div>
        </div>

        {/* Conversion Goal */}
        <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6">
          <h2 className="font-semibold mb-2">Conversion Goal</h2>
          <p className="text-gray-400 text-sm">
            <span className="text-gray-300 font-medium capitalize">{test.conversion_type.replace("_", " ")}</span>
            {" → "}
            <code className="text-indigo-400 text-xs bg-gray-800 px-1.5 py-0.5 rounded">
              {test.conversion_value}
            </code>
          </p>
        </div>
      </div>
    </main>
  );
}
