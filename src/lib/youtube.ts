import { google } from "googleapis";
import { promises as fs } from "fs";
import { getSetting } from "./settings";
import type { Account } from "@prisma/client";

export interface VideoMetadata {
  title: string;
  description: string;
  tags: string[];
}

/**
 * Upload a local MP4 to YouTube using the YouTube Data API v3.
 * Returns the public watch URL.
 */
export async function uploadToYoutube(
  account: Account,
  videoPath: string,
  metadata: VideoMetadata,
): Promise<string> {
  const oauth = new google.auth.OAuth2(
    (await getSetting("GOOGLE_CLIENT_ID")) ?? "",
    (await getSetting("GOOGLE_CLIENT_SECRET")) ?? "",
  );
  oauth.setCredentials({ access_token: account.accessToken });

  const youtube = google.youtube({ version: "v3", auth: oauth });

  const res = await youtube.videos.insert({
    part: ["snippet", "status"],
    requestBody: {
      snippet: {
        title: metadata.title.slice(0, 100),
        description: metadata.description,
        tags: metadata.tags.slice(0, 20),
        categoryId: "28",
      },
      status: {
        privacyStatus: "public",
        selfDeclaredMadeForKids: false,
      },
    },
    media: {
      body: await fs.readFile(videoPath),
    },
  });

  const videoId = res.data.id;
  if (!videoId) {
    throw new Error("YouTube upload returned no video id");
  }
  return `https://www.youtube.com/watch?v=${videoId}`;
}
