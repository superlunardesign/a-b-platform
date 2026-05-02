// packages/dashboard/src/components/ScrollDepthChart.tsx
"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

interface ScrollBucket {
  depth_bucket: number;
  variant: string;
  session_count: number;
}

interface Props {
  data: ScrollBucket[];
}

export function ScrollDepthChart({ data }: Props) {
  // Build rows: one per depth bucket, columns per variant
  const buckets = Array.from({ length: 10 }, (_, i) => i * 10);

  const chartData = buckets.map((bucket) => {
    const control = data.find((d) => d.depth_bucket === bucket && d.variant === "control");
    const variant = data.find((d) => d.depth_bucket === bucket && d.variant === "variant");
    return {
      name: `${bucket}%`,
      control: control?.session_count ?? 0,
      variant: variant?.session_count ?? 0,
    };
  });

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 text-gray-600 text-sm">
        No scroll data yet
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} layout="vertical" barSize={12}>
        <XAxis type="number" tick={{ fill: "#6b7280", fontSize: 11 }} />
        <YAxis
          type="category"
          dataKey="name"
          tick={{ fill: "#6b7280", fontSize: 11 }}
          width={36}
        />
        <Tooltip
          contentStyle={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 8 }}
          labelStyle={{ color: "#e5e7eb" }}
        />
        <Legend />
        <Bar dataKey="control" name="Control" fill="#6366f1" radius={[0, 4, 4, 0]} />
        <Bar dataKey="variant" name="Variant" fill="#a78bfa" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
