"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

type Platform = "YOUTUBE" | "FACEBOOK" | "INSTAGRAM";

interface Account {
  id: string;
  platform: Platform;
  name: string;
  accountId: string;
  createdAt: string;
}

const PLATFORM_META: Record<Platform, { label: string; color: string }> = {
  YOUTUBE: { label: "YouTube", color: "bg-red-500/15 text-red-300" },
  FACEBOOK: { label: "Facebook", color: "bg-blue-500/15 text-blue-300" },
  INSTAGRAM: { label: "Instagram", color: "bg-pink-500/15 text-pink-300" },
};

function AccountsPageInner() {
  const searchParams = useSearchParams();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const connected = searchParams.get("connected");
  const oauthError = searchParams.get("error");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/accounts");
      const data = await res.json();
      setAccounts(data.accounts ?? []);
    } catch {
      setError("Failed to load connected accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const youtubeAccounts = accounts.filter((a) => a.platform === "YOUTUBE");
  const facebookAccounts = accounts.filter((a) => a.platform === "FACEBOOK");
  const instagramAccounts = accounts.filter((a) => a.platform === "INSTAGRAM");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Connected Accounts</h1>
        <p className="mt-1 text-sm text-white/50">
          Connect your channels once — the pipeline will auto-post to them.
        </p>
      </div>

      {connected && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          ✅ Account connected successfully.
        </div>
      )}
      {oauthError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          ⚠️ Connection failed: {oauthError.slice(0, 200)}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-500/15 text-xl">
              ▶️
            </span>
            <div>
              <h2 className="font-semibold">YouTube Channel</h2>
              <p className="text-xs text-white/50">
                Upload videos with your channel
              </p>
            </div>
          </div>
          <a href="/api/auth/youtube" className="btn-primary mt-4 w-full" target="_blank" rel="noopener noreferrer">
            Connect YouTube Channel
          </a>
        </div>

        <div className="card">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-500/15 text-xl">
              👥
            </span>
            <div>
              <h2 className="font-semibold">Facebook &amp; Instagram</h2>
              <p className="text-xs text-white/50">
                Connect your Page and linked IG Business
              </p>
            </div>
          </div>
          <a href="/api/auth/meta" className="btn-primary mt-4 w-full" target="_blank" rel="noopener noreferrer">
            Connect Facebook &amp; Instagram
          </a>
        </div>
      </div>

      <div className="space-y-6">
        <AccountSection
          title="YouTube"
          accounts={youtubeAccounts}
          loading={loading}
          meta={PLATFORM_META.YOUTUBE}
        />
        <AccountSection
          title="Facebook Pages"
          accounts={facebookAccounts}
          loading={loading}
          meta={PLATFORM_META.FACEBOOK}
        />
        <AccountSection
          title="Instagram Business"
          accounts={instagramAccounts}
          loading={loading}
          meta={PLATFORM_META.INSTAGRAM}
        />
      </div>

      {error && <p className="text-sm text-red-300">{error}</p>}
    </div>
  );
}

function AccountSection({
  title,
  accounts,
  loading,
  meta,
}: {
  title: string;
  accounts: Account[];
  loading: boolean;
  meta: { label: string; color: string };
}) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-white/40">
        {title}
      </h3>
      {loading ? (
        <p className="text-sm text-white/40">Loading…</p>
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-white/40">
          No {meta.label} account connected yet.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {accounts.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`badge ${meta.color}`}
                >
                  {meta.label}
                </span>
                <span className="text-sm font-medium">{a.name}</span>
              </div>
              <span className="h-2 w-2 rounded-full bg-emerald-400" title="Connected" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AccountsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-white/40">Loading…</p>}>
      <AccountsPageInner />
    </Suspense>
  );
}
