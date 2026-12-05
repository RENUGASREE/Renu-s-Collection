/**
 * Production-safe Studio provisioning.
 *
 * Reads scripts/studio-production-manifest.json (natural keys only — generated
 * from the verified staging configuration by export-studio-manifest.ts) and
 * provisions the production Studio configuration inside ONE transaction:
 *
 *   1. MAT-JELLY-01 material + 5 variants (+ opening stock via the real
 *      restock movement mechanism with a deterministic movement_key).
 *   2. MEMORY-WIRE-BRACELET / ELASTIC-BRACELET construction methods.
 *   3. All 12 approved base designs + BOM components + assembly structures
 *      (all staging UUIDs re-resolved to local IDs at runtime).
 *   4. Optional decor material requirements + selection policies
 *      (seller_random for Unicorn / Panda Silver / Panda Gold).
 *   5. MAKING-BRACELET charge + STD-BRACELET-MAKING rule + condition.
 *   6. BEADS-CHARMS-OK / NO-ELASTIC-WIRE compatibility rules.
 *
 * Safety:
 *   - Idempotent: natural-key lookups; existing matching rows are verified,
 *     never duplicated. Jelly opening stock is applied only when the variant
 *     has zero on-hand and no prior provisioning movement exists.
 *   - Conflicts abort: an existing row with the same natural key but different
 *     attributes rolls back the whole transaction — admin changes are never
 *     silently overwritten.
 *   - --dry-run performs every check and reports, then ROLLBACKs.
 *
 * Usage:
 *   ENV_FILE=.env.staging npx tsx src/scripts/provision-studio.ts --dry-run
 *   ENV_FILE=.env            npx tsx src/scripts/provision-studio.ts          (PROD)
 *   add --dry-run to preview without committing.
 */
import { config } from "dotenv";
import path from "path";
import fs from "fs";
import pg from "pg";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();

const DRY_RUN = process.argv.includes("--dry-run");
const MANIFEST_PATH = path.resolve(process.cwd(), "..", "scripts", "studio-production-manifest.json");
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));

const pool = new pg.Pool({
  connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 1,
});

// ---------------------------------------------------------------------------
// reporting
// ---------------------------------------------------------------------------
const report: { section: string; action: string; key: string; detail?: string }[] = [];
const conflicts: string[] = [];
function rec(section: string, action: "CREATE" | "VERIFY" | "SKIP" | "WOULD-CREATE" | "CONFLICT", key: string, detail = "") {
  report.push({ section, action, key, detail });
}
function conflict(msg: string) {
  conflicts.push(msg);
  rec("CONFLICT", "CONFLICT", msg);
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function canon(v: any): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
}
const eq = (a: any, b: any) => canon(a) === canon(b);
const num = (v: any) => (v == null ? null : Number(v));

