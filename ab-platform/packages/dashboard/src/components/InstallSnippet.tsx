// packages/dashboard/src/components/InstallSnippet.tsx
"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

interface Props {
  siteId: string;
}

export function InstallSnippet({ siteId }: Props) {
  const [copied, setCopied] = useState(false);

  const pluginUrl = process.env.NEXT_PUBLIC_PLUGIN_URL ?? "https://your-cdn.com/ab.js";

  const snippet = `<script>
  window.AB_CONFIG = {
    siteId: '${siteId}',
    apiUrl: '${process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://your-project.supabase.co"}/functions/v1'
  };
</script>
<script src="${pluginUrl}" async></script>`;

  const copy = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-gray-800 bg-gray-800/50">
        <span className="text-xs text-gray-400 font-mono">Add to your site&apos;s &lt;head&gt;</span>
        <button
          onClick={copy}
          className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors"
        >
          {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <pre className="text-xs text-gray-300 p-4 overflow-x-auto leading-relaxed font-mono">
        {snippet}
      </pre>
    </div>
  );
}
