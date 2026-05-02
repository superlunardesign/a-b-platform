// packages/dashboard/src/app/tests/new/page.tsx
// Wizard to create a new A/B test

"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, FlaskConical } from "lucide-react";
import Link from "next/link";

type ConversionType = "url" | "element_click" | "form_submit";

const CONVERSION_LABELS: Record<ConversionType, { label: string; placeholder: string; help: string }> = {
  url: {
    label: "Destination URL",
    placeholder: "https://yoursite.com/thank-you/*",
    help: "Exact URL or path with /* wildcard. E.g. /thank-you/* matches any thank-you page.",
  },
  element_click: {
    label: "Element ID",
    placeholder: "buy-now-button",
    help: "The HTML id attribute of the element to track clicks on.",
  },
  form_submit: {
    label: "Submit Button ID",
    placeholder: "contact-form-submit",
    help: "The HTML id of the form's submit button (or the form itself).",
  },
};

function NewTestForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const siteId = searchParams.get("site_id") ?? "";

  const [form, setForm] = useState({
    name: "",
    control_url: "",
    variant_url: "",
    control_percentage: 50,
    variant_percentage: 50,
    conversion_type: "url" as ConversionType,
    conversion_value: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: string, value: string | number) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handlePercentageChange = (field: "control_percentage" | "variant_percentage", val: number) => {
    const other = 100 - val;
    if (field === "control_percentage") {
      setForm((f) => ({ ...f, control_percentage: val, variant_percentage: other }));
    } else {
      setForm((f) => ({ ...f, variant_percentage: val, control_percentage: other }));
    }
  };

  async function handleSubmit() {
    if (!siteId) { setError("No site selected"); return; }
    if (!form.name || !form.control_url || !form.variant_url || !form.conversion_value) {
      setError("Please fill in all fields");
      return;
    }

    setSaving(true);
    setError(null);

    const supabase = createClient();
    const { data, error: insertError } = await supabase
      .from("tests")
      .insert({
        site_id: siteId,
        name: form.name,
        status: "draft",
        control_url: form.control_url,
        variant_url: form.variant_url,
        control_percentage: form.control_percentage,
        variant_percentage: form.variant_percentage,
        conversion_type: form.conversion_type,
        conversion_value: form.conversion_value,
      })
      .select("id")
      .single();

    setSaving(false);

    if (insertError || !data) {
      setError(insertError?.message ?? "Failed to create test");
      return;
    }

    router.push(`/tests/${data.id}`);
  }

  const conversionMeta = CONVERSION_LABELS[form.conversion_type];

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 p-8">
      <div className="max-w-2xl mx-auto">
        <Link
          href={siteId ? `/sites/${siteId}` : "/"}
          className="flex items-center gap-2 text-gray-400 hover:text-white text-sm mb-8"
        >
          <ArrowLeft size={14} /> Back
        </Link>

        <div className="flex items-center gap-3 mb-8">
          <FlaskConical size={24} className="text-indigo-400" />
          <h1 className="text-2xl font-bold">New A/B Test</h1>
        </div>

        <div className="space-y-6">
          {/* Test name */}
          <Field label="Test Name">
            <input
              type="text"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Homepage CTA test"
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
            />
          </Field>

          {/* URLs */}
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Control URL" help="The original page being tested">
              <input
                type="url"
                value={form.control_url}
                onChange={(e) => set("control_url", e.target.value)}
                placeholder="https://yoursite.com/landing"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
              />
            </Field>
            <Field label="Variant URL" help="The challenger version to test">
              <input
                type="url"
                value={form.variant_url}
                onChange={(e) => set("variant_url", e.target.value)}
                placeholder="https://yoursite.com/landing-v2"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
              />
            </Field>
          </div>

          {/* Traffic split */}
          <Field label="Traffic Split">
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <label className="text-xs text-gray-400 mb-1 block">Control %</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={form.control_percentage}
                  onChange={(e) => handlePercentageChange("control_percentage", parseInt(e.target.value) || 50)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="text-gray-500 mt-5">/</div>
              <div className="flex-1">
                <label className="text-xs text-gray-400 mb-1 block">Variant %</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={form.variant_percentage}
                  onChange={(e) => handlePercentageChange("variant_percentage", parseInt(e.target.value) || 50)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="mt-2 h-2 rounded-full bg-gray-800 overflow-hidden">
              <div
                className="h-full bg-indigo-500 transition-all"
                style={{ width: `${form.control_percentage}%` }}
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {form.control_percentage}% control, {form.variant_percentage}% variant
            </p>
          </Field>

          {/* Conversion tracking */}
          <Field label="Conversion Goal">
            <div className="flex gap-2 mb-3">
              {(Object.keys(CONVERSION_LABELS) as ConversionType[]).map((t) => (
                <button
                  key={t}
                  onClick={() => set("conversion_type", t)}
                  className={`flex-1 py-2 rounded-lg text-xs font-medium capitalize transition-colors
                    ${form.conversion_type === t
                      ? "bg-indigo-600 text-white"
                      : "bg-gray-800 text-gray-400 hover:text-white"}`}
                >
                  {t.replace("_", " ")}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={form.conversion_value}
              onChange={(e) => set("conversion_value", e.target.value)}
              placeholder={conversionMeta.placeholder}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
            />
            <p className="text-xs text-gray-500 mt-1.5">{conversionMeta.help}</p>
          </Field>

          {error && (
            <p className="text-red-400 text-sm bg-red-900/20 border border-red-800/50 rounded-lg px-4 py-3">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              onClick={handleSubmit}
              disabled={saving}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white py-3 rounded-lg text-sm font-medium transition-colors"
            >
              {saving ? "Creating..." : "Create Test (Draft)"}
            </button>
          </div>
          <p className="text-xs text-gray-500 text-center">
            Tests are created as drafts. Start them from the test results page.
          </p>
        </div>
      </div>
    </main>
  );
}

export default function NewTestPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gray-950" />}>
      <NewTestForm />
    </Suspense>
  );
}

function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-200 mb-1.5">
        {label}
        {help && <span className="text-gray-500 font-normal text-xs ml-2">{help}</span>}
      </label>
      {children}
    </div>
  );
}
