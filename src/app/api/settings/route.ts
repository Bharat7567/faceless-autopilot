import { NextResponse } from "next/server";
import {
  MANAGED_KEYS,
  getAllSettings,
  getRedirectUris,
  maskSecret,
  saveSettings,
} from "@/lib/settings";

/**
 * GET /api/settings — returns current values (secrets masked) plus the
 * generated Google/Meta redirect URIs.
 */
export async function GET() {
  const all = await getAllSettings();
  const { google, meta } = await getRedirectUris();

  const masked: Record<string, string> = {};
  for (const key of MANAGED_KEYS) {
    const isSecret = /SECRET|_ID|_KEY/.test(key);
    masked[key] = isSecret ? maskSecret(all[key]) : (all[key] ?? "");
  }

  return NextResponse.json({
    settings: masked,
    redirectUris: { google, meta },
  });
}

/**
 * POST /api/settings — saves browser-edited keys. Blank values are ignored.
 */
export async function POST(req: Request) {
  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const allowed: Record<string, string> = {};
  for (const key of MANAGED_KEYS) {
    if (typeof body[key] === "string") {
      allowed[key] = body[key];
    }
  }

  const saved = await saveSettings(allowed);
  const { google, meta } = await getRedirectUris();

  return NextResponse.json({ ok: true, settings: saved, redirectUris: { google, meta } });
}
