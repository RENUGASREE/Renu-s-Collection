/**
 * ============================================================================
 * PostgreSQL Studio Media Repository (Phase 2B - Task 2.7)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for Migration 018 tables:
 * - studio_media
 * - studio_material_media
 * - studio_design_media
 *
 * Guarantees:
 * 1. Parameterized SQL only — prevents SQL injection.
 * 2. Strict ID validation accepting both 24-char hex MongoDB ObjectIds and 36-char UUIDs.
 * 3. Dual identifier compatibility (`id` and `_id`) on all mapped entities.
 * 4. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2MediaDbRow,
  IStudioV2MediaRecord,
  IStudioV2MaterialMediaDbRow,
  IStudioV2MaterialMediaRecord,
  IStudioV2DesignMediaDbRow,
  IStudioV2DesignMediaRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

// ============================================================================
// Row Mapping Functions
// ============================================================================

export function mapRowToMedia(row: IStudioV2MediaDbRow): IStudioV2MediaRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    mediaTypeId: String(row.media_type_id),
    storagePath: String(row.storage_path),
    storageUrl: row.storage_url ?? null,
    altText: row.alt_text ?? null,
    fileSizeBytes: row.file_size_bytes ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    isPrimary: Boolean(row.is_primary),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToMaterialMedia(row: IStudioV2MaterialMediaDbRow): IStudioV2MaterialMediaRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    mediaId: String(row.media_id),
    materialId: String(row.material_id),
    variantId: row.variant_id != null ? String(row.variant_id) : null,
    displayOrder: row.display_order ?? 0,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToDesignMedia(row: IStudioV2DesignMediaDbRow): IStudioV2DesignMediaRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    mediaId: String(row.media_id),
    baseDesignId: row.base_design_id ?? null,
    customerDesignId: row.customer_design_id ?? null,
    displayOrder: row.display_order ?? 0,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioMediaRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Media
  // ============================================================================

  public async findMediaById(id: string, client?: IDbClient): Promise<IStudioV2MediaRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MediaDbRow>(
      `SELECT id, media_type_id, storage_path, storage_url, alt_text, file_size_bytes, width, height, is_primary, created_at, updated_at
       FROM studio_media
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMedia(result.rows[0]);
  }

  public async findAllMedia(
    filters: { mediaTypeId?: string; isPrimary?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2MediaRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.mediaTypeId) {
      conditions.push(`media_type_id = $${paramIndex++}`);
      params.push(filters.mediaTypeId);
    }

    if (filters.isPrimary !== undefined) {
      conditions.push(`is_primary = $${paramIndex++}`);
      params.push(filters.isPrimary);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await executor.query<IStudioV2MediaDbRow>(
      `SELECT id, media_type_id, storage_path, storage_url, alt_text, file_size_bytes, width, height, is_primary, created_at, updated_at
       FROM studio_media
       ${whereClause}
       ORDER BY created_at DESC;`,
      params
    );

    return result.rows.map(mapRowToMedia);
  }

  public async createMedia(
    data: Omit<IStudioV2MediaRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2MediaRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2MediaDbRow>(
      `INSERT INTO studio_media (
         media_type_id, storage_path, storage_url, alt_text, file_size_bytes, width, height, is_primary, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW()
       )
       RETURNING id, media_type_id, storage_path, storage_url, alt_text, file_size_bytes, width, height, is_primary, created_at, updated_at;`,
      [
        data.mediaTypeId,
        data.storagePath,
        data.storageUrl,
        data.altText,
        data.fileSizeBytes,
        data.width,
        data.height,
        data.isPrimary,
      ]
    );

    return mapRowToMedia(result.rows[0]);
  }

  public async updateMedia(
    id: string,
    data: Partial<Omit<IStudioV2MediaRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2MediaRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      mediaTypeId: "media_type_id",
      storagePath: "storage_path",
      storageUrl: "storage_url",
      altText: "alt_text",
      fileSizeBytes: "file_size_bytes",
      width: "width",
      height: "height",
      isPrimary: "is_primary",
    };

    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data) {
        const val = (data as any)[propKey];
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    if (setClauses.length === 0) {
      return this.findMediaById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2MediaDbRow>(
      `UPDATE studio_media
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, media_type_id, storage_path, storage_url, alt_text, file_size_bytes, width, height, is_primary, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMedia(result.rows[0]);
  }

  public async deleteMedia(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_media WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  // ============================================================================
  // Material Media
  // ============================================================================

  public async findMaterialMediaByMaterialId(
    materialId: string,
    client?: IDbClient
  ): Promise<IStudioV2MaterialMediaRecord[]> {
    if (!isValidEntityId(materialId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialMediaDbRow>(
      `SELECT id, media_id, material_id, variant_id, display_order, created_at, updated_at
       FROM studio_material_media
       WHERE material_id = $1
       ORDER BY display_order ASC;`,
      [materialId]
    );

    return result.rows.map(mapRowToMaterialMedia);
  }

  /** Batch: all material-media links for a set of materials. */
  public async findMaterialMediaByMaterialIds(
    materialIds: string[],
    client?: IDbClient
  ): Promise<IStudioV2MaterialMediaRecord[]> {
    const valid = materialIds.filter(isValidEntityId);
    if (valid.length === 0) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialMediaDbRow>(
      `SELECT id, media_id, material_id, variant_id, display_order, created_at, updated_at
       FROM studio_material_media
       WHERE material_id = ANY($1::uuid[])
       ORDER BY material_id, display_order ASC;`,
      [valid]
    );

    return result.rows.map(mapRowToMaterialMedia);
  }

  /** Batch: all variant-media links for a set of variants. */
  public async findMaterialMediaByVariantIds(
    variantIds: string[],
    client?: IDbClient
  ): Promise<IStudioV2MaterialMediaRecord[]> {
    const valid = variantIds.filter(isValidEntityId);
    if (valid.length === 0) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialMediaDbRow>(
      `SELECT id, media_id, material_id, variant_id, display_order, created_at, updated_at
       FROM studio_material_media
       WHERE variant_id = ANY($1::uuid[])
       ORDER BY variant_id, display_order ASC;`,
      [valid]
    );

    return result.rows.map(mapRowToMaterialMedia);
  }

  public async createMaterialMedia(
    data: Omit<IStudioV2MaterialMediaRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2MaterialMediaRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2MaterialMediaDbRow>(
      `INSERT INTO studio_material_media (media_id, material_id, variant_id, display_order, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       RETURNING id, media_id, material_id, variant_id, display_order, created_at, updated_at;`,
      [
        data.mediaId,
        data.materialId,
        data.variantId ?? null,
        data.displayOrder,
      ]
    );

    return mapRowToMaterialMedia(result.rows[0]);
  }

  public async deleteMaterialMedia(
    mediaId: string,
    materialId: string,
    variantId?: string | null,
    client?: IDbClient
  ): Promise<boolean> {
    if (!isValidEntityId(mediaId) || !isValidEntityId(materialId)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_material_media
       WHERE media_id = $1 AND material_id = $2
         AND variant_id IS NOT DISTINCT FROM $3::uuid;`,
      [mediaId, materialId, variantId ?? null]
    );

    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Deletes every material- and design-level link pointing at a media record.
   * Needed because prod FK constraints don't all cascade — callers removing
   * a media row must clear links first.
   */
  public async deleteLinksForMedia(mediaId: string, client?: IDbClient): Promise<void> {
    if (!isValidEntityId(mediaId)) return;
    const executor = this.getExecutor(client);
    await executor.query(`DELETE FROM studio_material_media WHERE media_id = $1;`, [mediaId]);
    await executor.query(`DELETE FROM studio_design_media WHERE media_id = $1;`, [mediaId]);
  }

  /**
   * Counts remaining link rows (material-level, variant-level and design-level)
   * pointing at a media record — used to garbage-collect unreferenced media
   * after an unlink so the storage object and row are not orphaned.
   */
  public async countMediaLinks(mediaId: string, client?: IDbClient): Promise<number> {
    if (!isValidEntityId(mediaId)) return 0;
    const executor = this.getExecutor(client);
    const result = await executor.query<{ count: string }>(
      `SELECT (
         (SELECT COUNT(*) FROM studio_material_media WHERE media_id = $1) +
         (SELECT COUNT(*) FROM studio_design_media WHERE media_id = $1)
       )::text AS count;`,
      [mediaId]
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  // ============================================================================
  // Design Media
  // ============================================================================

  public async findDesignMediaByBaseDesignId(
    baseDesignId: string,
    client?: IDbClient
  ): Promise<IStudioV2DesignMediaRecord[]> {
    if (!isValidEntityId(baseDesignId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2DesignMediaDbRow>(
      `SELECT id, media_id, base_design_id, customer_design_id, display_order, created_at, updated_at
       FROM studio_design_media
       WHERE base_design_id = $1
       ORDER BY display_order ASC;`,
      [baseDesignId]
    );

    return result.rows.map(mapRowToDesignMedia);
  }

  /** Batch variant of findDesignMediaByBaseDesignId — avoids N+1 on list endpoints. */
  public async findDesignMediaByBaseDesignIds(
    baseDesignIds: string[],
    client?: IDbClient
  ): Promise<IStudioV2DesignMediaRecord[]> {
    const valid = baseDesignIds.filter(isValidEntityId);
    if (valid.length === 0) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2DesignMediaDbRow>(
      `SELECT id, media_id, base_design_id, customer_design_id, display_order, created_at, updated_at
       FROM studio_design_media
       WHERE base_design_id = ANY($1::uuid[])
       ORDER BY base_design_id, display_order ASC;`,
      [valid]
    );

    return result.rows.map(mapRowToDesignMedia);
  }

  /** Batch media fetch by id — avoids N+1 when resolving link targets. */
  public async findMediaByIds(ids: string[], client?: IDbClient): Promise<IStudioV2MediaRecord[]> {
    const valid = ids.filter(isValidEntityId);
    if (valid.length === 0) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MediaDbRow>(
      `SELECT id, media_type_id, storage_path, storage_url, alt_text, file_size_bytes, width, height, is_primary, created_at, updated_at
       FROM studio_media
       WHERE id = ANY($1::uuid[]);`,
      [valid]
    );

    return result.rows.map(mapRowToMedia);
  }

  public async findDesignMediaByCustomerDesignId(
    customerDesignId: string,
    client?: IDbClient
  ): Promise<IStudioV2DesignMediaRecord[]> {
    if (!isValidEntityId(customerDesignId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2DesignMediaDbRow>(
      `SELECT id, media_id, base_design_id, customer_design_id, display_order, created_at, updated_at
       FROM studio_design_media
       WHERE customer_design_id = $1
       ORDER BY display_order ASC;`,
      [customerDesignId]
    );

    return result.rows.map(mapRowToDesignMedia);
  }

  public async createDesignMedia(
    data: Omit<IStudioV2DesignMediaRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2DesignMediaRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2DesignMediaDbRow>(
      `INSERT INTO studio_design_media (media_id, base_design_id, customer_design_id, display_order, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       RETURNING id, media_id, base_design_id, customer_design_id, display_order, created_at, updated_at;`,
      [
        data.mediaId,
        data.baseDesignId,
        data.customerDesignId,
        data.displayOrder,
      ]
    );

    return mapRowToDesignMedia(result.rows[0]);
  }

  public async deleteDesignMedia(mediaId: string, baseDesignId?: string, customerDesignId?: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(mediaId)) return false;

    const executor = this.getExecutor(client);
    let query = `DELETE FROM studio_design_media WHERE media_id = $1`;
    const params: any[] = [mediaId];
    let paramIndex = 2;

    if (baseDesignId) {
      query += ` AND base_design_id = $${paramIndex++}`;
      params.push(baseDesignId);
    }

    if (customerDesignId) {
      query += ` AND customer_design_id = $${paramIndex++}`;
      params.push(customerDesignId);
    }

    const result = await executor.query(query + ";", params);

    return (result.rowCount ?? 0) > 0;
  }
}
