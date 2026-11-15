import "server-only";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Uploaded files live in ./storage (git-ignored), not in /public: Next.js
 * only serves public files that existed at build time. Route handlers
 * stream them back (see src/app/api/logo/route.ts). On a server, set
 * STORAGE_DIR to a folder outside the release so uploads survive deploys.
 */
export const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.join(process.cwd(), "storage");

const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB

export function imageExtension(mime: string): string | null {
  return IMAGE_TYPES[mime] ?? null;
}

export function contentTypeFor(file: string): string {
  const ext = path.extname(file).slice(1).toLowerCase();
  return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
}

/** Save bytes under storage/<name>; returns the relative name. */
export async function saveFile(name: string, bytes: Uint8Array): Promise<string> {
  await fs.mkdir(STORAGE_DIR, { recursive: true });
  const safe = path.basename(name);
  await fs.writeFile(path.join(STORAGE_DIR, safe), bytes);
  return safe;
}

export async function readFile(name: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(path.join(STORAGE_DIR, path.basename(name)));
  } catch {
    return null;
  }
}

export async function deleteFile(name: string): Promise<void> {
  await fs.rm(path.join(STORAGE_DIR, path.basename(name)), { force: true });
}
