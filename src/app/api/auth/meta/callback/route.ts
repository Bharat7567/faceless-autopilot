import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPublicBaseUrl, getRedirectUris, getSetting } from "@/lib/settings";

interface IgBusiness {
  id: string;
  username?: string;
}

interface PageItem {
  id: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: IgBusiness;
}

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
  const { meta: computedRedirect } = await getRedirectUris();
  const redirectUri =
    process.env.META_REDIRECT_URI || computedRedirect || `${origin}/api/auth/meta/callback`;

  // Exchange code for a short-lived user token.
  const tokenParams = new URLSearchParams({
    client_id: (await getSetting("META_APP_ID")) ?? "",
    client_secret: (await getSetting("META_APP_SECRET")) ?? "",
    redirect_uri: redirectUri,
    code,
  });
  const tokenRes = await fetch(
    `https://graph.facebook.com/v20.0/oauth/access_token?${tokenParams.toString()}`,
  );
  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    return NextResponse.redirect(
      `${origin}/dashboard/accounts?error=${encodeURIComponent(`meta_token_exchange_failed: ${body}`)}`,
    );
  }
  const tokenData = (await tokenRes.json()) as { access_token: string };

  // Exchange for a long-lived user token.
  const longParams = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: (await getSetting("META_APP_ID")) ?? "",
    client_secret: (await getSetting("META_APP_SECRET")) ?? "",
    fb_exchange_token: tokenData.access_token,
  });
  const longRes = await fetch(
    `https://graph.facebook.com/v20.0/oauth/access_token?${longParams.toString()}`,
  );
  if (!longRes.ok) {
    return NextResponse.redirect(
      `${origin}/dashboard/accounts?error=${encodeURIComponent("meta_long_lived_failed")}`,
    );
  }
  const longData = (await longRes.json()) as { access_token: string };
  const userToken = longData.access_token;
  const expiresAt = new Date(Date.now() + 55 * 24 * 60 * 60 * 1000);

  // Fetch pages (and their linked Instagram business accounts).
  const pagesRes = await fetch(
    `https://graph.facebook.com/v20.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${userToken}`,
  );
  if (!pagesRes.ok) {
    return NextResponse.redirect(
      `${origin}/dashboard/accounts?error=${encodeURIComponent("pages_fetch_failed")}`,
    );
  }
  const pagesData = (await pagesRes.json()) as { data?: PageItem[] };
  const pages = pagesData.data ?? [];

  if (pages.length === 0) {
    return NextResponse.redirect(
      `${origin}/dashboard/accounts?error=${encodeURIComponent("no_pages_found")}`,
    );
  }

  for (const page of pages) {
    // Store the Facebook Page.
    await prisma.account.upsert({
      where: {
        platform_accountId: {
          platform: "FACEBOOK",
          accountId: page.id,
        },
      },
      update: {
        name: page.name ?? "Facebook Page",
        accessToken: page.access_token ?? userToken,
        refreshToken: userToken,
        tokenExpiresAt: expiresAt,
      },
      create: {
        platform: "FACEBOOK",
        name: page.name ?? "Facebook Page",
        accountId: page.id,
        accessToken: page.access_token ?? userToken,
        refreshToken: userToken,
        tokenExpiresAt: expiresAt,
      },
    });

    // If the page has a linked Instagram business account, store it too.
    const ig = page.instagram_business_account;
    if (ig?.id) {
      await prisma.account.upsert({
        where: {
          platform_accountId: {
            platform: "INSTAGRAM",
            accountId: ig.id,
          },
        },
        update: {
          name: ig.username ?? "Instagram Business",
          accessToken: page.access_token ?? userToken,
          refreshToken: userToken,
          tokenExpiresAt: expiresAt,
        },
        create: {
          platform: "INSTAGRAM",
          name: ig.username ?? "Instagram Business",
          accountId: ig.id,
          accessToken: page.access_token ?? userToken,
          refreshToken: userToken,
          tokenExpiresAt: expiresAt,
        },
      });
    }
  }

  return NextResponse.redirect(`${await getPublicBaseUrl(req)}/dashboard/accounts?connected=meta`);
}
