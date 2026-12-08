/**
 * ============================================================================
 * Studio Media Service (Phase 2C)
 * ============================================================================
 *
 * Static administrator-uploaded preview media using the existing Supabase
 * Storage adapter (`product-images` bucket via SUPABASE_STORAGE_BUCKET).
 * No layered 2D composition or engraving.
 *
 * Schema notes (Migration 018):
 * - studio_media: media_type_id FK, storage_path, storage_url, alt_text,
 *   file_size_bytes, width, height, is_primary.
 * - studio_material_media / studio_design_media: link rows with display_order.
 */

import { PostgresStudioMediaRepository } from "../repositories/postgres-studio-media.repository.js";
import { PostgresStudioConfigRepository } from "../repositories/postgres-studio-config.repository.js";
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import { PostgresStudioBaseDesignsRepository } from "../repositories/postgres-studio-base-designs.repository.js";
import { PostgresStudioCustomerDesignsRepository } from "../repositories/postgres-studio-customer-designs.repository.js";
import { SupabaseStorageAdapter } from "../db/supabase-storage.js";
import { env } from "../config/env.js";
import type {
  IStudioV2MediaRecord,
  IStudioV2MaterialMediaRecord,
  IStudioV2DesignMediaRecord,
  IDbClient,
  IDbPool,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { detectImageFormat } from "../middleware/upload.js";
import {
  optimizeImageBuffer,
  ensureWebpFilename,
  slugifyFilename,
  type ImageProfileKey,
} from "./image-optimizer.service.js";
import { isValidEntityId } from "../utils/helpers.js";
import { PostgresDatabase } from "../db/postgres.js";
import { Readable } from "stream";

const STUDIO_MEDIA_FOLDER = "studio";
const DEFAULT_MEDIA_TYPE = "image";
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

let activePool: IDbPool | null = null;
let activeRepo: PostgresStudioMediaRepository | null = null;
let activeConfigRepo: PostgresStudioConfigRepository | null = null;
let activeStorage: SupabaseStorageAdapter | null = null;
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;
let activeBaseDesignsRepo: PostgresStudioBaseDesignsRepository | null = null;
let activeCustomerDesignsRepo: PostgresStudioCustomerDesignsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getRepo(): PostgresStudioMediaRepository {
  if (!activeRepo) activeRepo = new PostgresStudioMediaRepository(getPool());
  return activeRepo;
}

function getConfigRepo(): PostgresStudioConfigRepository {
  if (!activeConfigRepo) activeConfigRepo = new PostgresStudioConfigRepository(getPool());
  return activeConfigRepo;
}

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

function getBaseDesignsRepo(): PostgresStudioBaseDesignsRepository {
  if (!activeBaseDesignsRepo) activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(getPool());
  return activeBaseDesignsRepo;
}

function getCustomerDesignsRepo(): PostgresStudioCustomerDesignsRepository {
  if (!activeCustomerDesignsRepo) activeCustomerDesignsRepo = new PostgresStudioCustomerDesignsRepository(getPool());
  return activeCustomerDesignsRepo;
}

function getStorage(): SupabaseStorageAdapter {
  if (!activeStorage) activeStorage = new SupabaseStorageAdapter();
  return activeStorage;
}

function getBucket(): string {
  return env.SUPABASE_STORAGE_BUCKET || "product-images";
}

export function setStudioMediaDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeRepo = new PostgresStudioMediaRepository(pool);
  activeConfigRepo = new PostgresStudioConfigRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
  activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(pool);
  activeCustomerDesignsRepo = new PostgresStudioCustomerDesignsRepository(pool);
}

export function setStudioMediaRepository(repo: PostgresStudioMediaRepository): void {
  activeRepo = repo;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listMedia(
  filters: { mediaTypeId?: string; isPrimary?: boolean } = {},
  client?: IDbClient
): Promise<IStudioV2MediaRecord[]> {
  return getRepo().findAllMedia(filters, client);
}

export async function getMediaById(id: string, client?: IDbClient): Promise<IStudioV2MediaRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid media id", 400);
  const media = await getRepo().findMediaById(id, client);
  if (!media) throw new AppError("Media not found", 404);
  return media;
}

// ---------------------------------------------------------------------------
// Upload / Admin writes
// ---------------------------------------------------------------------------

