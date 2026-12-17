/**
 * ============================================================================
 * PostgreSQL Studio Categories Repository (Migration 036)
 * ============================================================================
 *
 * Admin-managed category/subcategory hierarchy for Studio V2 base designs.
 * Self-referencing via parent_id; designs link through
 * studio_base_designs.category_id (root) and .subcategory_id (child).
 *
 * Guarantees:
 * 1. Parameterized SQL only.
 * 2. Slug uniqueness enforced.
 * 3. Cycle-safe parent reassignment.
 * 4. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2CategoryDbRow,
  IStudioV2CategoryRecord,
  StudioCategoryStatus,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";

const CATEGORY_COLUMNS =
  "id, name, slug, parent_id, description, cover_image_url, display_order, is_active, is_published, status, created_at, updated_at";

const VALID_STATUSES: StudioCategoryStatus[] = ["draft", "coming_soon", "published"];

export function mapRowToCategory(row: IStudioV2CategoryDbRow): IStudioV2CategoryRecord {
  const idStr = String(row.id);
  const status = VALID_STATUSES.includes(row.status as StudioCategoryStatus)
    ? (row.status as StudioCategoryStatus)
    : "published";
  return {
    id: idStr,
    _id: idStr,
    name: String(row.name),
    slug: String(row.slug),
    parentId: row.parent_id ?? null,
    description: row.description ?? null,
    coverImageUrl: row.cover_image_url ?? null,
    displayOrder: Number(row.display_order ?? 0),
    isActive: Boolean(row.is_active),
    isPublished: Boolean(row.is_published),
    status,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export class PostgresStudioCategoryRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  public async findAll(
    filters: { parentId?: string | null; activeOnly?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2CategoryRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.parentId !== undefined) {
      if (filters.parentId === null) {
        conditions.push("parent_id IS NULL");
      } else {
        conditions.push(`parent_id = $${paramIndex++}`);
        params.push(filters.parentId);
      }
    }
    if (filters.activeOnly !== undefined) {
      conditions.push(`is_active = $${paramIndex++}`);
      params.push(filters.activeOnly);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await executor.query<IStudioV2CategoryDbRow>(
      `SELECT ${CATEGORY_COLUMNS}
       FROM studio_categories
       ${whereClause}
       ORDER BY display_order ASC, name ASC;`,
      params
    );
    return result.rows.map(mapRowToCategory);
  }

  /** Flat list of every category (roots + subcategories) for pickers. */
  public async findAllFlat(client?: IDbClient): Promise<IStudioV2CategoryRecord[]> {
    return this.findAll({}, client);
  }

  /**
   * Root categories with nested subcategories and linked-design counts.
   * Design counts include designs attached to the node itself plus,
   * for roots, designs attached to any descendant subcategory.
   */
  public async findTree(client?: IDbClient): Promise<IStudioV2CategoryRecord[]> {
    const executor = this.getExecutor(client);
    const [catsRes, countsRes] = await Promise.all([
      executor.query<IStudioV2CategoryDbRow>(
        `SELECT ${CATEGORY_COLUMNS} FROM studio_categories ORDER BY display_order ASC, name ASC;`,
        []
      ),
      executor.query<{ category_id: string | null; subcategory_id: string | null; cnt: string }>(
        `SELECT category_id, subcategory_id, COUNT(*)::text AS cnt
         FROM studio_base_designs
         WHERE category_id IS NOT NULL OR subcategory_id IS NOT NULL
         GROUP BY category_id, subcategory_id;`,
        []
      ),
    ]);

    const categories = catsRes.rows.map(mapRowToCategory);
    const byId = new Map(categories.map((c) => [c.id, c]));

    // Count designs per node: a design counts toward its subcategory (if set)
    // and toward its root category.
    const counts = new Map<string, number>();
    for (const row of countsRes.rows) {
      const n = Number(row.cnt) || 0;
      if (row.subcategory_id && byId.has(row.subcategory_id)) {
        counts.set(row.subcategory_id, (counts.get(row.subcategory_id) ?? 0) + n);
      }
      if (row.category_id && byId.has(row.category_id)) {
        counts.set(row.category_id, (counts.get(row.category_id) ?? 0) + n);
      }
    }
    for (const c of categories) c.designCount = counts.get(c.id) ?? 0;

    const roots: IStudioV2CategoryRecord[] = [];
    for (const c of categories) {
      if (c.parentId && byId.has(c.parentId)) {
        const parent = byId.get(c.parentId)!;
        if (!parent.subcategories) parent.subcategories = [];
        parent.subcategories.push(c);
      } else {
        roots.push(c);
      }
    }
    return roots;
  }

  public async findById(id: string, client?: IDbClient): Promise<IStudioV2CategoryRecord | null> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CategoryDbRow>(
      `SELECT ${CATEGORY_COLUMNS} FROM studio_categories WHERE id = $1 LIMIT 1;`,
      [id]
    );
    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCategory(result.rows[0]);
  }

  public async findBySlug(slug: string, client?: IDbClient): Promise<IStudioV2CategoryRecord | null> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CategoryDbRow>(
      `SELECT ${CATEGORY_COLUMNS} FROM studio_categories WHERE slug = $1 LIMIT 1;`,
      [slug]
    );
    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCategory(result.rows[0]);
  }

  public async create(
    data: {
      name: string;
      slug: string;
      parentId?: string | null;
      description?: string | null;
      coverImageUrl?: string | null;
      displayOrder?: number;
      isActive?: boolean;
      isPublished?: boolean;
      status?: StudioCategoryStatus;
    },
    client?: IDbClient
  ): Promise<IStudioV2CategoryRecord> {
    const executor = this.getExecutor(client);
    const slug = data.slug.trim().toLowerCase();
    const existing = await this.findBySlug(slug, client);
    if (existing) throw new Error(`Category slug '${slug}' already exists`);

    const status = data.status ?? (data.isPublished === false ? "draft" : "published");

    const result = await executor.query<IStudioV2CategoryDbRow>(
      `INSERT INTO studio_categories
         (name, slug, parent_id, description, cover_image_url, display_order, is_active, is_published, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
       RETURNING ${CATEGORY_COLUMNS};`,
      [
        data.name.trim(),
        slug,
        data.parentId || null,
        data.description || null,
        data.coverImageUrl || null,
        data.displayOrder ?? 0,
        data.isActive ?? true,
        status === "published",
        status,
      ]
    );
    return mapRowToCategory(result.rows[0]);
  }

  public async update(
    id: string,
    data: Partial<{
      name: string;
      slug: string;
      parentId: string | null;
      description: string | null;
      coverImageUrl: string | null;
      displayOrder: number;
      isActive: boolean;
      isPublished: boolean;
      status: StudioCategoryStatus;
    }>,
    client?: IDbClient
  ): Promise<IStudioV2CategoryRecord | null> {
    const executor = this.getExecutor(client);
    const existing = await this.findById(id, client);
    if (!existing) return null;

    if (data.slug && data.slug.trim().toLowerCase() !== existing.slug) {
      const slugCheck = await this.findBySlug(data.slug.trim().toLowerCase(), client);
      if (slugCheck && slugCheck.id !== id) {
        throw new Error(`Category slug '${data.slug.trim().toLowerCase()}' already exists`);
      }
    }

    // Prevent self-parenting and cycles.
    if (data.parentId !== undefined) {
      if (data.parentId === id) throw new Error("Category cannot be its own parent");
      if (data.parentId) {
        let cursor: string | null = data.parentId;
        const seen = new Set<string>([id]);
        while (cursor) {
          if (seen.has(cursor)) throw new Error("Circular category parent hierarchy detected");
          seen.add(cursor);
          const parent = await this.findById(cursor, client);
          cursor = parent?.parentId ?? null;
        }
      }
    }

    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;
    const push = (col: string, val: any) => {
      setClauses.push(`${col} = $${paramIndex++}`);
      params.push(val);
    };

    if (data.name !== undefined) push("name", data.name.trim());
    if (data.slug !== undefined) push("slug", data.slug.trim().toLowerCase());
    if (data.parentId !== undefined) push("parent_id", data.parentId);
    if (data.description !== undefined) push("description", data.description);
    if (data.coverImageUrl !== undefined) push("cover_image_url", data.coverImageUrl);
    if (data.displayOrder !== undefined) push("display_order", data.displayOrder);
    if (data.isActive !== undefined) push("is_active", data.isActive);
    if (data.status !== undefined) {
      push("status", data.status);
      push("is_published", data.status === "published");
    } else if (data.isPublished !== undefined) {
      push("is_published", data.isPublished);
      push("status", data.isPublished ? "published" : "draft");
    }

    if (setClauses.length === 0) return existing;

    setClauses.push("updated_at = NOW()");
    params.push(id);

    const result = await executor.query<IStudioV2CategoryDbRow>(
      `UPDATE studio_categories SET ${setClauses.join(", ")} WHERE id = $${paramIndex} RETURNING ${CATEGORY_COLUMNS};`,
      params
    );
    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCategory(result.rows[0]);
  }

  public async delete(id: string, client?: IDbClient): Promise<boolean> {
    const executor = this.getExecutor(client);

    const children = await executor.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM studio_categories WHERE parent_id = $1;",
      [id]
    );
    if (Number(children.rows[0]?.cnt ?? 0) > 0) {
      throw new Error("Cannot delete category: it has subcategories. Delete or reparent them first.");
    }

    const linked = await executor.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM studio_base_designs
       WHERE category_id = $1 OR subcategory_id = $1;`,
      [id]
    );
    if (Number(linked.rows[0]?.cnt ?? 0) > 0) {
      throw new Error("Cannot delete category: base designs are linked to it. Reassign them first.");
    }

    const result = await executor.query(
      "DELETE FROM studio_categories WHERE id = $1 RETURNING id;",
      [id]
    );
    return result.rowCount !== null && result.rowCount > 0;
  }

  /** All descendant ids of a category (used to validate design links). */
  public async findDescendantIds(rootId: string, client?: IDbClient): Promise<Set<string>> {
    const executor = this.getExecutor(client);
    const result = await executor.query<{ id: string }>(
      `WITH RECURSIVE descendants AS (
         SELECT id FROM studio_categories WHERE parent_id = $1
         UNION ALL
         SELECT c.id FROM studio_categories c
         INNER JOIN descendants d ON c.parent_id = d.id
       )
       SELECT id FROM descendants;`,
      [rootId]
    );
    return new Set(result.rows.map((r) => r.id));
  }
}
