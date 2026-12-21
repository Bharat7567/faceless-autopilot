"use client";

import { useCallback, useEffect, useState } from "react";

type Platform = "YOUTUBE" | "FACEBOOK" | "INSTAGRAM";
type Niche = "HORROR" | "STOICISM" | "TECH" | "FACTS";
type Format = "SHORTS" | "LONG";
type Status =
  | "QUEUED"
  | "GENERATING"
  | "RENDERED"
  | "PUBLISHING"
  | "PUBLISHED"
  | "FAILED";

interface Account {
  id: string;
  platform: Platform;
  name: string;
}

interface Topic {
  id: string;
  title: string;
  niche: Niche;
  format: Format;
  status: Status;
  progress: number;
  step: string;
  error: string | null;
  videoUrl: string | null;
  createdAt: string;
  accounts: Array<{ account: Account }>;
}

const NICHES: Array<{ value: Niche; label: string }> = [
  { value: "HORROR", label: "Horror" },
  { value: "STOICISM", label: "Stoicism" },
  { value: "TECH", label: "Tech" },
  { value: "FACTS", label: "Facts" },
];

const FORMATS: Array<{ value: Format; label: string }> = [
  { value: "SHORTS", label: "9:16 Shorts / Reels" },
  { value: "LONG", label: "16:9 Long-form" },
];

const STATUS_STYLE: Record<Status, string> = {
  QUEUED: "bg-white/10 text-white/70",
  GENERATING: "bg-amber-500/15 text-amber-300",
  RENDERED: "bg-sky-500/15 text-sky-300",
  PUBLISHING: "bg-amber-500/15 text-amber-300",
  PUBLISHED: "bg-emerald-500/15 text-emerald-300",
  FAILED: "bg-red-500/15 text-red-300",
};

export default function QueuePage() {
  const [topicsText, setTopicsText] = useState("");
  const [niche, setNiche] = useState<Niche>("FACTS");
  const [format, setFormat] = useState<Format>("SHORTS");
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [runningAutopilot, setRunningAutopilot] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);

  const load = useCallback(async () => {
    const [accountsRes, topicsRes] = await Promise.all([
      fetch("/api/accounts"),
      fetch("/api/topics"),
    ]);
    const accountsData = await accountsRes.json();
    const topicsData = await topicsRes.json();
    setAccounts(accountsData.accounts ?? []);
    setTopics(topicsData.topics ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    // Poll topics every 2 seconds while autopilot is running or there are active topics
    const pollInterval = setInterval(() => {
      load();
    }, 2000);
    return () => clearInterval(pollInterval);
  }, [load]);

  const toggleAccount = (id: string) => {
    setSelectedAccounts((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );
  };

  const runAutopilot = async () => {
    setRunningAutopilot(true);
    setMessage(null);
    try {
      const res = await fetch("/api/autopilot/run", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Autopilot run failed.");
      } else if (data.message) {
        setMessage(data.message);
      } else {
        setMessage(`Published "${data.title}" — autopilot complete.`);
      }
      load();
    } catch {
      setMessage("Network error running autopilot.");
    } finally {
      setRunningAutopilot(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const titles = topicsText
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
    if (titles.length === 0) {
      setMessage("Enter at least one topic.");
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topics: titles,
          niche,
          format,
          accountIds: selectedAccounts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Failed to add topics.");
      } else {
        setMessage(`Added ${data.topics.length} topic(s) to the queue.`);
        setTopicsText("");
        setSelectedAccounts([]);
        load();
      }
    } catch {
      setMessage("Network error adding topics.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Topic &amp; Niche Queue</h1>
        <p className="mt-1 text-sm text-white/50">
          Bulk-add video topics. The autopilot generates and auto-posts each one.
        </p>
      </div>

      <form onSubmit={submit} className="card space-y-5">
        <div>
          <label className="label">Topics (one per line)</label>
          <textarea
            className="input min-h-[120px]"
            placeholder={"5 Scary Deep Sea Facts\nStoic Lessons from Marcus Aurelius\nHow AI is Changing Video Editing"}
            value={topicsText}
            onChange={(e) => setTopicsText(e.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Target niche</label>
            <select
              className="input"
              value={niche}
              onChange={(e) => setNiche(e.target.value as Niche)}
            >
              {NICHES.map((n) => (
                <option key={n.value} value={n.value}>
                  {n.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Video format</label>
            <select
              className="input"
              value={format}
              onChange={(e) => setFormat(e.target.value as Format)}
            >
              {FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Auto-post to</label>
          {accounts.length === 0 ? (
            <p className="text-sm text-white/40">
              No accounts connected yet.{" "}
              <a href="/dashboard/accounts" className="text-brand-light underline">
                Connect accounts
              </a>{" "}
              first.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {accounts.map((a) => (
                <label
                  key={a.id}
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3"
                >
                  <input
                    type="checkbox"
                    checked={selectedAccounts.includes(a.id)}
                    onChange={() => toggleAccount(a.id)}
                    className="h-4 w-4 accent-[#6d28d9]"
                  />
                  <span className="text-sm font-medium">{a.name}</span>
                  <span className="ml-auto text-xs text-white/40">
                    {a.platform}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        {message && <p className="text-sm text-white/70">{message}</p>}

        <button type="submit" className="btn-primary w-full" disabled={submitting}>
          {submitting ? "Adding…" : "Add to Queue"}
        </button>
      </form>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Queue ({topics.length})</h2>
          <button
            type="button"
            onClick={runAutopilot}
            disabled={runningAutopilot || loading || topics.length === 0}
            className="btn-secondary"
          >
            {runningAutopilot ? "Running…" : "▶ Run Autopilot Now"}
          </button>
        </div>
        {loading ? (
          <p className="text-sm text-white/40">Loading…</p>
        ) : topics.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center text-sm text-white/40">
            No topics yet. Add some above.
          </div>
        ) : (
          <div className="space-y-3">
            {topics.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`badge ${STATUS_STYLE[t.status]}`}>
                    {t.status}
                  </span>
                  <span className="badge bg-white/10 text-white/70">
                    {t.niche}
                  </span>
                  <span className="badge bg-white/10 text-white/70">
                    {t.format === "SHORTS" ? "9:16" : "16:9"}
                  </span>
                </div>
                <p className="mt-2 font-medium">{t.title}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/50">
                  <span>→</span>
                  {t.accounts.length === 0 ? (
                    <span>no accounts</span>
                  ) : (
                    t.accounts.map(({ account }) => (
                      <span key={account.id} className="badge bg-white/5 text-white/60">
                        {account.name}
                      </span>
                    ))
                  )}
                </div>
                {t.error && (
                  <p className="mt-2 text-xs text-red-300">⚠️ {t.error}</p>
                )}
                {/* Progress bar and step indicator */}
                <div className="mt-3">
                  <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-width duration-300 ${
                        t.status === "FAILED"
                          ? "bg-red-500"
                          : t.status === "PUBLISHED"
                            ? "bg-emerald-500"
                            : t.status === "PUBLISHING"
                              ? "bg-amber-500"
                              : t.status === "RENDERED"
                                ? "bg-sky-500"
                                : t.status === "GENERATING"
                                  ? "bg-amber-500"
                                  : "bg-white/10"
                      }`}
                      style={{ width: `${t.progress}%` }}
                    />
                  </div>
                  <span className="text-xs text-white/60 ml-2">{t.step}</span>
                </div>
                {t.videoUrl && (
                  <a
                    href={t.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block text-xs text-brand-light underline"
                  >
                    View post
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
