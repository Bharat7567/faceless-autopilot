import { NextResponse } from "next/server";
import { getSetting, getRedirectUris } from "@/lib/settings";

const SCOPES = [
  "pages_manage_posts",
  "pages_read_engagement",
  "business_management",
  "instagram_basic",
  "instagram_content_publish",
];

export async function GET(req: Request) {
  const appId = await getSetting("META_APP_ID");
  if (!appId) {
    return NextResponse.json(
      { error: "META_APP_ID is not configured" },
      { status: 500 },
    );
  }

  const origin = new URL(req.url).origin;
  const { meta: computedRedirect } = await getRedirectUris();
  const redirectUri =
    process.env.META_REDIRECT_URI || computedRedirect || `${origin}/api/auth/meta/callback`;

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    state: "meta",
    scope: SCOPES.join(","),
    response_type: "code",
  });

  const authUrl = `https://www.facebook.com/v20.0/dialog/oauth?${params.toString()}`;
  return NextResponse.redirect(authUrl);
}
