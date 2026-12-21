import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateTopic, publishTopic } from "@/lib/pipeline";
import { getBackoffDelay } from "@/lib/gemini";

/**
 * POST /api/autopilot/run — manually trigger the generate + publish pipeline
 * for the next pending (QUEUED) topic. Used by the "Run Autopilot Now"
 * button on the dashboard.
 *
 * Retry behaviour:
 * - On temporary Gemini errors: increments retryCount, sets status to RETRYING,
 *   schedules nextRetryAt with backoff (30s -> 1m -> 2m -> 5m -> 10m).
 * - Permanently fails only when retryCount >= maxRetries.
 * - Force retry via POST /api/topics/[id]/retry will reset nextRetryAt and trigger immediately.
 */
export async function POST() {
  const next = await prisma.topic.findFirst({
    where: { status: "QUEUED" },
    orderBy: { createdAt: "asc" },
  });

  if (!next) {
    return NextResponse.json(
      { ok: true, message: "No queued topics to process." },
      { status: 200 },
    );
  }

  try {
    await generateTopic(next.id);
  } catch (genErr) {
    const genErrMsg =
      genErr instanceof Error ? genErr.message : String(genErr);

    // If topic has remaining retries, schedule a retry
    if (next.retryCount < (next.maxRetries ?? 5)) {
      await prisma.topic.update({
        where: { id: next.id },
        data: {
          retryCount: next.retryCount + 1,
          status: "RETRYING" as const,
          error: genErrMsg,
          nextRetryAt: new Date(Date.now() + getBackoffDelay(next.retryCount + 1)),
        },
      });
    } else {
      // Max retries exceeded, permanently fail
      await prisma.topic.update({
        where: { id: next.id },
        data: {
          status: "FAILED" as const,
          error: genErrMsg,
        },
      });
    }
  }

  try {
    const postLinks = await publishTopic(next.id);
    return NextResponse.json({
      ok: true,
      topicId: next.id,
      title: next.title,
      postLinks,
    });
  } catch (publishErr) {
    const publishErrMsg =
      publishErr instanceof Error ? publishErr.message : String(publishErr);

    // If topic has remaining retries, schedule a retry for publish failure too
    if (next.retryCount < (next.maxRetries ?? 5)) {
      await prisma.topic.update({
        where: { id: next.id },
        data: {
          retryCount: next.retryCount + 1,
          status: "RETRYING" as const,
          error: publishErrMsg,
          nextRetryAt: new Date(Date.now() + getBackoffDelay(next.retryCount + 1)),
        },
      });
    } else {
      // Max retries exceeded, permanently fail
      await prisma.topic.update({
        where: { id: next.id },
        data: {
          status: "FAILED" as const,
          error: publishErrMsg,
        },
      });
    }

    return NextResponse.json({
      ok: false,
      topicId: next.id,
      error: publishErrMsg,
    });
  }
}