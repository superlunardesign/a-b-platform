// packages/dashboard/src/components/StatCard.tsx

interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
}

export function StatCard({ label, value, sub, highlight }: StatCardProps) {
  return (
    <div
      className={`rounded-xl p-5 border transition-colors
        ${highlight
          ? "bg-indigo-900/20 border-indigo-700/50"
          : "bg-gray-900 border-gray-800"}`}
    >
      <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">{label}</p>
      <p className={`text-2xl font-bold ${highlight ? "text-indigo-300" : "text-white"}`}>
        {value}
      </p>
      {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}
