// packages/dashboard/src/app/sites/[siteId]/page.tsx

import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, PlusCircle, Play, Pause, CheckCircle, FileEdit } from "lucide-react";
import { InstallSnippet } from "@/components/InstallSnippet";

interface SitePageProps {
  params: { siteId: string };
}

const STATUS_CONFIG = {
  draft:     { label: "Draft",     color: "text-gray-400 bg-gray-800",          icon: FileEdit },
  running:   { label: "Running",   color: "text-green-400 bg-green-900/40",      icon: Play },
  paused:    { label: "Paused",    color: "text-yellow-400 bg-yellow-900/40",    icon: Pause },
  completed: { label: "Completed", color: "text-blue-400 bg-blue-900/40",        icon: CheckCircle },
};

export default async function SitePage({ params }: SitePageProps) {
  const supabase = createClient();

  const { data: site } = await supabase
    .from("sites")
    .select("*")
    .eq("id", params.siteId)
    .single();

  if (!site) notFound();

  const { data: tests } = await supabase
    .from("tests")
    .select("id, name, status, control_url, variant_url, created_at, conversion_type")
    .eq("site_id", params.siteId)
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 p-8">
      <div className="max-w-5xl mx-auto">
        <Link href="/" className="flex items-center gap-2 text-gray-400 hover:text-white text-sm mb-6">
          <ArrowLeft size={14} /> All Sites
        </Link>

        {/* Site header */}
        <div className="flex items-start justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold">{site.name}</h1>
            <p className="text-gray-400 text-sm mt-0.5">{site.domain}</p>
          </div>
          <Link
            href={`/tests/new?site_id=${site.id}`}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <PlusCircle size={15} />
            New Test
          </Link>
        </div>

        {/* Install snippet */}
        <div className="mb-10">
          <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wide mb-3">
            Plugin Installation
          </h2>
          <InstallSnippet siteId={site.id} />
        </div>

        {/* Tests list */}
        <div>
          <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wide mb-3">
            Tests
          </h2>

          {!tests || tests.length === 0 ? (
            <div className="text-center py-16 text-gray-600 border border-dashed border-gray-800 rounded-xl">
              <p>No tests yet — create your first one above</p>
            </div>
          ) : (
            <div className="space-y-3">
              {tests.map((test) => {
                const statusCfg = STATUS_CONFIG[test.status as keyof typeof STATUS_CONFIG];
                const Icon = statusCfg.icon;
                return (
                  <Link
                    key={test.id}
                    href={`/tests/${test.id}`}
                    className="flex items-center justify-between bg-gray-900 border border-gray-800 rounded-xl px-6 py-4 hover:border-indigo-500 transition-colors"
                  >
                    <div className="flex-1 min-w-0 mr-4">
                      <p className="font-medium">{test.name}</p>
                      <p className="text-gray-500 text-xs mt-0.5 truncate">
                        {test.control_url} → {test.variant_url}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium ${statusCfg.color}`}
                      >
                        <Icon size={11} />
                        {statusCfg.label}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
