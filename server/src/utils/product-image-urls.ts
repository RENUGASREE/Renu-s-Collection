import { IDbClient, IDbPool } from "../types/database.types.js";

/**
 * Resolves `/api/v1/products/images/:imageId` URLs to their direct Supabase
 * Storage public URLs using the `image_mappings` table.
 *
 * Product listings store the API path as the media URL. Serving it costs one
 * API request + one DB lookup + a 302 redirect per image. Returning the CDN
 * URL lets browsers fetch straight from Supabase — no API/DB hit per image.
 * URLs without a mapping (e.g. GridFS fallback) are left untouched.
 */

const IMAGE_PATH_RE = /\/api\/v1\/products\/images\/([a-f0-9]{24})(?:[?#].*)?$/i;

export function extractProductImageId(url: string): string | null {
  const match = IMAGE_PATH_RE.exec(url.trim());
  return match ? match[1] : null;
}

export async function resolveProductImagePublicUrls(
  urls: Array<string | null | undefined>,
  executor: IDbClient | IDbPool
): Promise<Map<string, string>> {
  const ids = new Set<string>();
  for (const url of urls) {
    if (!url) continue;
    const id = extractProductImageId(url);
    if (id) ids.add(id);
  }
  const resolved = new Map<string, string>();
  if (ids.size === 0) return resolved;

  try {
    const result = await executor.query<{ mongodb_id: string; public_url: string | null }>(
      `SELECT mongodb_id, public_url FROM image_mappings WHERE mongodb_id = ANY($1::varchar[]) AND public_url IS NOT NULL;`,
      [[...ids]]
    );
    for (const row of result.rows) {
      if (row.public_url) resolved.set(row.mongodb_id, row.public_url);
    }
  } catch {
    // image_mappings may not exist on unmigrated databases — keep API URLs.
  }
  return resolved;
}

/** Returns the CDN URL for an API image path when a mapping exists. */
export function toPublicImageUrl(
  url: string,
  resolved: Map<string, string>
): string {
  const id = extractProductImageId(url);
  if (!id) return url;
  return resolved.get(id) ?? url;
}