export interface IUploadStudioMediaInput {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  /** media type code (e.g. "image"); resolved via studio_media_types. */
  mediaType?: string;
  mediaTypeId?: string;
  altText?: string;
  isPrimary?: boolean;
  materialId?: string;
  /** Optional variant-level link: image applies to one variant of materialId. */
  variantId?: string;
  baseDesignId?: string;
  customerDesignId?: string;
  displayOrder?: number;
}

/**
 * Resolves a human-meaningful slug for the stored filename from the media's
 * link target — variant name + material name, material name, or design name —
 * so files are findable by name in Supabase Storage. Best-effort: returns
 * null when nothing resolves and never blocks an upload.
 */
async function resolveMediaNameBase(input: IUploadStudioMediaInput): Promise<string | null> {
  try {
    const materialsRepo = getMaterialsRepo();
    if (input.variantId && isValidEntityId(input.variantId)) {
      const variant = await materialsRepo.findVariantById(input.variantId);
      if (variant) {
        const parts: string[] = [];
        const vName = variant.variantName || variant.variantSku;
        if (vName) parts.push(slugifyFilename(vName, "", 40));
        if (variant.materialId && isValidEntityId(variant.materialId)) {
          const mat = await materialsRepo.findMaterialById(variant.materialId);
          if (mat?.materialName) parts.push(slugifyFilename(mat.materialName, "", 40));
        }
        const joined = parts.filter(Boolean).join("--");
        if (joined) return joined;
      }
    }
    if (input.materialId && isValidEntityId(input.materialId)) {
      const mat = await materialsRepo.findMaterialById(input.materialId);
      if (mat?.materialName) return slugifyFilename(mat.materialName);
    }
    if (input.baseDesignId && isValidEntityId(input.baseDesignId)) {
      const design = await getBaseDesignsRepo().findBaseDesignById(input.baseDesignId);
      if (design) return slugifyFilename(design.designName || design.designCode);
    }
    if (input.customerDesignId && isValidEntityId(input.customerDesignId)) {
      const design = await getCustomerDesignsRepo().findCustomerDesignById(input.customerDesignId);
      if (design) return slugifyFilename(design.designName);
    }
  } catch {
    // Name lookup is cosmetic — fall through to the original filename.
  }
  return null;
}

/**
 * Uploads a file to Supabase Storage and creates the media record + link.
 */
