import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { generateTopic, publishTopic } from "@/lib/pipeline";

/**
 * Autopilot: triggered by an external cron service (cron-job.org, GitHub
 * Actions, etc.) every 6 hours. Protected by the CRON_SECRET header.
 */
export async function GET(req: Request) {
  const secret = await getSetting("CRON_SECRET");
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured" },
      { status: 500 },
    );
  }

  const provided = req.headers.get("x-cron-secret");
  if (provided !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const queued = await prisma.topic.findMany({
    where: { status: "QUEUED" },
    orderBy: { createdAt: "asc" },
  });

  const results = {
    generated: 0,
    published: 0,
    failed: [] as string[],
  };

  for (const topic of queued) {
    try {
      await generateTopic(topic.id);
      results.generated += 1;
    } catch {
      results.failed.push(`${topic.id}:generate`);
      continue;
    }

    try {
      await publishTopic(topic.id);
      results.published += 1;
    } catch {
      results.failed.push(`${topic.id}:publish`);
    }
  }

  return NextResponse.json({ ok: true, ...results });
}
