// packages/dashboard/src/components/TestStatusControls.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Pause, CheckCircle } from "lucide-react";

interface Props {
  testId: string;
  currentStatus: string;
}

export function TestStatusControls({ testId, currentStatus }: Props) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function setStatus(status: string) {
    setLoading(true);
    await fetch(`/api/tests/${testId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setLoading(false);
    router.refresh();
  }

  return (
    <div className="flex gap-2">
      {currentStatus !== "running" && currentStatus !== "completed" && (
        <button
          onClick={() => setStatus("running")}
          disabled={loading}
          className="flex items-center gap-1.5 bg-green-700 hover:bg-green-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          <Play size={13} />
          {currentStatus === "paused" ? "Resume" : "Start Test"}
        </button>
      )}

      {currentStatus === "running" && (
        <button
          onClick={() => setStatus("paused")}
          disabled={loading}
          className="flex items-center gap-1.5 bg-yellow-700 hover:bg-yellow-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          <Pause size={13} />
          Pause
        </button>
      )}

      {(currentStatus === "running" || currentStatus === "paused") && (
        <button
          onClick={() => setStatus("completed")}
          disabled={loading}
          className="flex items-center gap-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          <CheckCircle size={13} />
          End Test
        </button>
      )}
    </div>
  );
}
