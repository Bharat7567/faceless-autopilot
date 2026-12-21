import { getSetting } from "./settings";

export interface Scene {
  prompt: string;
  narration: string;
}

export interface GeneratedScript {
  title: string;
  description: string;
  tags: string[];
  storyScript: string;
  scenes: Scene[];
}

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

function buildPrompt(niche: string, format: string, topic: string): string {
  const duration =
    format === "SHORTS"
      ? "under 45 seconds, 9:16 vertical"
      : "2-3 minutes, 16:9 horizontal";
  return `You are a viral content director for faceless videos.

Create a complete, ready-to-render video package for a ${niche} niche video about:
"${topic}"

Video format: ${duration}.

Return STRICT JSON (no markdown fences) with exactly this shape:
{
  "title": "viral, clickable title (max 70 chars)",
  "description": "2-3 sentence description with hashtags",
  "tags": ["5-8 seo tags"],
  "storyScript": "the full narration text, all scenes combined, written for high retention (hook in first 3 seconds, cliffhangers, payoff)",
  "scenes": [
    { "prompt": "detailed text-to-image prompt for a cinematic scene (no text in image, photorealistic, moody lighting)", "narration": "the exact voiceover line for this scene" }
  ]
}

Rules:
- The storyScript must equal the concatenation of all scene narrations.
- For SHORTS use 4-6 scenes; for LONG use 8-12 scenes.
- Prompts must be self-contained, vivid, and not contain any text/words rendered in the image.
- Keep narration punchy and conversational, US English.`;
}

/**
 * Call Google Gemini and return a structured video script.
 */
export async function generateVideoScript(
  niche: string,
  format: string,
  topic: string,
): Promise<GeneratedScript> {
  const apiKey = await getSetting("GEMINI_API_KEY");
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: buildPrompt(niche, format, topic) }],
          },
        ],
        generationConfig: {
          temperature: 0.9,
          maxOutputTokens: 4096,
          responseMimeType: "application/json",
        },
      }),
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini request failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Gemini returned no content");
  }

  // Strip any accidental markdown fences.
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();

  const parsed = JSON.parse(cleaned) as GeneratedScript;

  if (!parsed.title || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    throw new Error("Gemini response missing required fields");
  }

  return parsed;
}
