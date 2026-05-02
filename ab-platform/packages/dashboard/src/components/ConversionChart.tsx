// packages/dashboard/src/components/ConversionChart.tsx
// Conversions over time — fetches data client-side
"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { format, parseISO } from "date-fns";

interface Props {
  testId: string;
}

interface DayPoint {
  date: string;
  control: number;
  variant: number;
}

export function ConversionChart({ testId }: Props) {
  const [data, setData] = useState<DayPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();

  useEffect(() => {
    async function fetchData() {
      // Fetch all conversion events with their session's variant and date
      const { data: events } = await supabase
        .from("events")
        .select("created_at, sessions!inner(variant)")
        .eq("test_id", testId)
        .eq("type", "conversion")
        .order("created_at", { ascending: true });

      if (!events) { setLoading(false); return; }

      // Group by date and variant
      const byDate: Record<string, { control: number; variant: number }> = {};

      for (const e of events) {
        const date = e.created_at.split("T")[0];
        const sessionsArr = e.sessions as unknown as { variant: string }[];
        const variant = (Array.isArray(sessionsArr) ? sessionsArr[0] : sessionsArr as unknown as { variant: string }).variant as "control" | "variant";

        if (!byDate[date]) byDate[date] = { control: 0, variant: 0 };
        byDate[date][variant]++;
      }

      const points = Object.entries(byDate)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, counts]) => ({
          date: format(parseISO(date), "MMM d"),
          ...counts,
        }));

      setData(points);
      setLoading(false);
    }

    fetchData();
  }, [testId]);

  if (loading) {
    return <div className="h-40 flex items-center justify-center text-gray-600 text-sm">Loading...</div>;
  }

  if (data.length === 0) {
    return <div className="h-40 flex items-center justify-center text-gray-600 text-sm">No conversions yet</div>;
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data}>
        <XAxis dataKey="date" tick={{ fill: "#6b7280", fontSize: 11 }} />
        <YAxis tick={{ fill: "#6b7280", fontSize: 11 }} allowDecimals={false} />
        <Tooltip
          contentStyle={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 8 }}
          labelStyle={{ color: "#e5e7eb" }}
        />
        <Legend />
        <Line type="monotone" dataKey="control" name="Control" stroke="#6366f1" dot={false} strokeWidth={2} />
        <Line type="monotone" dataKey="variant" name="Variant" stroke="#a78bfa" dot={false} strokeWidth={2} />
      </LineChart>
    </ResponsiveContainer>
  );
}
