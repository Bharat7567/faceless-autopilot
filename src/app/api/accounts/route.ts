import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const accounts = await prisma.account.findMany({
    orderBy: [{ platform: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({ accounts });
}
