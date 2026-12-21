import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/topics/[id]/retry — Force Retry
 *
 * Resets nextRetryAt to null and immediately triggers generation/publish.
 * Only available if retryCount < maxRetries; otherwise returns 400.
 */
export async function POST(req: Request) {
  // Extract topic id from the URL path /api/topics/[id]/retry
  const url = new URL(req.url);
  const pathParts = url.pathname.split("/");
  const id = pathParts[pathParts.length - 2]; // e.g., /api/topics/[id]/retry -> id is at index -2

  // Check the topic's current retry state
  const topic = await prisma.topic.findUnique({
    where: { id },
  });

  if (!topic) {
    return NextResponse.json({ error: "Topic not found" }, { status: 404 });
  }

  if (topic.retryCount >= (topic.maxRetries ?? 5)) {
    return NextResponse.json(
      {
        error:
          "Max retries exceeded. Cannot force retry. Marked as FAILED.",
      },
      { status: 400 },
    );
  }

  // Reset nextRetryAt to null so it gets picked up immediately by the cron
  await prisma.topic.update({
    where: { id },
    data: {
      retryCount: topic.retryCount + 1,
      status: "RETRYING" as const,
      nextRetryAt: null,
      error: null,
    },
  });

  return NextResponse.json({
    ok: true,
    topicId: id,
    message: "Force retry triggered. Topic will be processed on next cron run.",
    previousRetryCount: topic.retryCount,
    newRetryCount: topic.retryCount + 1,
  });
}