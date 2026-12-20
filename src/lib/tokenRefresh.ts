import { prisma } from "./prisma";
import { getSetting } from "./settings";
import type { Account } from "@prisma/client";
import { Platform } from "@prisma/client";

/**
 * Exchange a Google OAuth refresh token for a fresh access token.
 */
async function refreshGoogleToken(account: Account) {
  if (!account.refreshToken) {
    throw new Error(`No refresh token for YouTube account ${account.id}`);
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: (await getSetting("GOOGLE_CLIENT_ID")) ?? "",
      client_secret: (await getSetting("GOOGLE_CLIENT_SECRET")) ?? "",
      refresh_token: account.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google token refresh failed (${res.status}): ${body}`);
  }
  const data = (await res.json()) as {
    access_token: string;
    expires_in?: number;
  };
  const expiresAt = data.expires_in
    ? new Date(Date.now() + data.expires_in * 1000)
    : null;
  return { accessToken: data.access_token, expiresAt };
}

/**
 * Meta access tokens are long-lived; exchange the current token for a
 * refreshed long-lived token (fb_exchange_token grant).
 */
async function refreshMetaToken(account: Account) {
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: (await getSetting("META_APP_ID")) ?? "",
    client_secret: (await getSetting("META_APP_SECRET")) ?? "",
    fb_exchange_token: account.accessToken,
  });
  const res = await fetch(
    `https://graph.facebook.com/v20.0/oauth/access_token?${params.toString()}`,
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Meta token refresh failed (${res.status}): ${body}`);
  }
  const data = (await res.json()) as { access_token: string };
  // Meta long-lived tokens last ~60 days; refresh again when close to expiry.
  const expiresAt = new Date(Date.now() + 55 * 24 * 60 * 60 * 1000);
  return { accessToken: data.access_token, expiresAt };
}

/**
 * Return a valid (non-expired) access token for an account, refreshing and
 * persisting it when necessary.
 */
export async function getValidAccessToken(
  account: Account,
): Promise<{ accessToken: string; account: Account }> {
  const isExpired =
    !account.tokenExpiresAt || account.tokenExpiresAt.getTime() <= Date.now();

  if (!isExpired) {
    return { accessToken: account.accessToken, account };
  }

  if (account.platform === Platform.YOUTUBE) {
    const refreshed = await refreshGoogleToken(account);
    const updated = await prisma.account.update({
      where: { id: account.id },
      data: {
        accessToken: refreshed.accessToken,
        tokenExpiresAt: refreshed.expiresAt,
      },
    });
    return { accessToken: refreshed.accessToken, account: updated };
  }

  const refreshed = await refreshMetaToken(account);
  const updated = await prisma.account.update({
    where: { id: account.id },
    data: {
      accessToken: refreshed.accessToken,
      tokenExpiresAt: refreshed.expiresAt,
    },
  });
  return { accessToken: refreshed.accessToken, account: updated };
}
