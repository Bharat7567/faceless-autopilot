"use client";

import { useCallback, useEffect, useState } from "react";

const FIELDS: Array<{
  key: string;
  label: string;
  secret: boolean;
  placeholder: string;
  hint?: string;
}> = [
  {
    key: "NEXT_PUBLIC_BASE_URL",
    label: "Base URL",
    secret: false,
    placeholder: "https://your-app.onrender.com",
    hint: "Your public app URL (no trailing slash). Used for OAuth redirects and Instagram video URLs.",
  },
  {
    key: "GEMINI_API_KEY",
    label: "Gemini API Key",
    secret: true,
    placeholder: "AIza…",
    hint: "From https://aistudio.google.com/apikey",
  },
  {
    key: "GOOGLE_CLIENT_ID",
    label: "Google Client ID",
    secret: true,
    placeholder: "xxxx.apps.googleusercontent.com",
  },
  {
    key: "GOOGLE_CLIENT_SECRET",
    label: "Google Client Secret",
    secret: true,
    placeholder: "GOCSPX-…",
  },
  {
    key: "META_APP_ID",
    label: "Meta App ID",
    secret: true,
    placeholder: "1234567890",
  },
  {
    key: "META_APP_SECRET",
    label: "Meta App Secret",
    secret: true,
    placeholder: "…",
  },
  {
    key: "CRON_SECRET",
    label: "Cron Secret",
    secret: true,
    placeholder: "auto-generated",
    hint: "Leave blank to auto-generate a secure value. Sent in the X-Cron-Secret header.",
  },
];

export default function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [redirectUris, setRedirectUris] = useState<{ google: string; meta: string }>({
    google: "",
    meta: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/settings");
      const data = await res.json();
      setValues(data.settings ?? {});
      setRedirectUris(data.redirectUris ?? { google: "", meta: "" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setMessage("Clipboard unavailable in this browser.");
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Failed to save settings.");
      } else {
        setValues(data.settings ?? {});
        setRedirectUris(data.redirectUris ?? { google: "", meta: "" });
        setMessage("Settings saved. They take effect immediately.");
      }
    } catch {
      setMessage("Network error saving settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="mt-1 text-sm text-white/50">
          Configure API keys and OAuth credentials from the browser. Saved values
          are stored and take effect without redeploying.
        </p>
      </div>

      <div className="card space-y-4">
        <h2 className="text-lg font-semibold">OAuth Redirect URIs</h2>
        <p className="text-sm text-white/50">
          Add these exact URLs to your Google Cloud and Meta app authorized
          redirect URIs.
        </p>

        {[
          { id: "google", label: "Google (YouTube)", value: redirectUris.google },
          { id: "meta", label: "Meta (Facebook & Instagram)", value: redirectUris.meta },
        ].map((r) => (
          <div key={r.id} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="label">{r.label}</p>
              <code className="block truncate rounded-lg bg-white/5 px-3 py-2 text-xs text-white/80">
                {r.value || "Set a Base URL below to generate."}
              </code>
            </div>
            <button
              type="button"
              onClick={() => r.value && copy(r.value, r.id)}
              disabled={!r.value}
              className="btn-secondary shrink-0"
            >
              {copied === r.id ? "✓ Copied" : "Copy"}
            </button>
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="card space-y-5">
        <h2 className="text-lg font-semibold">Keys &amp; Credentials</h2>
        {loading ? (
          <p className="text-sm text-white/40">Loading…</p>
        ) : (
          FIELDS.map((f) => (
            <div key={f.key}>
              <label className="label">{f.label}</label>
              <input
                className="input"
                type={f.secret ? "password" : "text"}
                placeholder={f.placeholder}
                value={values[f.key] ?? ""}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                }
                autoComplete="off"
                spellCheck={false}
              />
              {f.hint && <p className="mt-1 text-xs text-white/40">{f.hint}</p>}
            </div>
          ))
        )}

        {message && <p className="text-sm text-white/70">{message}</p>}

        <button type="submit" className="btn-primary w-full" disabled={saving || loading}>
          {saving ? "Saving…" : "Save Settings"}
        </button>
      </form>
    </div>
  );
}