export async function uploadMedia(input: IUploadStudioMediaInput): Promise<{
  media: IStudioV2MediaRecord;
  link?: IStudioV2MaterialMediaRecord | IStudioV2DesignMediaRecord;
}> {
  if (input.buffer.length === 0) {
    throw new AppError("Empty file", 400);
  }
  if (input.buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new AppError("File exceeds maximum size of 10MB", 400);
  }
  if (!input.mimeType.startsWith("image/")) {
    throw new AppError(`Unsupported media type: ${input.mimeType}`, 400);
  }

  // Content-level validation: the client-declared MIME type is not trusted.
  // The buffer must contain real JPEG/PNG/WebP magic bytes.
  const detectedMime = detectImageFormat(input.buffer);
  if (!detectedMime) {
    throw new AppError(
      `File "${input.fileName}" is not a valid JPEG, PNG, or WebP image. The file content does not match image binary signatures.`,
      400
    );
  }

  // Pick the optimization profile from the link target, then normalize to
  // WebP before storage. Animated WebP passes through untouched.
  const profile: ImageProfileKey = input.variantId
    ? "studio_variant"
    : input.materialId
      ? "studio_material"
      : input.baseDesignId || input.customerDesignId
        ? "studio_design"
        : "studio_media";
  const optimized = await optimizeImageBuffer(input.buffer, detectedMime, profile);
  input.buffer = optimized.buffer;
  input.mimeType = optimized.contentType;
  input.fileName = ensureWebpFilename(input.fileName);

  // Resolve media_type_id.
  let mediaTypeId = input.mediaTypeId ?? null;
  if (!mediaTypeId && input.mediaType) {
    const mt = await getConfigRepo().findMediaTypeByType(input.mediaType);
    mediaTypeId = mt?.id ?? null;
  }
  if (!mediaTypeId) {
    const mt = await getConfigRepo().findMediaTypeByType(DEFAULT_MEDIA_TYPE);
    mediaTypeId = mt?.id ?? null;
  }
  if (!mediaTypeId || !isValidEntityId(mediaTypeId)) {
    throw new AppError("No active studio media type configured", 500);
  }

  // Meaningful filename: "{variant--material | material | design}-{original
  // name}-{timestamp}.webp" so objects are findable by name in Supabase.
  const nameBase = await resolveMediaNameBase(input);
  const origBase = slugifyFilename(
    input.fileName.replace(/\.[a-zA-Z0-9]+$/, ""),
    "media",
    60
  );
  const fileSlug = nameBase ? `${nameBase}-${origBase}` : origBase;
  const ext = input.fileName.includes(".")
    ? input.fileName.slice(input.fileName.lastIndexOf("."))
    : ".webp";
  const storagePath = `${STUDIO_MEDIA_FOLDER}/${fileSlug}-${Date.now()}${ext}`;
  const bucket = getBucket();

  const storage = getStorage();
  const stream = Readable.from(input.buffer);
  const uploaded = await storage.uploadStream(bucket, storagePath, stream, input.mimeType);

  let media: IStudioV2MediaRecord | null = null;
  try {
    media = await getRepo().createMedia({
      mediaTypeId,
      storagePath: uploaded.path,
      storageUrl: uploaded.publicUrl,
      altText: input.altText ?? null,
      fileSizeBytes: uploaded.bytesUploaded ?? input.buffer.length,
      width: null,
      height: null,
      isPrimary: input.isPrimary ?? false,
    });

    let link: IStudioV2MaterialMediaRecord | IStudioV2DesignMediaRecord | undefined;

    if (input.materialId) {
      if (!isValidEntityId(input.materialId)) throw new AppError("Invalid material id", 400);
      if (input.variantId && !isValidEntityId(input.variantId)) {
        throw new AppError("Invalid variant id", 400);
      }
      link = await getRepo().createMaterialMedia({
        mediaId: media.id,
        materialId: input.materialId,
        variantId: input.variantId ?? null,
        displayOrder: input.displayOrder ?? 0,
      });
    } else if (input.baseDesignId || input.customerDesignId) {
      if (input.baseDesignId && !isValidEntityId(input.baseDesignId)) {
        throw new AppError("Invalid base design id", 400);
      }
      if (input.customerDesignId && !isValidEntityId(input.customerDesignId)) {
        throw new AppError("Invalid customer design id", 400);
      }
      link = await getRepo().createDesignMedia({
        mediaId: media.id,
        baseDesignId: input.baseDesignId ?? null,
        customerDesignId: input.customerDesignId ?? null,
        displayOrder: input.displayOrder ?? 0,
      });
    }

    return { media: media as IStudioV2MediaRecord, link };
  } catch (err) {
    // Best-effort cleanup: remove the storage object AND the media row so a
    // failed link doesn't leave an orphaned record pointing at nothing.
    try {
      await storage.deleteFile(bucket, storagePath);
    } catch (cleanupErr) {
      console.warn(`Failed to cleanup orphaned studio media ${storagePath}:`, cleanupErr);
    }
    try {
      if (media) await getRepo().deleteMedia(media.id);
    } catch (cleanupErr) {
      console.warn(`Failed to cleanup orphaned studio media record ${media?.id}:`, cleanupErr);
    }
    throw err;
  }
}

export async function updateMedia(
  id: string,
  data: Partial<Pick<IStudioV2MediaRecord,
    "mediaTypeId" | "storageUrl" | "altText" | "width" | "height" | "isPrimary">>,
  client?: IDbClient
): Promise<IStudioV2MediaRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid media id", 400);
  const updated = await getRepo().updateMedia(id, data, client);
  if (!updated) throw new AppError("Media not found", 404);
  return updated;
}

export async function deleteMedia(id: string, client?: IDbClient): Promise<boolean> {
  if (!isValidEntityId(id)) throw new AppError("Invalid media id", 400);
  const media = await getRepo().findMediaById(id, client);
  if (!media) throw new AppError("Media not found", 404);

  // Clear link rows first — prod FK constraints don't all cascade, so a
  // linked media row would otherwise fail to delete.
  await getRepo().deleteLinksForMedia(id, client);
  const deleted = await getRepo().deleteMedia(id, client);
  if (deleted && media.storagePath) {
    try {
      await getStorage().deleteFile(getBucket(), media.storagePath);
    } catch (err) {
      console.warn(`Failed to delete studio media file ${media.storagePath}:`, err);
    }
  }
  return deleted;
}

