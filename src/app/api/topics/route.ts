import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const topics = await prisma.topic.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      accounts: {
        include: { account: true },
      },
    },
  });
  return NextResponse.json({ topics });
}

export async function POST(req: Request) {
  let body: {
    topics?: string[];
    niche?: string;
    format?: string;
    accountIds?: string[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const titles = (body.topics ?? [])
    .map((t) => t.trim())
    .filter(Boolean);
  const niche = body.niche ?? "FACTS";
  const format = body.format ?? "SHORTS";
  const accountIds = body.accountIds ?? [];

  if (titles.length === 0) {
    return NextResponse.json(
      { error: "At least one topic title is required" },
      { status: 400 },
    );
  }

  const validNiches = ["HORROR", "STOICISM", "TECH", "FACTS"];
  const validFormats = ["SHORTS", "LONG"];
  if (!validNiches.includes(niche) || !validFormats.includes(format)) {
    return NextResponse.json({ error: "Invalid niche or format" }, { status: 400 });
  }

  const created = [];
  for (const title of titles) {
    const topic = await prisma.topic.create({
      data: {
        title,
        niche: niche as never,
        format: format as never,
        accounts: {
          create: accountIds.map((accountId) => ({ accountId })),
        },
      },
    });
    created.push(topic);
  }

  return NextResponse.json({ topics: created }, { status: 201 });
}
