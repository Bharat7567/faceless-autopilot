import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSetting, getRedirectUris, getPublicBaseUrl } from "@/lib/settings";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error || !code) {
    return NextResponse.redirect(
      `${await getPublicBaseUrl(req)}/dashboard/accounts?error=${encodeURIComponent(error || "no_code")}`,
    );
  }

  const origin = await getPublicBaseUrl(req);
  const { google: computedRedirect } = await getRedirectUris();
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI || computedRedirect || `${origin}/api/auth/youtube/callback`;

  // Exchange authorization code for tokens.
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: (await getSetting("GOOGLE_CLIENT_ID")) ?? "",
      client_secret: (await getSetting("GOOGLE_CLIENT_SECRET")) ?? "",
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    return NextResponse.redirect(
      `${origin}/dashboard/accounts?error=${encodeURIComponent(`token_exchange_failed: ${body}`)}`,
    );
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };

  // Fetch channel identity.
  const channelsRes = await fetch(
    `https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true`,
    {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    },
  );
  if (!channelsRes.ok) {
    return NextResponse.redirect(
      `${await getPublicBaseUrl(req)}/dashboard/accounts?error=${encodeURIComponent("channel_fetch_failed")}`,
    );
  }
  const channels = (await channelsRes.json()) as {
    items?: Array<{ id: string; snippet?: { title?: string } }>;
  };
  const channel = channels.items?.[0];

  const expiresAt = tokens.expires_in
    ? new Date(Date.now() + tokens.expires_in * 1000)
    : null;

  await prisma.account.upsert({
    where: {
      // unique constraint on (platform, accountId) — see schema note
      platform_accountId: {
        platform: "YOUTUBE",
        accountId: channel?.id ?? "unknown",
      },
    },
    update: {
      name: channel?.snippet?.title ?? "YouTube Channel",
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? null,
      tokenExpiresAt: expiresAt,
    },
    create: {
      platform: "YOUTUBE",
      name: channel?.snippet?.title ?? "YouTube Channel",
      accountId: channel?.id ?? "unknown",
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? null,
      tokenExpiresAt: expiresAt,
    },
  });

  return NextResponse.redirect(`${await getPublicBaseUrl(req)}/dashboard/accounts?connected=youtube`);
}
