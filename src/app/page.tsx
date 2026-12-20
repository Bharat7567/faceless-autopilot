import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <div className="max-w-2xl">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-white/70">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          Autopilot pipeline · every 6 hours
        </div>
        <h1 className="text-4xl font-bold leading-tight sm:text-5xl">
          Faceless Video{" "}
          <span className="bg-gradient-to-r from-brand-light to-fuchsia-400 bg-clip-text text-transparent">
            Automation
          </span>
        </h1>
        <p className="mt-5 text-base leading-relaxed text-white/60">
          AI writes the script, renders the video, and posts it to YouTube,
          Facebook and Instagram — fully on autopilot. Connect your accounts,
          queue topics, and let the worker pipeline do the rest.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/dashboard/accounts" className="btn-primary">
            Connect Accounts
          </Link>
          <Link href="/dashboard/queue" className="btn-secondary">
            Manage Queue
          </Link>
        </div>
      </div>
    </main>
  );
}
