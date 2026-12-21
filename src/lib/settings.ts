import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";

/**
 * Runtime settings store.
 *
 * Keys saved from the browser are persisted to data/settings.json and take
 * effect at runtime (no redeploy needed). Any key not saved in the browser
 * falls back to the process environment (process.env).
 */

const SETTINGS_FILE = path.join(process.cwd(), "data", "settings.json");

export const MANAGED_KEYS = [
  "NEXT_PUBLIC_BASE_URL",
  "GEMINI_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "META_APP_ID",
  "META_APP_SECRET",
  "CRON_SECRET",
] as const;

export type SettingKey = (typeof MANAGED_KEYS)[number];

async function loadFile(): Promise<Record<string, string>> {
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf8");
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

async function saveFile(values: Record<string, string>) {
  await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(values, null, 2), "utf8");
}

/**
 * Resolve a managed setting: process.env (e.g. Render env vars) is
 * authoritative; a value saved from the browser (data/settings.json) is used
 * only as a fallback when the env var is absent.
 */
export async function getSetting(key: SettingKey): Promise<string | undefined> {
  const envVal = process.env[key];
  if (envVal && envVal.trim() !== "") return envVal;
  const file = await loadFile();
  const saved = file[key];
  if (saved && saved.trim() !== "") return saved;
  return undefined;
}

/**
 * Return all managed settings, auto-generating CRON_SECRET when missing.
 */
export async function getAllSettings(): Promise<Record<string, string>> {
  const file = await loadFile();
  if (!file.CRON_SECRET && !process.env.CRON_SECRET) {
    file.CRON_SECRET = crypto.randomBytes(32).toString("hex");
    await saveFile(file);
  }
  return file;
}

/**
 * Save settings from the browser. Blank values are ignored (kept as-is) so
 * the UI can't wipe a secret it didn't load. CRON_SECRET is auto-generated
 * when blank.
 */
export async function saveSettings(
  values: Record<string, string>,
): Promise<Record<string, string>> {
  const file = await loadFile();
  for (const key of MANAGED_KEYS) {
    const val = values[key];
    if (val !== undefined && val.trim() !== "") {
      file[key] = val.trim();
    }
  }
  if (!file.CRON_SECRET) {
    file.CRON_SECRET = crypto.randomBytes(32).toString("hex");
  }
  await saveFile(file);
  return file;
}

/** Mask a secret for display in the UI. */
export function maskSecret(value: string | undefined): string {
  if (!value) return "";
  if (value.length <= 6) return "••••••";
  return `${value.slice(0, 3)}••••••${value.slice(-3)}`;
}

/**
 * Compute the Google and Meta OAuth redirect URIs from the base URL.
 */
export async function getRedirectUris(): Promise<{
  google: string;
  meta: string;
}> {
  const base = (await getSetting("NEXT_PUBLIC_BASE_URL"))?.replace(/\/+$/, "") ?? "";
  return {
    google: `${base}/api/auth/youtube/callback`,
    meta: `${base}/api/auth/meta/callback`,
  };
}

/**
 * Get the public base URL for redirects on Render/deployment.
 * Priority: 1) NEXT_PUBLIC_BASE_URL env var, 2) x-forwarded-proto + x-forwarded-host headers,
 * 3) url.origin fallback (local dev).
 */
export async function getPublicBaseUrl(req: Request): Promise<string> {
  // 1) Explicit env var (Render / user-configured)
  const envBase = process.env.NEXT_PUBLIC_BASE_URL?.replace(/\/+$/, "");
  if (envBase) return envBase;

  // 2) Forwarded headers (Render, Fly, Heroku, etc.)
  const forwardedProto = req.headers.get("x-forwarded-proto");
  const forwardedHost = req.headers.get("x-forwarded-host");
  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  // 3) Fallback to url.origin (local dev: http://localhost:3000)
  try {
    const url = new URL(req.url);
    return url.origin;
  } catch {
    return "http://localhost:3000";
  }
}

export { SETTINGS_FILE };