/**
 * Removes media rows whose storage object no longer exists in the bucket
 * (e.g. the file was deleted directly in Supabase). Link rows cascade via
 * FK. Each candidate is confirmed with an actual download before deletion
 * so a transient list error can never remove live media.
 */
export async function cleanupMissingMedia(): Promise<{
  checked: number;
  removed: number;
  removedIds: string[];
}> {
  const all = await getRepo().findAllMedia({}, undefined);
  const storage = getStorage();
  const bucket = getBucket();
  const removedIds: string[] = [];

  for (const media of all) {
    if (!media.storagePath) continue;
    const exists = await storage.fileExists(bucket, media.storagePath).catch(() => true);
    if (exists) continue;
    // Confirm with a real download — list() can false-negative on errors.
    const reallyMissing = await storage
      .downloadFile(bucket, media.storagePath)
      .then(() => false)
      .catch(() => true);
    if (!reallyMissing) continue;
    try {
      await deleteMedia(media.id);
      removedIds.push(media.id);
    } catch (err) {
      console.warn(`Failed to remove missing studio media ${media.id}:`, err);
    }
  }

  return { checked: all.length, removed: removedIds.length, removedIds };
}

// ---------------------------------------------------------------------------
// Link management
// ---------------------------------------------------------------------------

export async function linkMediaToMaterial(
  mediaId: string,
  materialId: string,
  displayOrder = 0,
  variantId?: string | null,
  client?: IDbClient
): Promise<IStudioV2MaterialMediaRecord> {
  if (!isValidEntityId(mediaId)) throw new AppError("Invalid media id", 400);
  if (!isValidEntityId(materialId)) throw new AppError("Invalid material id", 400);
  if (variantId && !isValidEntityId(variantId)) throw new AppError("Invalid variant id", 400);
  const media = await getRepo().findMediaById(mediaId, client);
  if (!media) throw new AppError("Media not found", 404);
  return getRepo().createMaterialMedia({ mediaId, materialId, variantId: variantId ?? null, displayOrder }, client);
}

/**
 * After an unlink, deletes the underlying media record AND its storage object
 * when no material/design links still reference it — prevents orphaned files
 * accumulating in Supabase Storage. Best-effort: never fails the unlink.
 */
async function garbageCollectMediaIfUnlinked(mediaId: string, client?: IDbClient): Promise<void> {
  try {
    const remaining = await getRepo().countMediaLinks(mediaId, client);
    if (remaining === 0) await deleteMedia(mediaId, client);
  } catch (err) {
    console.warn(`Failed to garbage-collect unlinked studio media ${mediaId}:`, err);
  }
}

export async function unlinkMediaFromMaterial(
  mediaId: string,
  materialId: string,
  variantId?: string | null,
  client?: IDbClient
): Promise<boolean> {
  if (!isValidEntityId(mediaId) || !isValidEntityId(materialId)) throw new AppError("Invalid id", 400);
  const deleted = await getRepo().deleteMaterialMedia(mediaId, materialId, variantId ?? null, client);
  if (deleted) await garbageCollectMediaIfUnlinked(mediaId, client);
  return deleted;
}

export async function linkMediaToBaseDesign(
  mediaId: string,
  baseDesignId: string,
  displayOrder = 0,
  client?: IDbClient
): Promise<IStudioV2DesignMediaRecord> {
  if (!isValidEntityId(mediaId)) throw new AppError("Invalid media id", 400);
  if (!isValidEntityId(baseDesignId)) throw new AppError("Invalid base design id", 400);
  const media = await getRepo().findMediaById(mediaId, client);
  if (!media) throw new AppError("Media not found", 404);
  return getRepo().createDesignMedia({ mediaId, baseDesignId, customerDesignId: null, displayOrder }, client);
}

export async function unlinkMediaFromBaseDesign(mediaId: string, baseDesignId: string, client?: IDbClient): Promise<boolean> {
  if (!isValidEntityId(mediaId) || !isValidEntityId(baseDesignId)) throw new AppError("Invalid id", 400);
  const deleted = await getRepo().deleteDesignMedia(mediaId, baseDesignId, undefined, client);
  if (deleted) await garbageCollectMediaIfUnlinked(mediaId, client);
  return deleted;
}

// ---------------------------------------------------------------------------
// Customer-safe listing helpers
// ---------------------------------------------------------------------------

