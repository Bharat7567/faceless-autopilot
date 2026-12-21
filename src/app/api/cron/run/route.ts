import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSetting, getPublicBaseUrl } from "@/lib/settings";
import { generateTopic, publishTopic } from "@/lib/pipeline";
import { getBackoffDelay } from "@/lib/gemini";

type RetryStatus = "QUEUED" | "RETRYING" | "FAILED";

/**
 * Autopilot: triggered by an external cron service (cron-job.org, GitHub
 * Actions, etc.) every 6 hours. Protected by the CRON_SECRET header.
 *
 * Behaviour:
 * - Picks up topics with status "QUEUED" OR nextRetryAt <= now (auto-retry).
 * - On temporary Gemini errors (503, 429): increments retryCount, sets status to RETRYING,
 *   schedules nextRetryAt with backoff (30s -> 1m -> 2m -> 5m -> 10m).
 * - Permanently fails only when retryCount >= maxRetries.
 * - Successful generation → publish; if publish fails and retries remain, also retries.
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

  // Pick up topics that are queued OR due for retry
  const now = new Date();
  const topics = await prisma.topic.findMany({
    where: {
      OR: [
        { status: "QUEUED" },
        {
          nextRetryAt: {
            lte: now,
          },
        },
      ],
    },
    orderBy: { createdAt: "asc" },
  });

  const results = {
    generated: 0,
    published: 0,
    failed: [] as string[],
    retried: 0,
    permanently_failed: [] as string[],
  };

  for (const topic of topics) {
    try {
      await generateTopic(topic.id);
      results.generated += 1;

      // After successful generation, try to publish
      try {
        await publishTopic(topic.id);
        results.published += 1;
      } catch (publishErr) {
        const publishErrMsg =
          publishErr instanceof Error ? publishErr.message : String(publishErr);

        // If topic has remaining retries, schedule a retry for publish failure too
        if (topic.retryCount < (topic.maxRetries ?? 5)) {
          await prisma.topic.update({
            where: { id: topic.id },
            data: {
              retryCount: topic.retryCount + 1,
              status: "RETRYING" as const,
              error: publishErrMsg,
              nextRetryAt: new Date(Date.now() + getBackoffDelay(topic.retryCount + 1)),
            },
          });
          results.retried += 1;
        } else {
          // Max retries exceeded, permanently fail
          await prisma.topic.update({
            where: { id: topic.id },
            data: {
              status: "FAILED" as const,
              error: publishErrMsg,
            },
          });
          results.permanently_failed.push(`${topic.id}:publish`);
        }
      }
    } catch (genErr) {
      const genErrMsg =
        genErr instanceof Error ? genErr.message : String(genErr);

      // If topic has remaining retries, schedule a retry
      if (topic.retryCount < (topic.maxRetries ?? 5)) {
        await prisma.topic.update({
          where: { id: topic.id },
          data: {
            retryCount: topic.retryCount + 1,
            status: "RETRYING" as const,
            error: genErrMsg,
            nextRetryAt: new Date(Date.now() + getBackoffDelay(topic.retryCount + 1)),
          },
        });
        results.retried += 1;
      } else {
        // Max retries exceeded, permanently fail
        await prisma.topic.update({
          where: { id: topic.id },
          data: {
            status: "FAILED" as const,
            error: genErrMsg,
          },
        });
        results.permanently_failed.push(`${topic.id}:generate`);
      }
    }
  }

  return NextResponse.json({ ok: true, ...results });
}