import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateTopic, publishTopic } from "@/lib/pipeline";

/**
 * POST /api/autopilot/run — manually trigger the generate + publish pipeline
 * for the next pending (QUEUED) topic. Used by the "Run Autopilot Now"
 * button on the dashboard.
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
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, topicId: next.id, error: message }, { status: 500 });
  }

  try {
    const postLinks = await publishTopic(next.id);
    return NextResponse.json({
      ok: true,
      topicId: next.id,
      title: next.title,
      postLinks,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, topicId: next.id, error: message }, { status: 500 });
  }
}
