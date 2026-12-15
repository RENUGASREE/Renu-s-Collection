/**
 * ============================================================================
 * PostgreSQL Category Repository (Phase 3B-2)
 * ============================================================================
 *
 * Provides typed, parameterized read operations for category data stored in
 * the Supabase PostgreSQL `categories` table.
 *
 * Adheres strictly to:
 * - Parameterized SQL queries (preventing SQL injection).
 * - Safe identifier validation (24-char hex ObjectId or 36-char canonical UUID).
 * - Shared PostgreSQL connection pooling via `PostgresDatabase`.
 * - Zero Mongoose dependencies.
 * - Backward-compatible property mapping (both `id` and `_id` populated).
 */

import { IDbClient } from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { assertValidEntityId } from "../utils/helpers.js";

/** Raw row format returned directly by PostgreSQL query on `categories` table. */
export interface CategoryDbRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parent_id: string | null;
  product_type: string;
  image_url: string | null;
  is_active: boolean;
  show_in_menu: boolean;
  sort_order: number;
  /** @deprecated Legacy JSONB column dropped by migration 029; kept optional for test fixtures. */
  customization_fields?: any;
  seo_title: string | null;
  seo_description: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

/** Strongly-typed domain entity for a category. */
export interface CategoryRecord {
  id: string;
  /** Preserved for backward-compatibility with existing templates/contracts expecting `_id`. */
  _id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  productType: string;
  imageUrl: string | null;
  isActive: boolean;
  showInMenu: boolean;
  sortOrder: number;
  customizationFields: any[];
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Filtering options for listing categories, matching existing API query parameters. */
export interface CategoryFilterOptions {
  active?: boolean;
  menu?: boolean;
  productType?: string;
  parentId?: string | null;
}

/** Data required to insert a new category record. */
export interface CreateCategoryData {
  id?: string;
  name: string;
  slug: string;
  description?: string | null;
  parentId?: string | null;
  productType: string;
  imageUrl?: string | null;
  isActive?: boolean;
  showInMenu?: boolean;
  sortOrder?: number;
  customizationFields?: any[];
  seoTitle?: string | null;
  seoDescription?: string | null;
}

/** Fields that may be updated on an existing category record. */
export interface UpdateCategoryData {
  name?: string;
  slug?: string;
  description?: string | null;
  parentId?: string | null;
  productType?: string;
  imageUrl?: string | null;
  isActive?: boolean;
  showInMenu?: boolean;
  sortOrder?: number;
  customizationFields?: any[];
  seoTitle?: string | null;
  seoDescription?: string | null;
}

/** Strict allowlist mapping domain property names to SQL column names. */
export const ALLOWED_CATEGORY_UPDATE_COLUMNS: Readonly<Record<string, string>> = Object.freeze({
  name: "name",
  slug: "slug",
  description: "description",
  parentId: "parent_id",
  productType: "product_type",
  imageUrl: "image_url",
  isActive: "is_active",
  showInMenu: "show_in_menu",
  sortOrder: "sort_order",
  customizationFields: "customization_fields",
  seoTitle: "seo_title",
  seoDescription: "seo_description",
});

/**
 * Maps a raw PostgreSQL database row to a typed `CategoryRecord`.
 * Handles nullables, JSON parsing, and camelCase conversion.
 */
export function mapRowToCategory(row: CategoryDbRow): CategoryRecord {
  return {
    id: row.id,
    _id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? null,
    parentId: row.parent_id ?? null,
    productType: row.product_type,
    imageUrl: row.image_url ?? null,
    isActive: Boolean(row.is_active),
    showInMenu: Boolean(row.show_in_menu),
    sortOrder: Number(row.sort_order ?? 0),
    customizationFields: [],
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

const CATEGORY_SELECT_FIELDS = `
  id,
  name,
  slug,
  description,
  parent_id,
  product_type,
  image_url,
  is_active,
  show_in_menu,
  sort_order,
  seo_title,
  seo_description,
  created_at,
  updated_at
`;

// ---------------------------------------------------------------------------
// Customization fields normalization (migration 028)
// ---------------------------------------------------------------------------
// `categories.customization_fields` JSONB was migrated into the relational
// `customization_fields` / `customization_field_options` tables, which are now
// the single source of truth for category customization fields.

interface CustomizationFieldOptionRow {
  id: string;
  field_id: string;
  label: string;
  value: string;
  material_id: string | null;
  variant_id: string | null;
  variant_sku: string | null;
  material_name: string | null;
  material_image_url: string | null;
  image_url: string | null;
  price_modifier: number | string | null;
  sort_order: number;
}

interface CustomizationFieldRow {
  id: string;
  category_id: string;
  field_key: string;
  label: string;
  field_type: string;
  is_required: boolean;
  sort_order: number;
  max_selections: number | null;
  count_mode: string | null;
}

/**
 * Batch-loads customization fields + options for the given category IDs and
 * returns them assembled into the legacy JSON shape consumed by services.
 */
async function loadCustomizationFieldsMap(
  db: IDbClient,
  categoryIds: string[]
): Promise<Map<string, any[]>> {
  const map = new Map<string, any[]>();
  if (categoryIds.length === 0) return map;

  const fieldsResult = await db.query<CustomizationFieldRow>(
    `SELECT id, category_id, field_key, label, field_type, is_required, sort_order,
            max_selections, count_mode
     FROM customization_fields
     WHERE category_id = ANY($1::varchar[])
     ORDER BY sort_order ASC, created_at ASC;`,
    [categoryIds]
  );
  if (fieldsResult.rowCount === 0) return map;

  const fieldIds = fieldsResult.rows.map((r) => r.id);
  const optionsResult = await db.query<CustomizationFieldOptionRow>(
    `SELECT id, field_id, label, value, material_id, variant_id, variant_sku,
            material_name, material_image_url, image_url, price_modifier, sort_order
     FROM customization_field_options
     WHERE field_id = ANY($1::uuid[])
     ORDER BY sort_order ASC, created_at ASC;`,
    [fieldIds]
  );

  const optionsByField = new Map<string, any[]>();
  const optionRefs: Array<{ option: any; variantId: string | null; materialId: string | null }> = [];
  for (const opt of optionsResult.rows) {
    const list = optionsByField.get(opt.field_id) ?? [];
    const option: any = {
      label: opt.label,
      value: opt.value,
      priceModifier: Number(opt.price_modifier ?? 0),
    };
    if (opt.image_url) option.imageUrl = opt.image_url;
    if (opt.material_id) option.materialId = opt.material_id;
    if (opt.material_name) option.materialName = opt.material_name;
    if (opt.material_image_url) option.materialImageUrl = opt.material_image_url;
    if (opt.variant_sku) option.variantSku = opt.variant_sku;
    list.push(option);
    optionsByField.set(opt.field_id, list);
    optionRefs.push({ option, variantId: opt.variant_id, materialId: opt.material_id });
  }

  // Enrich studio-linked options with live images. Options saved before image
  // URLs were captured (or whose variant/material photos changed since) have
  // NULL image_url/material_image_url — resolve the current primary image from
  // studio_material_media so the storefront always shows the latest photo.
  const variantIds = [...new Set(optionRefs.map((r) => r.variantId).filter((v): v is string => !!v))];
  const materialIds = [...new Set(optionRefs.map((r) => r.materialId).filter((v): v is string => !!v))];
  if (variantIds.length > 0 || materialIds.length > 0) {
    try {
      const mediaResult = await db.query<{
        variant_id: string | null;
        material_id: string | null;
        storage_url: string | null;
        is_primary: boolean | null;
        display_order: number | null;
      }>(
        `SELECT smm.variant_id, smm.material_id, sm.storage_url, sm.is_primary, smm.display_order
         FROM studio_material_media smm
         JOIN studio_media sm ON sm.id = smm.media_id
         WHERE smm.variant_id = ANY($1::uuid[])
            OR (smm.material_id = ANY($2::uuid[]) AND smm.variant_id IS NULL);`,
        [variantIds, materialIds]
      );
      const ranked = [...mediaResult.rows].sort(
        (a, b) =>
          Number(a.is_primary ? 0 : 1) - Number(b.is_primary ? 0 : 1) ||
          (a.display_order ?? 0) - (b.display_order ?? 0)
      );
      const variantImage = new Map<string, string>();
      const materialImage = new Map<string, string>();
      for (const row of ranked) {
        if (!row.storage_url) continue;
        if (row.variant_id && !variantImage.has(row.variant_id)) {
          variantImage.set(row.variant_id, row.storage_url);
        } else if (!row.variant_id && row.material_id && !materialImage.has(row.material_id)) {
          materialImage.set(row.material_id, row.storage_url);
        }
      }
      for (const ref of optionRefs) {
        const variantImg = ref.variantId ? variantImage.get(ref.variantId) : undefined;
        const materialImg = ref.materialId ? materialImage.get(ref.materialId) : undefined;
        if (!ref.option.imageUrl) ref.option.imageUrl = variantImg ?? materialImg;
        if (!ref.option.materialImageUrl && materialImg) ref.option.materialImageUrl = materialImg;
      }
    } catch {
      // Media link tables may be unavailable — keep stored URLs as-is.
    }
  }

  for (const field of fieldsResult.rows) {
    const list = map.get(field.category_id) ?? [];
    const assembled: any = {
      key: field.field_key,
      label: field.label,
      type: field.field_type,
      options: optionsByField.get(field.id) ?? [],
      required: field.is_required,
      sortOrder: field.sort_order,
    };
    if (field.max_selections != null) assembled.max = Number(field.max_selections);
    if (field.count_mode) assembled.countMode = field.count_mode;
    list.push(assembled);
    map.set(field.category_id, list);
  }

  return map;
}

/**
 * Replaces the relational customization fields for a category with the
 * provided field definitions. Also resolves variant UUIDs from SKUs.
 */
async function syncCustomizationFields(
  db: IDbClient,
  categoryId: string,
  fields: any[] | undefined
): Promise<void> {
  // Cascade deletes existing options via field FK.
  await db.query(`DELETE FROM customization_fields WHERE category_id = $1;`, [categoryId]);
  if (!Array.isArray(fields) || fields.length === 0) return;

  // Resolve variant SKUs -> variant UUIDs in one query.
  const skus = [
    ...new Set(
      fields
        .flatMap((f) => (Array.isArray(f?.options) ? f.options : []))
        .map((o: any) => (typeof o?.variantSku === "string" ? o.variantSku.trim() : ""))
        .filter(Boolean)
    ),
  ];
  const variantIdBySku = new Map<string, string>();
  if (skus.length > 0) {
    const variantResult = await db.query<{ id: string; variant_sku: string | null }>(
      `SELECT id, variant_sku FROM studio_material_variants WHERE variant_sku = ANY($1::text[]);`,
      [skus]
    );
    for (const row of variantResult.rows) {
      if (row.variant_sku) variantIdBySku.set(row.variant_sku, String(row.id));
    }
  }

  // First pass: insert field rows and stage their options.
  const stagedOptions: Array<{
    fieldId: string;
    label: string;
    value: string;
    materialId: string | null;
    variantId: string | null;
    variantSku: string | null;
    materialName: string | null;
    materialImageUrl: string | null;
    imageUrl: string | null;
    priceModifier: number;
    sortOrder: number;
  }> = [];

  for (let fieldIdx = 0; fieldIdx < fields.length; fieldIdx++) {
    const field = fields[fieldIdx];
    if (!field || typeof field !== "object") continue;
    const fieldKey = String(field.key ?? "").trim();
    if (!fieldKey) continue;

    const maxSelections =
      Number.isInteger(field.max) && (field.max as number) > 0 ? (field.max as number) : null;
    const countMode =
      field.countMode === "distinct_types" || field.countMode === "total_units"
        ? field.countMode
        : null;

    const fieldResult = await db.query<{ id: string }>(
      `INSERT INTO customization_fields (category_id, field_key, label, field_type, is_required, sort_order, max_selections, count_mode)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id;`,
      [
        categoryId,
        fieldKey,
        String(field.label ?? fieldKey),
        String(field.type ?? "select"),
        Boolean(field.required),
        Number.isInteger(field.sortOrder) ? field.sortOrder : fieldIdx,
        maxSelections,
        countMode,
      ]
    );
    const fieldId = fieldResult.rows[0]?.id;
    if (!fieldId) continue;

    const options = Array.isArray(field.options) ? field.options : [];
    for (let optIdx = 0; optIdx < options.length; optIdx++) {
      const opt = options[optIdx];
      if (!opt || typeof opt !== "object") continue;
      const value = String(opt.value ?? "").trim();
      if (!value) continue;
      const variantSku = typeof opt.variantSku === "string" && opt.variantSku.trim() ? opt.variantSku.trim() : null;
      const materialId =
        typeof opt.materialId === "string" &&
        /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(opt.materialId)
          ? opt.materialId
          : null;

      stagedOptions.push({
        fieldId,
        label: String(opt.label ?? value),
        value,
        materialId,
        variantId: variantSku ? variantIdBySku.get(variantSku) ?? null : null,
        variantSku,
        materialName: typeof opt.materialName === "string" ? opt.materialName : null,
        materialImageUrl: typeof opt.materialImageUrl === "string" ? opt.materialImageUrl : null,
        imageUrl: typeof opt.imageUrl === "string" ? opt.imageUrl : null,
        priceModifier: Number(opt.priceModifier ?? 0) || 0,
        sortOrder: optIdx,
      });
    }
  }

  // Second pass: one batched INSERT for every option across all fields —
  // previously one round-trip per option made charm fields (70+ options)
  // take many seconds to save.
  if (stagedOptions.length > 0) {
    await db.query(
      `INSERT INTO customization_field_options (
         field_id, label, value, material_id, variant_id, variant_sku,
         material_name, material_image_url, image_url, price_modifier, sort_order
       )
       SELECT * FROM unnest(
         $1::uuid[], $2::text[], $3::text[], $4::uuid[], $5::uuid[], $6::text[],
         $7::text[], $8::text[], $9::text[], $10::numeric[], $11::int[]
       );`,
      [
        stagedOptions.map((o) => o.fieldId),
        stagedOptions.map((o) => o.label),
        stagedOptions.map((o) => o.value),
        stagedOptions.map((o) => o.materialId),
        stagedOptions.map((o) => o.variantId),
        stagedOptions.map((o) => o.variantSku),
        stagedOptions.map((o) => o.materialName),
        stagedOptions.map((o) => o.materialImageUrl),
        stagedOptions.map((o) => o.imageUrl),
        stagedOptions.map((o) => o.priceModifier),
        stagedOptions.map((o) => o.sortOrder),
      ]
    );
  }
}

export class PostgresCategoryRepository {
  constructor(private readonly defaultClient?: IDbClient) {}

  private getClient(overrideClient?: IDbClient): IDbClient {
    return overrideClient ?? this.defaultClient ?? PostgresDatabase.getPool();
  }

  /**
   * Retrieves categories matching optional filter criteria.
   * Orders by `sort_order ASC, name ASC` to preserve application ordering semantics.
   */
  public async findAll(
    filters?: CategoryFilterOptions,
    client?: IDbClient
  ): Promise<CategoryRecord[]> {
    const db = this.getClient(client);
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters?.active !== undefined) {
      params.push(filters.active);
      conditions.push(`is_active = $${params.length}`);
    }

    if (filters?.menu !== undefined) {
      params.push(filters.menu);
      conditions.push(`show_in_menu = $${params.length}`);
    }

    if (filters?.productType) {
      params.push(filters.productType);
      conditions.push(`product_type = $${params.length}`);
    }

    if (filters?.parentId === "null" || filters?.parentId === "" || filters?.parentId === null) {
      conditions.push(`parent_id IS NULL`);
    } else if (filters?.parentId) {
      assertValidEntityId(filters.parentId, "parent category id");
      params.push(filters.parentId);
      conditions.push(`parent_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const sql = `
      SELECT ${CATEGORY_SELECT_FIELDS}
      FROM categories
      ${whereClause}
      ORDER BY sort_order ASC, name ASC;
    `;

    const result = await db.query<CategoryDbRow>(sql, params);
    const records = result.rows.map(mapRowToCategory);
    await this.attachCustomizationFields(records, db);
    return records;
  }

  /**
   * Convenience helper to retrieve only active categories.
   */
  public async findActive(client?: IDbClient): Promise<CategoryRecord[]> {
    return this.findAll({ active: true }, client);
  }

  /**
   * Retrieves a single category by its ID.
   * Throws 400 if ID is invalid format; returns null if category not found.
   */
  public async findById(id: string, client?: IDbClient): Promise<CategoryRecord | null> {
    assertValidEntityId(id, "category id");
    const db = this.getClient(client);

    const sql = `
      SELECT ${CATEGORY_SELECT_FIELDS}
      FROM categories
      WHERE id = $1
      LIMIT 1;
    `;

    const result = await db.query<CategoryDbRow>(sql, [id]);
    if (result.rowCount === 0 || !result.rows[0]) {
      return null;
    }
    const record = mapRowToCategory(result.rows[0]);
    await this.attachCustomizationFields([record], db);
    return record;
  }

  /**
   * Retrieves a single category by its slug (case-insensitive).
   * Returns null if category not found or slug is empty.
   */
  public async findBySlug(slug: string, client?: IDbClient): Promise<CategoryRecord | null> {
    if (!slug || typeof slug !== "string" || slug.trim() === "") {
      return null;
    }
    const normalizedSlug = slug.trim().toLowerCase();
    const db = this.getClient(client);

    const sql = `
      SELECT ${CATEGORY_SELECT_FIELDS}
      FROM categories
      WHERE LOWER(slug) = $1
      LIMIT 1;
    `;

    const result = await db.query<CategoryDbRow>(sql, [normalizedSlug]);
    if (result.rowCount === 0 || !result.rows[0]) {
      return null;
    }
    const record = mapRowToCategory(result.rows[0]);
    await this.attachCustomizationFields([record], db);
    return record;
  }

  /**
   * Counts child categories belonging to a parent category.
   * Used to check if a category can safely be deleted.
   */
  public async countByParentId(parentId: string, client?: IDbClient): Promise<number> {
    assertValidEntityId(parentId, "parent category id");
    const db = this.getClient(client);

    const sql = `SELECT COUNT(*)::int AS count FROM categories WHERE parent_id = $1;`;
    const result = await db.query<{ count: number }>(sql, [parentId]);
    return Number(result.rows[0]?.count ?? 0);
  }

  /**
   * Retrieves all descendant category IDs (including the target category itself)
   * by traversing the category hierarchy downwards recursively.
   * Cycle-safe using path tracking.
   */
  public async getDescendantIds(categoryId: string, client?: IDbClient): Promise<string[]> {
    assertValidEntityId(categoryId, "category id");
    const db = this.getClient(client);

    const sql = `
      WITH RECURSIVE descendants AS (
        SELECT id, ARRAY[id::text] AS path
        FROM categories
        WHERE id = $1
        UNION ALL
        SELECT c.id, d.path || c.id::text
        FROM categories c
        JOIN descendants d ON c.parent_id = d.id
        WHERE NOT (c.id::text = ANY(d.path))
      )
      SELECT id FROM descendants;
    `;

    const result = await db.query<{ id: string }>(sql, [categoryId]);
    return result.rows.map((r) => r.id);
  }

  /**
   * Retrieves all ancestor category IDs (starting from parent_id upwards).
   * Cycle-safe using path tracking.
   */
  public async getAncestorIds(categoryId: string, client?: IDbClient): Promise<string[]> {
    assertValidEntityId(categoryId, "category id");
    const db = this.getClient(client);

    const sql = `
      WITH RECURSIVE ancestors AS (
        SELECT parent_id, ARRAY[id::text] AS path
        FROM categories
        WHERE id = $1 AND parent_id IS NOT NULL
        UNION ALL
        SELECT c.parent_id, a.path || c.id::text
        FROM categories c
        JOIN ancestors a ON c.id = a.parent_id
        WHERE c.parent_id IS NOT NULL AND NOT (c.id::text = ANY(a.path))
      )
      SELECT DISTINCT parent_id FROM ancestors WHERE parent_id IS NOT NULL;
    `;

    const result = await db.query<{ parent_id: string }>(sql, [categoryId]);
    return result.rows.map((r) => r.parent_id);
  }

  /**
   * Inserts a new category record into PostgreSQL.
   *
   * - Validates IDs if provided (preserving explicit IDs for migrations/tests).
   * - Omits `id` column if not provided, allowing PostgreSQL's DEFAULT (gen_random_uuid) to generate it.
   * - Uses parameterized SQL exclusively.
   * - Uses RETURNING to return the created entity.
   */
  public async create(
    data: CreateCategoryData,
    client?: IDbClient
  ): Promise<CategoryRecord> {
    if (data.id) {
      assertValidEntityId(data.id, "category id");
    }
    if (data.parentId) {
      assertValidEntityId(data.parentId, "parent category id");
    }

    const db = this.getClient(client);
    const normalizedSlug = data.slug.trim().toLowerCase();
    const columns: string[] = [];
    const placeholders: string[] = [];
    const params: any[] = [];

    const addField = (column: string, value: any) => {
      columns.push(column);
      params.push(value);
      placeholders.push(`$${params.length}`);
    };

    if (data.id) {
      addField("id", data.id);
    }
    addField("name", data.name.trim());
    addField("slug", normalizedSlug);
    addField("product_type", data.productType);
    addField("description", data.description ?? null);
    addField("parent_id", data.parentId ?? null);
    addField("image_url", data.imageUrl ?? null);
    addField("is_active", data.isActive ?? true);
    addField("show_in_menu", data.showInMenu ?? true);
    addField("sort_order", data.sortOrder ?? 0);
    addField("seo_title", data.seoTitle ?? null);
    addField("seo_description", data.seoDescription ?? null);

    const sql = `
      INSERT INTO categories (${columns.join(", ")})
      VALUES (${placeholders.join(", ")})
      RETURNING ${CATEGORY_SELECT_FIELDS};
    `;

    const result = await db.query<CategoryDbRow>(sql, params);
    const record = mapRowToCategory(result.rows[0]);
    if (data.customizationFields !== undefined) {
      await syncCustomizationFields(db, record.id, data.customizationFields);
      await this.attachCustomizationFields([record], db);
    }
    return record;
  }

  /**
   * Updates an existing category by ID with strict column allowlisting.
   *
   * - Validates ID format.
   * - Rejects any unsupported fields not in the strict ALLOWED_CATEGORY_UPDATE_COLUMNS allowlist.
   * - Automatically updates `updated_at = NOW()`.
   * - Uses RETURNING to return the updated record.
   * - Returns null if the category does not exist.
   */
  public async updateById(
    id: string,
    data: UpdateCategoryData,
    client?: IDbClient
  ): Promise<CategoryRecord | null> {
    assertValidEntityId(id, "category id");

    // Strict allowlist validation — reject unsupported fields
    for (const key of Object.keys(data)) {
      if (!(key in ALLOWED_CATEGORY_UPDATE_COLUMNS)) {
        throw new Error(`Unsupported update field: "${key}"`);
      }
    }

    if (data.parentId !== undefined && data.parentId !== null) {
      assertValidEntityId(data.parentId, "parent category id");
    }

    const db = this.getClient(client);
    const setClauses: string[] = [];
    const params: any[] = [];

    const addSet = (column: string, value: any) => {
      params.push(value);
      setClauses.push(`${column} = $${params.length}`);
    };

    if (data.name !== undefined) addSet("name", data.name.trim());
    if (data.slug !== undefined) addSet("slug", data.slug.trim().toLowerCase());
    if (data.description !== undefined) addSet("description", data.description);
    if (data.parentId !== undefined) addSet("parent_id", data.parentId);
    if (data.productType !== undefined) addSet("product_type", data.productType);
    if (data.imageUrl !== undefined) addSet("image_url", data.imageUrl);
    if (data.isActive !== undefined) addSet("is_active", data.isActive);
    if (data.showInMenu !== undefined) addSet("show_in_menu", data.showInMenu);
    if (data.sortOrder !== undefined) addSet("sort_order", data.sortOrder);
    if (data.seoTitle !== undefined) addSet("seo_title", data.seoTitle);
    if (data.seoDescription !== undefined) addSet("seo_description", data.seoDescription);

    // Always bump updated_at timestamp
    setClauses.push("updated_at = NOW()");

    params.push(id);
    const idParamIndex = params.length;

    const sql = `
      UPDATE categories
      SET ${setClauses.join(", ")}
      WHERE id = $${idParamIndex}
      RETURNING ${CATEGORY_SELECT_FIELDS};
    `;

    const result = await db.query<CategoryDbRow>(sql, params);
    if (result.rowCount === 0 || !result.rows[0]) {
      return null;
    }
    const record = mapRowToCategory(result.rows[0]);
    if (data.customizationFields !== undefined) {
      await syncCustomizationFields(db, id, data.customizationFields);
      await this.attachCustomizationFields([record], db);
    }
    return record;
  }

  /**
   * Deletes a category by its ID.
   *
   * - Validates ID format.
   * - Uses RETURNING to return the deleted record.
   * - Returns null if the record was not found.
   * - Respects existing foreign-key constraints (e.g. products referencing category raise 23503).
   */
  public async deleteById(
    id: string,
    client?: IDbClient
  ): Promise<CategoryRecord | null> {
    assertValidEntityId(id, "category id");
    const db = this.getClient(client);

    const sql = `
      DELETE FROM categories
      WHERE id = $1
      RETURNING ${CATEGORY_SELECT_FIELDS};
    `;

    const result = await db.query<CategoryDbRow>(sql, [id]);
    if (result.rowCount === 0 || !result.rows[0]) {
      return null;
    }
    return mapRowToCategory(result.rows[0]);
  }

  /**
   * Overrides `customizationFields` on the given records with data from the
   * relational customization tables.
   */
  private async attachCustomizationFields(
    records: CategoryRecord[],
    db: IDbClient
  ): Promise<void> {
    if (records.length === 0) return;
    try {
      const map = await loadCustomizationFieldsMap(
        db,
        records.map((r) => r.id)
      );
      for (const record of records) {
        const relational = map.get(record.id);
        if (relational && relational.length > 0) {
          record.customizationFields = relational;
        }
      }
    } catch {
      // Tables may not exist yet on unmigrated databases — keep JSONB fallback.
    }
  }

  /**
   * Checks whether a category with the given slug exists, optionally excluding a specific ID.
   * Used for slug uniqueness validation.
   */
  public async existsBySlug(
    slug: string,
    excludeId?: string,
    client?: IDbClient
  ): Promise<boolean> {
    if (!slug || typeof slug !== "string" || slug.trim() === "") {
      return false;
    }
    const normalizedSlug = slug.trim().toLowerCase();
    const db = this.getClient(client);

    if (excludeId) {
      assertValidEntityId(excludeId, "exclude category id");
      const sql = `SELECT 1 FROM categories WHERE LOWER(slug) = $1 AND id != $2 LIMIT 1;`;
      const result = await db.query(sql, [normalizedSlug, excludeId]);
      return result.rowCount > 0;
    }

    const sql = `SELECT 1 FROM categories WHERE LOWER(slug) = $1 LIMIT 1;`;
    const result = await db.query(sql, [normalizedSlug]);
    return result.rowCount > 0;
  }
}

/** Shared singleton instance for dependency injection across services. */
export const postgresCategoryRepository = new PostgresCategoryRepository();
