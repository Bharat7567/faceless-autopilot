import { spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import os from "os";
import type { GeneratedScript } from "./gemini";

/**
 * Rendered MP4s are written into public/videos/ so they are served at
 * {BASE_URL}/videos/<filename>.mp4 — required for Instagram Graph API uploads
 * (which need a public URL). The file is deleted after publishing.
 */
export const VIDEOS_DIR = path.join(process.cwd(), "public", "videos");

export interface RenderResult {
  outputPath: string;
  durationSeconds: number;
  stderr: string;
}

/**
 * Run scripts/render_video.py to produce an MP4 from a generated script.
 * Returns the path to the rendered video file.
 */
export async function renderVideo(
  script: GeneratedScript,
  format: "SHORTS" | "LONG",
  topicId: string,
): Promise<RenderResult> {
  const scriptPath = path.join(os.tmpdir(), `script_${topicId}.json`);
  await fs.writeFile(scriptPath, JSON.stringify(script), "utf8");

  await fs.mkdir(VIDEOS_DIR, { recursive: true });
  const outputPath = path.join(VIDEOS_DIR, `video_${topicId}.mp4`);
  const scriptFile = path.join(process.cwd(), "scripts", "render_video.py");

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      "python3",
      [
        scriptFile,
        "--script",
        scriptPath,
        "--output",
        outputPath,
        "--format",
        format === "SHORTS" ? "shorts" : "long",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `render_video.py exited with code ${code}\n${stderr}\n${stdout}`,
          ),
        );
        return;
      }
      resolve();
    });
  });

  const stat = await fs.stat(outputPath);
  return {
    outputPath,
    durationSeconds: Math.round(stat.size / 1024),
    stderr: "",
  };
}
