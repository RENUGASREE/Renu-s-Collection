import sharp from "sharp";
import { AppError } from "../middleware/errorHandler.js";
import { detectImageFormat } from "../middleware/upload.js";

/**
 * Centralized image optimization for all admin uploads.
 *
 * Every accepted raster upload (JPEG/PNG/WebP) is normalized to a
 * dimension-capped, quality-tuned WebP before it reaches Supabase Storage.
 * Profiles are keyed by upload location so each surface gets an
 * appropriately sized asset without per-page compression code.
 */

export interface ImageProfile {
  /** Maximum width/height in px (fit inside, never enlarge). */
  maxWidth: number;
  maxHeight: number;
  /** WebP encoder quality 1-100. */
  quality: number;
  /**
   * If the incoming file is already WebP, within the dimension caps AND
   * under this byte size, it is stored as-is — no pointless re-encode.
   */
  maxBytes: number;
}

export const IMAGE_PROFILES = {
  /** Product catalogue gallery images. */
  product: { maxWidth: 1600, maxHeight: 1600, quality: 85, maxBytes: 512 * 1024 },
  /** Studio material photos (cutouts, material cards). */
  studio_material: { maxWidth: 800, maxHeight: 800, quality: 83, maxBytes: 320 * 1024 },
  /** Studio variant thumbnails. */
  studio_variant: { maxWidth: 600, maxHeight: 600, quality: 82, maxBytes: 200 * 1024 },
  /** Base design / customer design preview images. */
  studio_design: { maxWidth: 1200, maxHeight: 1200, quality: 84, maxBytes: 512 * 1024 },
  /** Unlinked Studio media library uploads (used for design/material previews). */
  studio_media: { maxWidth: 1200, maxHeight: 1200, quality: 84, maxBytes: 512 * 1024 },
  /** Category cover images (1:1 ratio). */
  category: { maxWidth: 600, maxHeight: 600, quality: 85, maxBytes: 256 * 1024 },
} as const satisfies Record<string, ImageProfile>;

export type ImageProfileKey = keyof typeof IMAGE_PROFILES;

export interface OptimizedImageResult {
  buffer: Buffer;
  contentType: "image/webp";
  extension: ".webp";
  /** True when the encoder actually re-encoded the image. */
  optimized: boolean;
  /** True when an animated WebP was passed through untouched. */
  animated: boolean;
  originalSize: number;
  optimizedSize: number;
}

/**
 * Optimizes an image buffer for storage. Input must already have passed
 * magic-byte validation (detectImageFormat). Output is always WebP —
 * except animated WebP input, which is passed through to preserve frames.
 *
 * Throws AppError if sharp cannot decode the buffer or the output fails
 * WebP signature verification.
 */
export async function optimizeImageBuffer(
  buffer: Buffer,
  detectedMime: "image/jpeg" | "image/png" | "image/webp",
  profileKey: ImageProfileKey
): Promise<OptimizedImageResult> {
  const profile = IMAGE_PROFILES[profileKey];
  const originalSize = buffer.length;

  const meta = await sharp(buffer, { animated: false }).metadata();

  // Animated WebP (multi-frame): never flatten — pass through untouched.
  if ((meta.pages ?? 1) > 1) {
    return {
      buffer,
      contentType: "image/webp",
      extension: ".webp",
      optimized: false,
      animated: true,
      originalSize,
      optimizedSize: originalSize,
    };
  }

  const withinDims =
    (meta.width ?? Number.MAX_SAFE_INTEGER) <= profile.maxWidth &&
    (meta.height ?? Number.MAX_SAFE_INTEGER) <= profile.maxHeight;

  const hasAlpha = Boolean(meta.hasAlpha);

  // Already-WebP within caps and size budget: skip re-encode entirely —
  // except transparent cutouts, which still go through the pipeline so
  // their transparent margins can be trimmed and the subject fills frame.
  if (
    detectedMime === "image/webp" &&
    withinDims &&
    originalSize <= profile.maxBytes &&
    !hasAlpha
  ) {
    return {
      buffer,
      contentType: "image/webp",
      extension: ".webp",
      optimized: false,
      animated: false,
      originalSize,
      optimizedSize: originalSize,
    };
  }

  const buildPipeline = (trimMargins: boolean) => {
    let pipe = sharp(buffer, { animated: false })
      .rotate() // honor EXIF orientation, then strip the tag
      .resize(profile.maxWidth, profile.maxHeight, {
        fit: "inside",
        withoutEnlargement: true,
      });
    // Transparent cutouts (beads, charms): crop away empty margins so the
    // subject fills the frame — canvas slots render the image as-is.
    if (trimMargins) pipe = pipe.trim({ threshold: 10 });
    return pipe.webp({ quality: profile.quality }).toBuffer();
  };

  let out: Buffer;
  try {
    out = await buildPipeline(hasAlpha);
  } catch {
    // Trim can fail on degenerate (e.g. fully transparent) images — fall
    // back to the untrimmed encode rather than failing the upload.
    out = await buildPipeline(false);
  }

  // Verify the encoder produced a real WebP before it reaches storage.
  if (detectImageFormat(out) !== "image/webp") {
    throw new AppError("Image optimization failed: encoder did not produce a valid WebP.", 500);
  }

  return {
    buffer: out,
    contentType: "image/webp",
    extension: ".webp",
    optimized: true,
    animated: false,
    originalSize,
    optimizedSize: out.length,
  };
}

/** Ensures a filename ends with the optimized .webp extension. */
export function ensureWebpFilename(filename: string): string {
  const base = filename.replace(/\.[a-zA-Z0-9]+$/, "");
  return `${base}.webp`;
}

/**
 * Converts an arbitrary display name (material / variant / product / design)
 * into a storage-safe filename slug: lowercase, dash-separated, no special
 * characters, capped length, with a fallback when nothing usable remains.
 */
export function slugifyFilename(name: string | null | undefined, fallback = "image", maxLen = 80): string {
  const slug = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/g, "");
  return slug || fallback;
}
