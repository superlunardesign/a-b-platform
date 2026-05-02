// packages/dashboard/src/app/page.tsx
// Overview: list of all sites and their running tests

import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { PlusCircle, Globe, FlaskConical } from "lucide-react";

export default async function HomePage() {
  const supabase = createClient();

  const { data: sites } = await supabase
    .from("sites")
    .select(`
      id, name, domain, created_at,
      tests(id, name, status)
    `)
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 p-8">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-10">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">AB Platform</h1>
            <p className="text-gray-400 mt-1">Split testing & analytics</p>
          </div>
          <Link
            href="/sites/new"
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <PlusCircle size={16} />
            Add Site
          </Link>
        </div>

        {/* Sites list */}
        {!sites || sites.length === 0 ? (
          <div className="text-center py-20 text-gray-500">
            <Globe size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-lg">No sites yet</p>
            <p className="text-sm mt-1">Add your first site to start testing</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {sites.map((site) => {
              const runningTests = site.tests?.filter((t) => t.status === "running") ?? [];
              return (
                <Link
                  key={site.id}
                  href={`/sites/${site.id}`}
                  className="block bg-gray-900 border border-gray-800 rounded-xl p-6 hover:border-indigo-500 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-semibold text-lg">{site.name}</h2>
                      <p className="text-gray-400 text-sm mt-0.5">{site.domain}</p>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-gray-400">
                      <FlaskConical size={14} />
                      <span>
                        {runningTests.length} running
                        {site.tests && site.tests.length > 0
                          ? ` / ${site.tests.length} total`
                          : ""}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
