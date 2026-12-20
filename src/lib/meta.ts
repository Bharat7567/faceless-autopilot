import { promises as fs } from "fs";
import path from "path";
import { getSetting } from "./settings";
import type { Account } from "@prisma/client";

const GRAPH = "https://graph.facebook.com/v20.0";

/**
 * Upload a local MP4 to a Facebook Page (multipart file upload).
 * Returns the public post URL.
 */
export async function uploadToFacebookPage(
  account: Account,
  videoPath: string,
  metadata: { title: string; description: string },
): Promise<string> {
  const fileBuffer = await fs.readFile(videoPath);
  const filename = path.basename(videoPath);

  const form = new FormData();
  form.append("access_token", account.accessToken);
  form.append("title", metadata.title.slice(0, 100));
  form.append("description", metadata.description);
  form.append(
    "source",
    new Blob([fileBuffer], { type: "video/mp4" }),
    filename,
  );

  const res = await fetch(`${GRAPH}/${account.accountId}/videos`, {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Facebook upload failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) {
    throw new Error("Facebook upload returned no id");
  }
  return `https://www.facebook.com/${account.accountId}/videos/${data.id}`;
}

/**
 * Publish a video to an Instagram Business account. The Instagram Graph API
 * requires a publicly accessible video_url to create the media container, so
 * we build it from the base URL + the file's location in public/videos/.
 */
export async function publishToInstagram(
  account: Account,
  videoPath: string,
  caption: string,
): Promise<string> {
  const base = (await getSetting("NEXT_PUBLIC_BASE_URL"))?.replace(/\/+$/, "");
  if (!base) {
    throw new Error(
      "NEXT_PUBLIC_BASE_URL is not configured — required for Instagram video uploads.",
    );
  }
  const videoUrl = `${base}/videos/${encodeURIComponent(path.basename(videoPath))}`;

  // 1. Create the media container.
  const createParams = new URLSearchParams({
    media_type: "REELS",
    video_url: videoUrl,
    caption: caption.slice(0, 2200),
    access_token: account.accessToken,
  });
  const createRes = await fetch(
    `${GRAPH}/${account.accountId}/media?${createParams.toString()}`,
  );
  if (!createRes.ok) {
    const body = await createRes.text();
    throw new Error(`Instagram media create failed (${createRes.status}): ${body}`);
  }
  const createData = (await createRes.json()) as { id?: string };
  if (!createData.id) {
    throw new Error("Instagram media create returned no id");
  }

  // 2. Publish the container.
  const publishParams = new URLSearchParams({
    creation_id: createData.id,
    access_token: account.accessToken,
  });
  const publishRes = await fetch(
    `${GRAPH}/${account.accountId}/media_publish?${publishParams.toString()}`,
  );
  if (!publishRes.ok) {
    const body = await publishRes.text();
    throw new Error(`Instagram publish failed (${publishRes.status}): ${body}`);
  }
  const publishData = (await publishRes.json()) as { id?: string };

  return `https://www.instagram.com/reel/${publishData.id ?? createData.id}/`;
}
