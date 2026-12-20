import { NextResponse } from "next/server";
import { getSetting, getRedirectUris } from "@/lib/settings";

const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

export async function GET(req: Request) {
  const clientId = await getSetting("GOOGLE_CLIENT_ID");
  if (!clientId) {
    return NextResponse.json(
      { error: "GOOGLE_CLIENT_ID is not configured" },
      { status: 500 },
    );
  }

  const origin = new URL(req.url).origin;
  const { google: computedRedirect } = await getRedirectUris();
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI || computedRedirect || `${origin}/api/auth/youtube/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state: "youtube",
  });

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  return NextResponse.redirect(authUrl);
}
