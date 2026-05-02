// packages/dashboard/src/app/tests/[testId]/heatmap/page.tsx
// Full-screen heatmap viewer for click and scroll data

"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

type Variant = "control" | "variant";
type HeatmapMode = "click" | "scroll";

interface ClickEvent {
  x: number;
  y: number;
}

interface ScrollBucket {
  depth_bucket: number;
  variant: string;
  session_count: number;
}

function drawClickHeatmap(
  canvas: HTMLCanvasElement,
  points: ClickEvent[],
  width: number,
  height: number
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = width;
  canvas.height = height;
  ctx.clearRect(0, 0, width, height);

  if (points.length === 0) return;

  // Draw each point as a soft radial gradient (additive blending)
  ctx.globalCompositeOperation = "source-over";

  for (const pt of points) {
    const px = (pt.x / 100) * width;
    const py = (pt.y / 100) * height;
    const radius = Math.max(20, width * 0.03);

    const grad = ctx.createRadialGradient(px, py, 0, px, py, radius);
    grad.addColorStop(0, "rgba(255, 0, 0, 0.15)");
    grad.addColorStop(1, "rgba(255, 0, 0, 0)");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Apply color mapping via a second pass
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i] / 255; // red channel = intensity
    if (alpha > 0) {
      // Map alpha → heat color: blue → cyan → green → yellow → red
      const r = Math.min(255, alpha * 2 * 255);
      const g = Math.min(255, (1 - Math.abs(alpha - 0.5) * 2) * 255);
      const b = Math.max(0, (1 - alpha * 2) * 255);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = Math.min(200, alpha * 400);
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

function drawScrollHeatmap(
  canvas: HTMLCanvasElement,
  buckets: ScrollBucket[],
  variant: Variant,
  width: number,
  height: number
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = width;
  canvas.height = height;
  ctx.clearRect(0, 0, width, height);

  const variantBuckets = buckets.filter((b) => b.variant === variant);
  if (variantBuckets.length === 0) return;

  const maxCount = Math.max(...variantBuckets.map((b) => b.session_count));
  const bandHeight = height / 10; // 10 bands for 0-10, 10-20, ... 90-100%

  for (let band = 0; band < 10; band++) {
    const bucket = variantBuckets.find((b) => b.depth_bucket === band * 10);
    const count = bucket?.session_count ?? 0;
    const intensity = maxCount > 0 ? count / maxCount : 0;

    // Top of page = high reach, bottom = low
    // Band 0 (0-10%) is at the top of the canvas
    const y = band * bandHeight;

    // Color: high intensity = red/orange, low = blue
    const r = Math.round(intensity * 255);
    const g = Math.round((1 - intensity) * 100);
    const b = Math.round((1 - intensity) * 255);

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.6)`;
    ctx.fillRect(0, y, width, bandHeight);

    // Label
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = "12px monospace";
    ctx.fillText(`${band * 10}–${band * 10 + 10}%: ${count} sessions`, 8, y + bandHeight / 2 + 4);
  }
}

export default function HeatmapPage() {
  const params = useParams<{ testId: string }>();
  const testId = params.testId;

  const clickCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [variant, setVariant] = useState<Variant>("control");
  const [mode, setMode] = useState<HeatmapMode>("click");
  const [clickPoints, setClickPoints] = useState<ClickEvent[]>([]);
  const [scrollBuckets, setScrollBuckets] = useState<ScrollBucket[]>([]);
  const [loading, setLoading] = useState(true);

  const supabase = createClient();

  useEffect(() => {
    async function fetchData() {
      setLoading(true);

      // Fetch click events
      const { data: clicks } = await supabase
        .from("events")
        .select("x, y, sessions!inner(variant)")
        .eq("test_id", testId)
        .eq("type", "click")
        .not("x", "is", null)
        .eq("sessions.variant", variant);

      setClickPoints(
        (clicks ?? []).map((e: { x: number; y: number }) => ({ x: e.x, y: e.y }))
      );

      // Fetch scroll depth
      const { data: scroll } = await supabase
        .from("scroll_depth_distribution")
        .select("*")
        .eq("test_id", testId);

      setScrollBuckets(scroll ?? []);
      setLoading(false);
    }

    fetchData();
  }, [testId, variant]);

  useEffect(() => {
    if (!clickCanvasRef.current || !containerRef.current || loading) return;
    const { offsetWidth: w, offsetHeight: h } = containerRef.current;

    if (mode === "click") {
      drawClickHeatmap(clickCanvasRef.current, clickPoints, w, h);
    } else {
      drawScrollHeatmap(clickCanvasRef.current, scrollBuckets, variant, w, h);
    }
  }, [clickPoints, scrollBuckets, mode, variant, loading]);

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 flex flex-col">
      {/* Top bar */}
      <div className="flex items-center gap-4 p-4 bg-gray-900 border-b border-gray-800">
        <Link
          href={`/tests/${testId}`}
          className="flex items-center gap-1.5 text-gray-400 hover:text-white text-sm"
        >
          <ArrowLeft size={14} /> Back to Results
        </Link>

        <div className="flex gap-2 ml-4">
          {(["control", "variant"] as Variant[]).map((v) => (
            <button
              key={v}
              onClick={() => setVariant(v)}
              className={`px-3 py-1 rounded text-sm font-medium capitalize transition-colors
                ${variant === v ? "bg-indigo-600 text-white" : "bg-gray-800 text-gray-400 hover:text-white"}`}
            >
              {v}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {(["click", "scroll"] as HeatmapMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-3 py-1 rounded text-sm font-medium capitalize transition-colors
                ${mode === m ? "bg-purple-700 text-white" : "bg-gray-800 text-gray-400 hover:text-white"}`}
            >
              {m} heatmap
            </button>
          ))}
        </div>

        {loading && (
          <span className="text-gray-500 text-sm ml-auto">Loading...</span>
        )}
        {!loading && (
          <span className="text-gray-500 text-sm ml-auto">
            {mode === "click"
              ? `${clickPoints.length} click events`
              : `${scrollBuckets.filter((b) => b.variant === variant).length} scroll bands`}
          </span>
        )}
      </div>

      {/* Canvas area */}
      <div ref={containerRef} className="flex-1 relative bg-gray-900">
        {/* Placeholder page wireframe underneath */}
        <div className="absolute inset-0 opacity-10">
          <div className="w-full h-16 bg-white/20 mb-4" />
          <div className="mx-auto max-w-2xl space-y-3 px-8">
            <div className="h-8 bg-white/20 rounded w-3/4" />
            <div className="h-4 bg-white/20 rounded" />
            <div className="h-4 bg-white/20 rounded w-5/6" />
            <div className="h-32 bg-white/10 rounded mt-6" />
          </div>
        </div>

        <canvas
          ref={clickCanvasRef}
          className="absolute inset-0 w-full h-full"
          style={{ mixBlendMode: "screen" }}
        />

        {!loading && clickPoints.length === 0 && mode === "click" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-gray-600 text-lg">No click data yet for {variant}</p>
          </div>
        )}
      </div>
    </div>
  );
}
