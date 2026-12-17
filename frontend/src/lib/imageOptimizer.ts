/**
 * Client-side image optimization for admin uploads.
 *
 * Mirrors the backend IMAGE_PROFILES (server/src/services/image-optimizer.service.ts)
 * so admins see the real optimized preview, file sizes and storage savings
 * BEFORE uploading. The backend remains authoritative — anything the browser
 * cannot optimize (e.g. no WebP encoder) is still normalized server-side.
 * The user's original file is never modified.
 */

export interface ClientImageProfile {
  maxWidth: number;
  maxHeight: number;
  /** WebP quality 0-1 for canvas.toBlob */
  quality: number;
  /** Skip client-side encode when file is already WebP within caps + this size */
  maxBytes: number;
}

export const CLIENT_IMAGE_PROFILES = {
  product: { maxWidth: 1600, maxHeight: 1600, quality: 0.85, maxBytes: 512 * 1024 },
  studio_material: { maxWidth: 800, maxHeight: 800, quality: 0.83, maxBytes: 320 * 1024 },
  studio_variant: { maxWidth: 600, maxHeight: 600, quality: 0.82, maxBytes: 200 * 1024 },
  studio_design: { maxWidth: 1200, maxHeight: 1200, quality: 0.84, maxBytes: 512 * 1024 },
  category: { maxWidth: 600, maxHeight: 600, quality: 0.85, maxBytes: 256 * 1024 },
} as const satisfies Record<string, ClientImageProfile>;

export type ClientImageProfileKey = keyof typeof CLIENT_IMAGE_PROFILES;

export interface OptimizedImage {
  /** File to upload — optimized WebP when possible, otherwise the original. */
  file: File;
  /** Object URL for the optimized preview (caller must revoke). */
  previewUrl: string | null;
  originalSize: number;
  optimizedSize: number;
  savedPercent: number;
  width: number;
  height: number;
  /** True when the browser produced an optimized WebP. */
  wasOptimized: boolean;
}

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export function isAcceptedImageType(file: File): boolean {
  return ACCEPTED_TYPES.has(file.type.toLowerCase());
}

function withWebpExtension(name: string): string {
  const base = name.replace(/\.[a-zA-Z0-9]+$/, "");
  return `${base}.webp`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Optimizes a single image file in the browser.
 * - Preserves aspect ratio, never enlarges.
 * - Honors EXIF orientation via createImageBitmap.
 * - Preserves alpha (canvas → WebP keeps transparency).
 * - Skips encoding when the file is already a small-enough WebP.
 * - Falls back to the original file when the browser cannot encode WebP —
 *   the backend optimizer will still normalize it on upload.
 */
export async function optimizeImageFile(
  file: File,
  profileKey: ClientImageProfileKey
): Promise<OptimizedImage> {
  const profile = CLIENT_IMAGE_PROFILES[profileKey];
  const originalSize = file.size;

  const fallback = (): OptimizedImage => ({
    file,
    previewUrl: null,
    originalSize,
    optimizedSize: originalSize,
    savedPercent: 0,
    width: 0,
    height: 0,
    wasOptimized: false,
  });

  if (!isAcceptedImageType(file)) return fallback();

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return fallback();
  }

  const { width, height } = bitmap;
  const scale = Math.min(1, profile.maxWidth / width, profile.maxHeight / height);
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));

  // Already-WebP within caps and size budget — skip client-side re-encode.
  if (
    file.type.toLowerCase() === "image/webp" &&
    scale === 1 &&
    originalSize <= profile.maxBytes
  ) {
    bitmap.close();
    return { ...fallback(), width, height };
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return fallback();
    }
    ctx.drawImage(bitmap, 0, 0, outW, outH);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", profile.quality)
    );
    if (!blob || blob.type !== "image/webp") {
      return fallback();
    }

    const optimizedFile = new File([blob], withWebpExtension(file.name), {
      type: "image/webp",
      lastModified: Date.now(),
    });
    return {
      file: optimizedFile,
      previewUrl: URL.createObjectURL(blob),
      originalSize,
      optimizedSize: blob.size,
      savedPercent: originalSize > 0 ? Math.max(0, Math.round((1 - blob.size / originalSize) * 100)) : 0,
      width: outW,
      height: outH,
      wasOptimized: true,
    };
  } catch {
    try { bitmap.close(); } catch { /* ignore */ }
    return fallback();
  }
}

export async function optimizeImageFiles(
  files: File[],
  profileKey: ClientImageProfileKey
): Promise<OptimizedImage[]> {
  return Promise.all(files.map((f) => optimizeImageFile(f, profileKey)));
}

export function revokeOptimizedImages(items: OptimizedImage[]): void {
  for (const item of items) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  }
}