async function main() {
  const client = await pool.connect();
  const q1 = async (sql: string, params: any[] = []) => (await client.query(sql, params)).rows[0];

  console.log(`Studio provisioning — target db=${(await q1(`SELECT current_database() d`)).d} ${DRY_RUN ? "[DRY RUN]" : "[LIVE]"}`);
  await client.query("BEGIN");

  try {
    // ============================ LOOKUPS ==================================
    const lookup = async (table: string, col: string, code: string) => {
      const r = await q1(`SELECT id FROM ${table} WHERE ${col} = $1`, [code]);
      if (!r) throw new Error(`lookup failed: ${table}.${col}='${code}'`);
      return r.id as string;
    };
    const L = {
      unit: (c: string) => lookup("studio_measurement_units", "unit_code", c),
      role: (c: string) => lookup("studio_component_roles", "role_code", c),
      mtype: (c: string) => lookup("studio_material_types", "type_code", c),
      chargeBeh: (c: string) => lookup("pricing_charge_behaviors", "behavior_code", c),
      ruleBeh: (c: string) => lookup("pricing_rule_behaviors", "behavior_code", c),
      scope: (c: string) => lookup("pricing_scope_types", "scope_type", c),
      compatBeh: (c: string) => lookup("compatibility_rule_behaviors", "behavior_code", c),
    };

    // ======================= 1. JELLY BEADS =================================
    const jm = manifest.jelly.material;
    const jTypeId = await L.mtype(jm.materialTypeCode);
    const jUnitId = await L.unit(jm.baseUnitCode);
    let jellyMat = await q1(`SELECT * FROM studio_materials WHERE material_code = $1`, [jm.materialCode]);
    if (!jellyMat) {
      if (DRY_RUN) rec("jelly", "WOULD-CREATE", jm.materialCode);
      else {
        jellyMat = await q1(
          `INSERT INTO studio_materials (material_type_id, material_code, material_name, description, base_selling_rate, purchase_cost, base_unit_id, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [jTypeId, jm.materialCode, jm.materialName, jm.description, jm.baseSellingRate, jm.purchaseCost, jUnitId, jm.isActive]
        );
        rec("jelly", "CREATE", jm.materialCode);
      }
    } else {
      const ok = jellyMat.material_name === jm.materialName &&
        jellyMat.material_type_id === jTypeId && jellyMat.base_unit_id === jUnitId &&
        num(jellyMat.base_selling_rate) === jm.baseSellingRate &&
        (jellyMat.purchase_cost == null ? null : num(jellyMat.purchase_cost)) === jm.purchaseCost &&
        jellyMat.is_active === jm.isActive;
      if (!ok) conflict(`studio_materials ${jm.materialCode} exists with different attributes`);
      else rec("jelly", "VERIFY", jm.materialCode);
    }
    const jellyMaterialId = jellyMat?.id;

    const jellyVariantIds = new Map<string, string>();
    for (const v of manifest.jelly.variants) {
      const existing = await q1(
        `SELECT v.*, m.material_code FROM studio_material_variants v JOIN studio_materials m ON m.id=v.material_id WHERE v.variant_sku=$1`,
        [v.variantSku]
      );
      if (!existing) {
        if (DRY_RUN) { rec("jelly-variant", "WOULD-CREATE", v.variantSku); continue; }
        const ins = await q1(
          `INSERT INTO studio_material_variants (material_id, variant_sku, variant_name, variant_attributes, selling_rate_modifier, is_active, low_stock_threshold)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [jellyMaterialId, v.variantSku, v.variantName, JSON.stringify(v.variantAttributes), v.sellingRateModifier, v.isActive, v.lowStockThreshold]
        );
        jellyVariantIds.set(v.variantSku, ins.id);
        rec("jelly-variant", "CREATE", v.variantSku);
      } else {
        if (existing.material_code !== jm.materialCode) conflict(`variant ${v.variantSku} belongs to ${existing.material_code}`);
        const attrOk = eq(existing.variant_attributes ?? {}, v.variantAttributes);
        const thrOk = num(existing.low_stock_threshold) === v.lowStockThreshold;
        if (!attrOk || !thrOk || num(existing.selling_rate_modifier) !== v.sellingRateModifier) {
          conflict(`variant ${v.variantSku} attributes/threshold/modifier differ from manifest`);
        } else {
          jellyVariantIds.set(v.variantSku, existing.id);
          rec("jelly-variant", "VERIFY", v.variantSku);
        }
      }
    }

    // Opening stock via real movement mechanism, deterministic key.
    // operation_id is a UUID column and (operation_id, sequence_number) is
    // UNIQUE — use one fixed provisioning UUID with per-variant sequence.
    const stockUnitId = await L.unit(manifest.jelly.variants[0].stockUnitCode);
    const PROVISION_OP_ID = "5eed5eed-5eed-4eed-8eed-5eed5eed5eed";
    let stockSeq = 0;
    for (const v of manifest.jelly.variants) {
      const variantId = jellyVariantIds.get(v.variantSku);
      if (!variantId) continue; // dry-run create path
      const inv = await q1(
        `INSERT INTO studio_variant_inventory (variant_id, unit_id, on_hand_quantity, reserved_quantity, created_at, updated_at)
         VALUES ($1,$2,0,0,NOW(),NOW()) ON CONFLICT (variant_id, unit_id) DO NOTHING
         RETURNING *`, [variantId, stockUnitId]);
      const invRow = inv ?? await q1(`SELECT * FROM studio_variant_inventory WHERE variant_id=$1 AND unit_id=$2 FOR UPDATE`, [variantId, stockUnitId]);
      stockSeq += 1;
      const operationId = PROVISION_OP_ID;
      const movementKey = `${operationId}:${stockSeq}:${variantId}:${stockUnitId}:on_hand`.slice(0, 200);
      const existingMove = await q1(`SELECT id FROM studio_inventory_movements WHERE movement_key=$1`, [movementKey]);
      if (existingMove) { rec("jelly-stock", "SKIP", v.variantSku, "movement exists"); continue; }
      const onHand = num(invRow.on_hand_quantity) ?? 0;
      if (onHand !== 0) { rec("jelly-stock", "SKIP", v.variantSku, `on_hand=${onHand} (preserved existing stock)`); continue; }
      if (DRY_RUN) { rec("jelly-stock", "WOULD-CREATE", v.variantSku, `+${v.openingStock}`); continue; }
      const upd = await q1(
        `UPDATE studio_variant_inventory SET on_hand_quantity = on_hand_quantity + $1, last_restocked_at = NOW(), updated_at = NOW()
         WHERE variant_id=$2 AND unit_id=$3 RETURNING on_hand_quantity`,
        [v.openingStock, variantId, stockUnitId]);
      await client.query(
        `INSERT INTO studio_inventory_movements
         (variant_id, unit_id, reservation_item_id, movement_type, quantity_change, balance_before, balance_after,
          reference_type, reference_id, notes, operation_id, sequence_number, movement_key, balance_type)
         VALUES ($1,$2,NULL,'restock',$3,$4,$5,'provisioning','studio-production-manifest',
                 'Jelly Beads opening stock (provisioning)', $6, $8, $7, 'on_hand')`,
        [variantId, stockUnitId, v.openingStock, onHand, upd.on_hand_quantity, operationId, movementKey, stockSeq]);
      rec("jelly-stock", "CREATE", v.variantSku, `+${v.openingStock} -> ${upd.on_hand_quantity}`);
    }

    // ======================= 2. METHODS =====================================
    const methodIds = new Map<string, string>();
    for (const m of manifest.methods) {
      const roleId = await L.role(m.componentRoleCode);
      const existing = await q1(`SELECT * FROM studio_construction_methods WHERE method_code=$1`, [m.methodCode]);
      if (!existing) {
        if (DRY_RUN) { rec("method", "WOULD-CREATE", m.methodCode); continue; }
        const ins = await q1(
          `INSERT INTO studio_construction_methods (method_code, method_name, description, component_role_id, internal_labour_cost, assembly_config, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [m.methodCode, m.methodName, m.description, roleId, m.internalLabourCost, JSON.stringify(m.assemblyConfig ?? {}), m.isActive]);
        methodIds.set(m.methodCode, ins.id);
        rec("method", "CREATE", m.methodCode);
      } else {
        const ok = existing.method_name === m.methodName && existing.component_role_id === roleId &&
          num(existing.internal_labour_cost) === m.internalLabourCost && existing.is_active === m.isActive &&
          eq(existing.assembly_config ?? {}, m.assemblyConfig ?? {});
        if (!ok) conflict(`construction method ${m.methodCode} differs from manifest`);
        else { methodIds.set(m.methodCode, existing.id); rec("method", "VERIFY", m.methodCode); }
      }
    }

    // ======================= 3. DESIGNS + BOM ===============================
    const variantBySku = new Map<string, any>();
    for (const sku of new Set<string>(manifest.components.map((c: any) => c.variantSku as string))) {
      const v: any = await q1(
        `SELECT v.id, v.material_id, v.variant_sku, m.material_code FROM studio_material_variants v
         JOIN studio_materials m ON m.id=v.material_id WHERE v.variant_sku=$1`, [sku]);
      if (!v) throw new Error(`required variant SKU not found (run material seed first): ${sku}`);
      variantBySku.set(sku, v);
    }
    // Jelly SKUs may have been created above in dry-run — resolve what exists.
    for (const [sku, id] of jellyVariantIds) {
      if (!variantBySku.has(sku)) {
        const v: any = await q1(`SELECT v.id, v.material_id, v.variant_sku, m.material_code FROM studio_material_variants v JOIN studio_materials m ON m.id=v.material_id WHERE v.variant_sku=$1`, [sku]);
        if (v) variantBySku.set(sku, v);
      }
      void id;
    }

    const designIds = new Map<string, string>();
    const designExists = new Map<string, boolean>();
    const compIdByKey = new Map<string, string>(); // `${designCode}|${pos}` -> component id

    // Phase A: design scalar fields only. assembly_config is written in phase C
    // once component IDs exist to embed.
    for (const d of manifest.designs) {
      const existing = await q1(`SELECT * FROM studio_base_designs WHERE design_code=$1`, [d.designCode]);
      if (!existing) {
        if (DRY_RUN) { rec("design", "WOULD-CREATE", d.designCode); designExists.set(d.designCode, false); continue; }
        const ins = await q1(
          `INSERT INTO studio_base_designs (design_code, design_name, description, additional_base_charge, base_price_override, is_active, assembly_config)
           VALUES ($1,$2,$3,$4,$5,$6,NULL) RETURNING id`,
          [d.designCode, d.designName, d.description, d.additionalBaseCharge, d.basePriceOverride, d.isActive]);
        designIds.set(d.designCode, ins.id);
        designExists.set(d.designCode, true);
        rec("design", "CREATE", d.designCode);
      } else {
        const ok = existing.design_name === d.designName && existing.is_active === d.isActive &&
          (existing.description ?? null) === (d.description ?? null) &&
          num(existing.additional_base_charge) === d.additionalBaseCharge &&
          num(existing.base_price_override) === d.basePriceOverride;
        if (!ok) conflict(`base design ${d.designCode} scalar fields differ from manifest`);
        else { designIds.set(d.designCode, existing.id); designExists.set(d.designCode, true); rec("design", "VERIFY", d.designCode); }
      }
    }

    // Phase B: BOM components.
    for (const c of manifest.components) {
      if (!designExists.get(c.designCode)) { rec("component", "WOULD-CREATE", `${c.designCode}/${c.variantSku}`); continue; }
      const designId = designIds.get(c.designCode)!;
      const methodId = methodIds.get(c.methodCode);
      const variant = variantBySku.get(c.variantSku);
      const unitId = await L.unit(c.unitCode);
      if (!methodId || !variant) {
        if (DRY_RUN) { rec("component", "WOULD-CREATE", `${c.designCode}/${c.variantSku}`); continue; }
        throw new Error(`unresolved method/variant for component ${c.designCode}/${c.variantSku}`);
      }
      const existing = await q1(
        `SELECT * FROM studio_base_design_components WHERE base_design_id=$1 AND position_order=$2`,
        [designId, c.positionOrder]);
      if (!existing) {
        if (DRY_RUN) { rec("component", "WOULD-CREATE", `${c.designCode}#${c.positionOrder} ${c.variantSku}`); continue; }
        const ins = await q1(
          `INSERT INTO studio_base_design_components (base_design_id, construction_method_id, variant_id, required_quantity, unit_id, is_primary_method, position_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [designId, methodId, variant.id, c.requiredQuantity, unitId, c.isPrimaryMethod, c.positionOrder]);
        compIdByKey.set(`${c.designCode}|${c.positionOrder}`, ins.id);
        rec("component", "CREATE", `${c.designCode}#${c.positionOrder} ${c.variantSku}`);
      } else {
        const ok = existing.construction_method_id === methodId && existing.variant_id === variant.id &&
          num(existing.required_quantity) === c.requiredQuantity && existing.unit_id === unitId &&
          existing.is_primary_method === c.isPrimaryMethod;
        if (!ok) conflict(`component ${c.designCode}#${c.positionOrder} differs from manifest`);
        else { compIdByKey.set(`${c.designCode}|${c.positionOrder}`, existing.id); rec("component", "VERIFY", `${c.designCode}#${c.positionOrder} ${c.variantSku}`); }
      }
    }

    // Phase C: assembly_config — written now that component IDs exist.
    // The graph `id` is environment-specific (staging embeds its design UUID);
    // it is excluded from comparison and rewritten deterministically.
    for (const d of manifest.designs) {
      if (!designExists.get(d.designCode)) continue;
      const designId = designIds.get(d.designCode)!;
      const methodId = methodIds.get(d.methodCode ?? "");
      const ex = await q1(`SELECT assembly_config FROM studio_base_designs WHERE id=$1`, [designId]);
      if (!d.assemblyConfig) {
        if (ex && ex.assembly_config != null) conflict(`design ${d.designCode} has unexpected assembly_config`);
        continue;
      }
      const expected = buildAssemblyConfig(d, methodId, compIdByKey, variantBySku, methodIds);
      const stripId = (cfg: any) => {
        if (!cfg?.assemblyStructure) return cfg ?? null;
        const c = JSON.parse(JSON.stringify(cfg));
        delete c.assemblyStructure.id;
        return c;
      };
      const cur = stripId(ex.assembly_config);
      const exp = stripId(expected);
      if (cur == null) {
        // Freshly inserted design (or legacy row without config): write it.
        if (DRY_RUN) rec("assembly", "WOULD-CREATE", d.designCode);
        else {
          await client.query(`UPDATE studio_base_designs SET assembly_config=$1, updated_at=NOW() WHERE id=$2`,
            [JSON.stringify(expected), designId]);
          rec("assembly", "CREATE", d.designCode);
        }
      } else if (!eq(cur, exp)) {
        conflict(`design ${d.designCode} assembly_config differs from manifest`);
      } else {
        rec("assembly", "VERIFY", d.designCode);
      }
    }

    // ======================= 4. REQUIREMENTS ===============================
    for (const r of manifest.requirements) {
      const methodId = methodIds.get(r.methodCode);
      const mat = await q1(`SELECT id FROM studio_materials WHERE material_code=$1`, [r.materialCode]);
      const unitId = await L.unit(r.unitCode);
      if (!methodId || !mat) {
        if (DRY_RUN) { rec("requirement", "WOULD-CREATE", `${r.methodCode}/${r.materialCode}`); continue; }
        throw new Error(`unresolved method/material for requirement ${r.methodCode}/${r.materialCode}`);
      }
      const existing = await q1(
        `SELECT * FROM studio_construction_materials WHERE construction_method_id=$1 AND material_id=$2`,
        [methodId, mat.id]);
      if (!existing) {
        if (DRY_RUN) { rec("requirement", "WOULD-CREATE", `${r.methodCode}/${r.materialCode}`); continue; }
        await client.query(
          `INSERT INTO studio_construction_materials (construction_method_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [methodId, mat.id, r.requiredQuantity, unitId, r.isOptional, r.positionOrder, r.selectionPolicy]);
        rec("requirement", "CREATE", `${r.methodCode}/${r.materialCode} [${r.selectionPolicy}]`);
      } else {
        const ok = num(existing.required_quantity) === r.requiredQuantity && existing.unit_id === unitId &&
          existing.is_optional === r.isOptional && (existing.position_order ?? 0) === r.positionOrder &&
          existing.selection_policy === r.selectionPolicy;
        if (!ok) conflict(`requirement ${r.methodCode}/${r.materialCode} differs from manifest`);
        else rec("requirement", "VERIFY", `${r.methodCode}/${r.materialCode} [${r.selectionPolicy}]`);
      }
    }

    // ======================= 5. PRICING ====================================
    for (const c of manifest.pricing.charges ?? []) {
      const behId = await L.chargeBeh(c.behaviorCode);
      const ex = await q1(`SELECT * FROM studio_pricing_charges WHERE charge_code=$1`, [c.chargeCode]);
      if (!ex) {
        if (DRY_RUN) rec("charge", "WOULD-CREATE", c.chargeCode);
        else {
          await client.query(
            `INSERT INTO studio_pricing_charges (charge_code, charge_name, description, behavior_id, charge_value, is_taxable, is_active)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [c.chargeCode, c.chargeName, c.description ?? null, behId, c.chargeValue, c.isTaxable, c.isActive]);
          rec("charge", "CREATE", c.chargeCode);
        }
      } else {
        const ok = ex.charge_name === c.chargeName && ex.behavior_id === behId && num(ex.charge_value) === c.chargeValue &&
          ex.is_taxable === c.isTaxable && ex.is_active === c.isActive;
        if (!ok) conflict(`pricing charge ${c.chargeCode} differs`);
        else rec("charge", "VERIFY", c.chargeCode);
      }
    }
    const chargeIds = new Map<string, string>();
    for (const c of manifest.pricing.charges ?? []) {
      const r = await q1(`SELECT id FROM studio_pricing_charges WHERE charge_code=$1`, [c.chargeCode]);
      if (r) chargeIds.set(c.chargeCode, r.id);
    }
    for (const r of manifest.pricing.rules ?? []) {
      const behId = await L.ruleBeh(r.behaviorCode);
      const scopeId = await L.scope(r.scopeType);
      const ex = await q1(`SELECT * FROM studio_pricing_rules WHERE rule_code=$1`, [r.ruleCode]);
      if (!ex) {
        if (DRY_RUN) rec("pricing-rule", "WOULD-CREATE", r.ruleCode);
        else {
          await client.query(
            `INSERT INTO studio_pricing_rules (rule_code, rule_name, description, behavior_id, scope_type_id, priority, is_active)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [r.ruleCode, r.ruleName, r.description ?? null, behId, scopeId, r.priority, r.isActive]);
          rec("pricing-rule", "CREATE", r.ruleCode);
        }
      } else {
        const ok = ex.rule_name === r.ruleName && ex.behavior_id === behId && ex.scope_type_id === scopeId &&
          ex.priority === r.priority && ex.is_active === r.isActive;
        if (!ok) conflict(`pricing rule ${r.ruleCode} differs`);
        else rec("pricing-rule", "VERIFY", r.ruleCode);
      }
    }
    const ruleIds = new Map<string, string>();
    for (const r of manifest.pricing.rules ?? []) {
      const row = await q1(`SELECT id FROM studio_pricing_rules WHERE rule_code=$1`, [r.ruleCode]);
      if (row) ruleIds.set(r.ruleCode, row.id);
    }
    for (const link of manifest.pricing.ruleCharges ?? []) {
      const rid = ruleIds.get(link.ruleCode), cid = chargeIds.get(link.chargeCode);
      if (!rid || !cid) { if (DRY_RUN) rec("rule-charge", "WOULD-CREATE", `${link.ruleCode}->${link.chargeCode}`); continue; }
      const ex = await q1(`SELECT id FROM studio_pricing_rule_charges WHERE pricing_rule_id=$1 AND charge_id=$2`, [rid, cid]);
      if (!ex) {
        if (DRY_RUN) rec("rule-charge", "WOULD-CREATE", `${link.ruleCode}->${link.chargeCode}`);
        else {
          await client.query(`INSERT INTO studio_pricing_rule_charges (pricing_rule_id, charge_id) VALUES ($1,$2)`, [rid, cid]);
          rec("rule-charge", "CREATE", `${link.ruleCode}->${link.chargeCode}`);
        }
      } else rec("rule-charge", "VERIFY", `${link.ruleCode}->${link.chargeCode}`);
    }
    for (const cond of manifest.pricing.ruleConditions ?? []) {
      const rid = ruleIds.get(cond.ruleCode);
      if (!rid) continue;
      const mat = cond.materialCode ? await q1(`SELECT id FROM studio_materials WHERE material_code=$1`, [cond.materialCode]) : null;
      const ex = await q1(
        `SELECT id FROM studio_pricing_rule_conditions WHERE pricing_rule_id=$1 AND condition_type=$2 AND material_id IS NOT DISTINCT FROM $3`,
        [rid, cond.conditionType, mat?.id ?? null]);
      if (!ex) {
        if (DRY_RUN) rec("rule-condition", "WOULD-CREATE", `${cond.ruleCode}/${cond.conditionType}`);
        else {
          await client.query(
            `INSERT INTO studio_pricing_rule_conditions (pricing_rule_id, material_id, condition_type, condition_value) VALUES ($1,$2,$3,$4)`,
            // condition_value is JSONB NOT NULL on prod (nullable on staging);
            // 'always' conditions ignore the value, so '{}' is a safe placeholder.
            [rid, mat?.id ?? null, cond.conditionType, JSON.stringify(cond.conditionValue ?? {})]);
          rec("rule-condition", "CREATE", `${cond.ruleCode}/${cond.conditionType}`);
        }
      } else rec("rule-condition", "VERIFY", `${cond.ruleCode}/${cond.conditionType}`);
    }

    // ======================= 6. COMPATIBILITY ===============================
    for (const r of manifest.compatibility ?? []) {
      const behId = await L.compatBeh(r.behaviorCode);
      const ex = await q1(`SELECT * FROM studio_compatibility_rules WHERE rule_code=$1`, [r.ruleCode]);
      let ruleId: string | undefined;
      if (!ex) {
        if (DRY_RUN) rec("compat-rule", "WOULD-CREATE", r.ruleCode);
        else {
          const ins = await q1(
            `INSERT INTO studio_compatibility_rules (rule_code, rule_name, description, behavior_id, priority, is_active)
             VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
            [r.ruleCode, r.ruleName, r.description ?? null, behId, r.priority, r.isActive]);
          ruleId = ins.id;
          rec("compat-rule", "CREATE", r.ruleCode);
        }
      } else {
        const ok = ex.rule_name === r.ruleName && ex.behavior_id === behId && ex.priority === r.priority && ex.is_active === r.isActive;
        if (!ok) conflict(`compatibility rule ${r.ruleCode} differs`);
        else { ruleId = ex.id; rec("compat-rule", "VERIFY", r.ruleCode); }
      }
      if (!ruleId && !DRY_RUN) {
        const row = await q1(`SELECT id FROM studio_compatibility_rules WHERE rule_code=$1`, [r.ruleCode]);
        ruleId = row?.id;
      }
      for (const mc of r.materialCodes ?? []) {
        const mat = await q1(`SELECT id FROM studio_materials WHERE material_code=$1`, [mc]);
        if (!mat) {
          if (DRY_RUN) { rec("compat-material", "WOULD-CREATE", `${r.ruleCode}/${mc}`); continue; }
          conflict(`compat rule ${r.ruleCode}: material ${mc} not found`); continue;
        }
        if (!ruleId) { if (DRY_RUN) rec("compat-material", "WOULD-CREATE", `${r.ruleCode}/${mc}`); continue; }
        const exl = await q1(`SELECT id FROM studio_compatibility_rule_materials WHERE compatibility_rule_id=$1 AND material_id=$2`, [ruleId, mat.id]);
        if (!exl) {
          if (DRY_RUN) rec("compat-material", "WOULD-CREATE", `${r.ruleCode}/${mc}`);
          else {
            await client.query(`INSERT INTO studio_compatibility_rule_materials (compatibility_rule_id, material_id) VALUES ($1,$2)`, [ruleId, mat.id]);
            rec("compat-material", "CREATE", `${r.ruleCode}/${mc}`);
          }
        } else rec("compat-material", "VERIFY", `${r.ruleCode}/${mc}`);
      }
    }

    // ============================ COMMIT ===================================
    if (conflicts.length) {
      await client.query("ROLLBACK");
      console.log(`\nABORTED — ${conflicts.length} conflict(s):`);
      for (const c of conflicts) console.log("  ! " + c);
    } else if (DRY_RUN) {
      await client.query("ROLLBACK");
      console.log("\nDRY RUN complete — rolled back. Planned actions:");
      for (const r of report) console.log(`  ${r.action.padEnd(13)} ${r.section.padEnd(16)} ${r.key} ${r.detail}`);
    } else {
      await client.query("COMMIT");
      console.log("\nCOMMITTED.");
      const counts: Record<string, number> = {};
      for (const r of report) counts[r.action] = (counts[r.action] ?? 0) + 1;
      console.log("actions:", JSON.stringify(counts));
      for (const r of report.filter((x) => x.action === "CREATE")) console.log(`  + ${r.section}: ${r.key}`);
    }
  } catch (e: any) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("FATAL — rolled back:", e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

/**
 * Rebuilds assembly_config with runtime-resolved UUIDs.
 * Manifest nodes carry `bomComponent: {positionOrder}` + `variantSku`; we
 * re-inject variantId/materialId/bomComponentId/constructionMethodId and the
 * deterministic assembly id `asm-<designCode>`.
 */
function buildAssemblyConfig(
  d: any,
  methodId: string | undefined,
  compIdByKey: Map<string, string>,
  variantBySku: Map<string, any>,
  methodIds: Map<string, string>
): any {
  const cfg = JSON.parse(JSON.stringify(d.assemblyConfig));
  const asm = cfg.assemblyStructure;
  if (!asm) return cfg;
  asm.id = `asm-${d.designCode}`;
  if ("constructionMethodCode" in asm) {
    asm.constructionMethodId = methodIds.get(asm.constructionMethodCode) ?? asm.constructionMethodCode;
    delete asm.constructionMethodCode;
  } else if (methodId) {
    asm.constructionMethodId = methodId;
  }
  for (const n of asm.nodes ?? []) {
    // Node key shape is preserved from the manifest (which mirrors the stored
    // config exactly); we only fill in resolved UUIDs where keys exist.
    if (n.bomComponent) {
      const cid = compIdByKey.get(`${d.designCode}|${n.bomComponent.positionOrder}`);
      if (cid != null && "bomComponentId" in n) n.bomComponentId = cid;
      delete n.bomComponent;
    }
    if (n.variantSku && "variantId" in n) {
      const v = variantBySku.get(n.variantSku);
      if (v) { n.variantId = v.id; if ("materialId" in n) n.materialId = v.material_id; }
    }
  }
  return cfg;
}

main();
