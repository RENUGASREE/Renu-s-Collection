/**
 * ============================================================================
 * Studio Design Limits Service
 * ============================================================================
 *
 * Design-level customization limits (bead count min/max, charm count cap)
 * configured per scope, mirroring how product customization fields work per
 * category with subcategory override:
 *
 *   family : design_code prefix            e.g. 'MW', 'EL'
 *   style  : prefix + hanging style        e.g. 'MW-NOHANG', 'EL-SINGLE'
 *   design : full design_code              e.g. 'MW-NOHANG-GOLD'
 *
 * Resolution for a design_code: design -> style -> family -> defaults
 * (18/30 beads, 3 charms, total_units).
 */

import { PostgresDatabase } from "../db/postgres.js";
import type { IDbClient, IDbPool } from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";

let activePool: IDbPool | null = null;
function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

export interface IStudioDesignLimitRecord {
  id: string;
  scopeType: "family" | "style" | "design";
  scopeKey: string;
  minBeads: number | null;
  maxBeads: number | null;
  maxCharms: number | null;
  charmCountMode: "total_units" | "distinct_types" | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IResolvedDesignLimits {
  minBeads: number;
  maxBeads: number;
  maxCharms: number;
  charmCountMode: "total_units" | "distinct_types";
  /** Which scope supplied the values ('design' | 'style' | 'family' | 'default'). */
  source: string;
}

export const DESIGN_LIMIT_DEFAULTS: IResolvedDesignLimits = {
  minBeads: 18,
  maxBeads: 30,
  maxCharms: 3,
  charmCountMode: "total_units",
  source: "default",
};

interface LimitRow {
  id: string;
  scope_type: string;
  scope_key: string;
  min_beads: number | null;
  max_beads: number | null;
  max_charms: number | null;
  charm_count_mode: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

function mapRow(r: LimitRow): IStudioDesignLimitRecord {
  return {
    id: r.id,
    scopeType: r.scope_type as IStudioDesignLimitRecord["scopeType"],
    scopeKey: r.scope_key,
    minBeads: r.min_beads,
    maxBeads: r.max_beads,
    maxCharms: r.max_charms,
    charmCountMode: (r.charm_count_mode as IStudioDesignLimitRecord["charmCountMode"]) ?? null,
    isActive: r.is_active,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Candidate scope keys for a design_code, most specific first. */
export function scopeKeysForDesignCode(designCode: string): Array<{ scopeType: string; scopeKey: string }> {
  const parts = String(designCode ?? "").split("-").filter(Boolean);
  if (parts.length < 2) return [];
  const keys: Array<{ scopeType: string; scopeKey: string }> = [];
  if (parts.length >= 3) keys.push({ scopeType: "design", scopeKey: parts.join("-") });
  keys.push({ scopeType: "style", scopeKey: `${parts[0]}-${parts[1]}` });
  keys.push({ scopeType: "family", scopeKey: parts[0] });
  return keys;
}

/**
 * Resolves effective limits for a design_code. Each scope level may define
 * any subset of fields; more specific scopes override individual fields,
 * falling back through style -> family -> defaults per field.
 */
export async function resolveDesignLimits(
  designCode: string | null | undefined,
  client?: IDbClient
): Promise<IResolvedDesignLimits> {
  const resolved: IResolvedDesignLimits = { ...DESIGN_LIMIT_DEFAULTS };
  const keys = scopeKeysForDesignCode(String(designCode ?? ""));
  if (keys.length === 0) return resolved;

  const executor = client ?? getPool();
  const result = await executor.query<LimitRow>(
    `SELECT * FROM studio_design_limits
     WHERE is_active AND (scope_type, scope_key) IN (
       SELECT * FROM unnest($1::text[], $2::text[])
     );`,
    [keys.map((k) => k.scopeType), keys.map((k) => k.scopeKey)]
  );

  // Apply least-specific first so specific scopes overwrite.
  const byScope = new Map(result.rows.map((r) => [`${r.scope_type}:${r.scope_key}`, r]));
  for (const k of [...keys].reverse()) {
    const row = byScope.get(`${k.scopeType}:${k.scopeKey}`);
    if (!row) continue;
    if (row.min_beads != null) resolved.minBeads = Number(row.min_beads);
    if (row.max_beads != null) resolved.maxBeads = Number(row.max_beads);
    if (row.max_charms != null) resolved.maxCharms = Number(row.max_charms);
    if (row.charm_count_mode) resolved.charmCountMode = row.charm_count_mode as "total_units" | "distinct_types";
    resolved.source = k.scopeType;
  }
  if (resolved.minBeads > resolved.maxBeads) resolved.minBeads = resolved.maxBeads;
  return resolved;
}

// ---------------------------------------------------------------------------
// Admin CRUD
// ---------------------------------------------------------------------------

export async function listDesignLimits(client?: IDbClient): Promise<IStudioDesignLimitRecord[]> {
  const executor = client ?? getPool();
  const result = await executor.query<LimitRow>(
    `SELECT * FROM studio_design_limits ORDER BY scope_type, scope_key;`
  );
  return result.rows.map(mapRow);
}

export interface IDesignLimitInput {
  scopeType: "family" | "style" | "design";
  scopeKey: string;
  minBeads?: number | null;
  maxBeads?: number | null;
  maxCharms?: number | null;
  charmCountMode?: "total_units" | "distinct_types" | null;
  isActive?: boolean;
}

export async function upsertDesignLimit(
  input: IDesignLimitInput,
  client?: IDbClient
): Promise<IStudioDesignLimitRecord> {
  if (!["family", "style", "design"].includes(input.scopeType)) {
    throw new AppError("scopeType must be family, style or design", 400);
  }
  const scopeKey = String(input.scopeKey ?? "").trim().toUpperCase();
  if (!scopeKey || scopeKey.length > 100) throw new AppError("scopeKey is required", 400);
  const posInt = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);
  const executor = client ?? getPool();
  const result = await executor.query<LimitRow>(
    `INSERT INTO studio_design_limits (scope_type, scope_key, min_beads, max_beads, max_charms, charm_count_mode, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (scope_type, scope_key) DO UPDATE SET
       min_beads = EXCLUDED.min_beads,
       max_beads = EXCLUDED.max_beads,
       max_charms = EXCLUDED.max_charms,
       charm_count_mode = EXCLUDED.charm_count_mode,
       is_active = EXCLUDED.is_active,
       updated_at = now()
     RETURNING *;`,
    [
      input.scopeType,
      scopeKey,
      posInt(input.minBeads),
      posInt(input.maxBeads),
      posInt(input.maxCharms),
      input.charmCountMode === "distinct_types" || input.charmCountMode === "total_units"
        ? input.charmCountMode
        : null,
      input.isActive !== false,
    ]
  );
  return mapRow(result.rows[0]);
}

export async function deleteDesignLimit(id: string, client?: IDbClient): Promise<void> {
  if (!isValidEntityId(id)) throw new AppError("Invalid limit id", 400);
  const executor = client ?? getPool();
  const result = await executor.query(`DELETE FROM studio_design_limits WHERE id = $1;`, [id]);
  if (result.rowCount === 0) throw new AppError("Design limit not found", 404);
}
