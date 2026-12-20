import { promises as fs } from "fs";
import path from "path";
import { prisma } from "./prisma";
import { generateVideoScript } from "./gemini";
import { renderVideo } from "./render";
import { getSetting } from "./settings";
import { getValidAccessToken } from "./tokenRefresh";
import { uploadToYoutube } from "./youtube";
import { uploadToFacebookPage, publishToInstagram } from "./meta";

/**
 * Step A + B: generate a Gemini script and render it into an MP4.
 * Marks the topic RENDERED (or FAILED on error).
 */
export async function generateTopic(topicId: string) {
  const topic = await prisma.topic.findUnique({ where: { id: topicId } });
  if (!topic) throw new Error("Topic not found");

  if (topic.status !== "QUEUED" && topic.status !== "FAILED") {
    throw new Error(`Topic is not queued (status=${topic.status})`);
  }

  await prisma.topic.update({
    where: { id: topicId },
    data: { status: "GENERATING", error: null },
  });

  try {
    const script = await generateVideoScript(topic.niche, topic.format, topic.title);
    const result = await renderVideo(script, topic.format, topic.id);

    await prisma.topic.update({
      where: { id: topicId },
      data: {
        status: "RENDERED",
        script: JSON.stringify(script),
        videoPath: result.outputPath,
      },
    });
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.topic.update({
      where: { id: topicId },
      data: { status: "FAILED", error: message },
    });
    throw e;
  }
}

/**
 * Step C: upload a rendered MP4 to the topic's selected accounts, save post
 * links, mark PUBLISHED, and delete the local file immediately.
 */
export async function publishTopic(topicId: string) {
  const topic = await prisma.topic.findUnique({
    where: { id: topicId },
    include: { accounts: { include: { account: true } } },
  });
  if (!topic) throw new Error("Topic not found");

  if (topic.status !== "RENDERED" || !topic.videoPath || !topic.script) {
    throw new Error(`Topic is not rendered (status=${topic.status})`);
  }

  await prisma.topic.update({
    where: { id: topicId },
    data: { status: "PUBLISHING" },
  });

  const script = JSON.parse(topic.script) as {
    title: string;
    description: string;
    tags: string[];
  };

  // Public URL for the rendered file (served from public/videos/).
  const base = (await getSetting("NEXT_PUBLIC_BASE_URL"))?.replace(/\/+$/, "");
  const publicVideoUrl = base
    ? `${base}/videos/${encodeURIComponent(path.basename(topic.videoPath))}`
    : null;

  const postLinks: Record<string, string> = {};

  try {
    for (const { account } of topic.accounts) {
      const { accessToken } = await getValidAccessToken(account);
      const authedAccount = { ...account, accessToken };

      if (account.platform === "YOUTUBE") {
        postLinks.youtube = await uploadToYoutube(authedAccount, topic.videoPath, {
          title: script.title,
          description: script.description,
          tags: script.tags,
        });
      } else if (account.platform === "FACEBOOK") {
        postLinks.facebook = await uploadToFacebookPage(authedAccount, topic.videoPath, {
          title: script.title,
          description: script.description,
        });
      } else if (account.platform === "INSTAGRAM") {
        postLinks.instagram = await publishToInstagram(
          authedAccount,
          topic.videoPath,
          script.description,
        );
      }
    }

    // Record the public video URL before it is deleted.
    await prisma.topic.update({
      where: { id: topicId },
      data: { videoUrl: publicVideoUrl },
    });

    // Delete the local MP4 immediately to save disk space.
    await fs.unlink(topic.videoPath).catch(() => {});

    await prisma.topic.update({
      where: { id: topicId },
      data: {
        status: "PUBLISHED",
        postLinks: JSON.stringify(postLinks),
        videoPath: null,
      },
    });

    return postLinks;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.topic.update({
      where: { id: topicId },
      data: { status: "FAILED", error: message },
    });
    throw e;
  }
}
