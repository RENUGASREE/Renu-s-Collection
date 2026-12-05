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
  baseDesignId?: string;
  customerDesignId?: string;
  displayOrder?: number;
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

  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `${STUDIO_MEDIA_FOLDER}/${Date.now()}_${safeName}`;
  const bucket = getBucket();

  const storage = getStorage();
  const stream = Readable.from(input.buffer);
  const uploaded = await storage.uploadStream(bucket, storagePath, stream, input.mimeType);

  try {
    const media = await getRepo().createMedia({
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
      link = await getRepo().createMaterialMedia({
        mediaId: media.id,
        materialId: input.materialId,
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

    return { media, link };
  } catch (err) {
    // Best-effort cleanup of orphaned storage object.
    try {
      await storage.deleteFile(bucket, storagePath);
    } catch (cleanupErr) {
      console.warn(`Failed to cleanup orphaned studio media ${storagePath}:`, cleanupErr);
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

// ---------------------------------------------------------------------------
// Link management
// ---------------------------------------------------------------------------

export async function linkMediaToMaterial(
  mediaId: string,
  materialId: string,
  displayOrder = 0,
  client?: IDbClient
): Promise<IStudioV2MaterialMediaRecord> {
  if (!isValidEntityId(mediaId)) throw new AppError("Invalid media id", 400);
  if (!isValidEntityId(materialId)) throw new AppError("Invalid material id", 400);
  const media = await getRepo().findMediaById(mediaId, client);
  if (!media) throw new AppError("Media not found", 404);
  return getRepo().createMaterialMedia({ mediaId, materialId, displayOrder }, client);
}

export async function unlinkMediaFromMaterial(mediaId: string, materialId: string, client?: IDbClient): Promise<boolean> {
  if (!isValidEntityId(mediaId) || !isValidEntityId(materialId)) throw new AppError("Invalid id", 400);
  return getRepo().deleteMaterialMedia(mediaId, materialId, client);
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
  return getRepo().deleteDesignMedia(mediaId, baseDesignId, undefined, client);
}

// ---------------------------------------------------------------------------
// Customer-safe listing helpers
// ---------------------------------------------------------------------------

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