/** Admin: all material-media links (material- and variant-level) with media details. */
export async function getMaterialMediaLinks(materialId: string, client?: IDbClient) {
  if (!isValidEntityId(materialId)) return [];
  const links = await getRepo().findMaterialMediaByMaterialId(materialId, client);
  const mediaRows = await getRepo().findMediaByIds(links.map((l) => l.mediaId), client);
  const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
  return links.map((l) => {
    const m = mediaById.get(l.mediaId);
    return {
      linkId: l.id,
      mediaId: l.mediaId,
      materialId: l.materialId,
      variantId: l.variantId,
      displayOrder: l.displayOrder,
      storageUrl: m?.storageUrl ?? null,
      storagePath: m?.storagePath ?? null,
      altText: m?.altText ?? null,
      isPrimary: m?.isPrimary ?? false,
    };
  });
}

/** Returns media records (with public URLs) linked to a material. */
export async function getMaterialMediaList(materialId: string, client?: IDbClient) {
  if (!isValidEntityId(materialId)) return [];
  const links = await getRepo().findMaterialMediaByMaterialId(materialId, client);
  const media = await Promise.all(
    links.map(async (link) => {
      const m = await getRepo().findMediaById(link.mediaId, client);
      return m ? { ...m, displayOrder: link.displayOrder } : null;
    })
  );
  return media.filter(Boolean);
}

/**
 * Batch-resolve the primary image URL for a set of materials and variants.
 * Material-level links have variant_id NULL; variant-level links target one
 * variant. First link by display_order wins; returns public storage URLs.
 */
export async function getMaterialImageUrlMaps(
  materialIds: string[],
  variantIds: string[],
  client?: IDbClient
): Promise<{ materialImages: Map<string, string>; variantImages: Map<string, string> }> {
  const materialImages = new Map<string, string>();
  const variantImages = new Map<string, string>();
  const repo = getRepo();

  const [matLinks, varLinks] = await Promise.all([
    repo.findMaterialMediaByMaterialIds(materialIds, client),
    repo.findMaterialMediaByVariantIds(variantIds, client),
  ]);

  const mediaIds = [...new Set([...matLinks, ...varLinks].map((l) => l.mediaId))];
  const mediaRows = await repo.findMediaByIds(mediaIds, client);
  const mediaById = new Map(mediaRows.map((m) => [m.id, m]));

  // Prefer is_primary media, then lowest display_order (links arrive sorted
  // by display_order within each material/variant group).
  const pick = (links: IStudioV2MaterialMediaRecord[], key: (l: IStudioV2MaterialMediaRecord) => string | null) => {
    const sorted = [...links].sort((a, b) => {
      const ap = mediaById.get(a.mediaId)?.isPrimary ? 0 : 1;
      const bp = mediaById.get(b.mediaId)?.isPrimary ? 0 : 1;
      return ap - bp || a.displayOrder - b.displayOrder;
    });
    for (const link of sorted) {
      const k = key(link);
      const url = k ? mediaById.get(link.mediaId)?.storageUrl : null;
      if (k && url) return [k, url] as const;
    }
    return null;
  };

  const byMaterial = new Map<string, IStudioV2MaterialMediaRecord[]>();
  for (const l of matLinks) {
    if (l.variantId) continue;
    const arr = byMaterial.get(l.materialId) ?? [];
    arr.push(l);
    byMaterial.set(l.materialId, arr);
  }
  for (const [materialId, links] of byMaterial) {
    const hit = pick(links, () => materialId);
    if (hit) materialImages.set(hit[0], hit[1]);
  }

  const byVariant = new Map<string, IStudioV2MaterialMediaRecord[]>();
  for (const l of varLinks) {
    if (!l.variantId) continue;
    const arr = byVariant.get(l.variantId) ?? [];
    arr.push(l);
    byVariant.set(l.variantId, arr);
  }
  for (const [variantId, links] of byVariant) {
    const hit = pick(links, () => variantId);
    if (hit) variantImages.set(hit[0], hit[1]);
  }

  return { materialImages, variantImages };
}

/** Returns media records linked to a base design. */
export async function getBaseDesignMediaList(baseDesignId: string, client?: IDbClient) {
  if (!isValidEntityId(baseDesignId)) return [];
  const links = await getRepo().findDesignMediaByBaseDesignId(baseDesignId, client);
  const media = await Promise.all(
    links.map(async (link) => {
      const m = await getRepo().findMediaById(link.mediaId, client);
      return m ? { ...m, displayOrder: link.displayOrder } : null;
    })
  );
  return media.filter(Boolean);
}
