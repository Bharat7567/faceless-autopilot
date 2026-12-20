import { NextResponse } from "next/server";
import { publishTopic } from "@/lib/pipeline";

export async function POST(req: Request) {
  let body: { topicId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.topicId) {
    return NextResponse.json({ error: "topicId is required" }, { status: 400 });
  }

  try {
    const postLinks = await publishTopic(body.topicId);
    return NextResponse.json({ ok: true, postLinks });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
