/**
 * STAGING-ONLY, READ-ONLY exporter.
 * Reads the verified staging Studio configuration and writes a portable
 * manifest (natural keys only — no database UUIDs) to
 * server/scripts/studio-production-manifest.json.
 *
 * Usage: ENV_FILE=.env.staging npx tsx src/scripts/export-studio-manifest.ts
 */
import { config } from "dotenv";
import path from "path";
import fs from "fs";
import pg from "pg";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();
if (process.env.APP_ENV !== "staging") {
  console.error("REFUSING: manifest export is staging-only.");
  process.exit(1);
}

const OUT = path.resolve(process.cwd(), "..", "scripts", "studio-production-manifest.json");

const pool = new pg.Pool({
  connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
const q = async (sql: string, params: any[] = []) => (await pool.query(sql, params)).rows;

// Approved production design set: 10 finish-specific + 2 generic fallbacks.
const APPROVED_DESIGNS = [
  "MW-NOHANG-SILVER", "MW-NOHANG-GOLD", "MW-SINGLE-SILVER", "MW-SINGLE-GOLD",
  "MW-DOUBLE-SILVER", "MW-DOUBLE-GOLD",
  "EL-NOHANG-SILVER", "EL-NOHANG-GOLD", "EL-SINGLE-SILVER", "EL-SINGLE-GOLD",
  "MEMORY-WIRE-BRACELET-01", "ELASTIC-BRACELET-01",
];
const APPROVED_METHODS = ["MEMORY-WIRE-BRACELET", "ELASTIC-BRACELET"];
// STG-TEST-* records are intentionally excluded.

async function main() {
  // ---- lookup maps -------------------------------------------------------
  const unitById = new Map((await q(`SELECT id, unit_code FROM studio_measurement_units`)).map((r: any) => [r.id, r.unit_code]));
  const roleById = new Map((await q(`SELECT id, role_code FROM studio_component_roles`)).map((r: any) => [r.id, r.role_code]));
  const typeById = new Map((await q(`SELECT id, type_code FROM studio_material_types`)).map((r: any) => [r.id, r.type_code]));
  const methodById = new Map((await q(`SELECT id, method_code FROM studio_construction_methods`)).map((r: any) => [r.id, r.method_code]));

  // component id -> natural key (for bomComponentId rewrite)
  const compKeyById = new Map<string, string>();
  const compsRaw = await q(`
    SELECT c.id, c.position_order, c.required_quantity, c.is_primary_method,
           c.unit_id, c.variant_id, c.construction_method_id,
           d.design_code, v.variant_sku
    FROM studio_base_design_components c
    JOIN studio_base_designs d ON d.id = c.base_design_id
    JOIN studio_material_variants v ON v.id = c.variant_id`);
  for (const c of compsRaw) {
    compKeyById.set(c.id, `${c.design_code}|${c.position_order}`);
  }

  // ---- methods -----------------------------------------------------------
  const methodsRaw = await q(
    `SELECT * FROM studio_construction_methods WHERE method_code = ANY($1) ORDER BY method_code`,
    [APPROVED_METHODS]
  );
  if (methodsRaw.length !== APPROVED_METHODS.length) throw new Error(`expected ${APPROVED_METHODS.length} methods, got ${methodsRaw.length}`);
  const methods = methodsRaw.map((m: any) => ({
    methodCode: m.method_code,
    methodName: m.method_name,
    description: m.description,
    componentRoleCode: roleById.get(m.component_role_id),
    internalLabourCost: Number(m.internal_labour_cost),
    assemblyConfig: m.assembly_config ?? {},
    isActive: m.is_active,
  }));

  // ---- requirements ------------------------------------------------------
  const reqsRaw = await q(`
    SELECT cm.position_order, cm.required_quantity, cm.is_optional, cm.selection_policy,
           m.material_code, u.unit_code, me.method_code
    FROM studio_construction_materials cm
    JOIN studio_materials m ON m.id = cm.material_id
    JOIN studio_measurement_units u ON u.id = cm.unit_id
    JOIN studio_construction_methods me ON me.id = cm.construction_method_id
    WHERE me.method_code = ANY($1)
    ORDER BY me.method_code, cm.position_order`, [APPROVED_METHODS]);
  const requirements = reqsRaw.map((r: any) => ({
    methodCode: r.method_code,
    materialCode: r.material_code,
    requiredQuantity: Number(r.required_quantity),
    unitCode: r.unit_code,
    isOptional: r.is_optional,
    positionOrder: r.position_order,
    selectionPolicy: r.selection_policy,
  }));

  // ---- designs -----------------------------------------------------------
  const designsRaw = await q(
    `SELECT * FROM studio_base_designs WHERE design_code = ANY($1) ORDER BY design_code`,
    [APPROVED_DESIGNS]
  );
  if (designsRaw.length !== APPROVED_DESIGNS.length)
    throw new Error(`expected ${APPROVED_DESIGNS.length} designs, got ${designsRaw.length}: ${designsRaw.map((d: any) => d.design_code)}`);

  const sanitizeNode = (n: any, designCode: string): any => {
    const out: any = { ...n };
    // Strip staging UUIDs but PRESERVE key presence — nodes in the stored
    // configs inconsistently omit vs null these fields, and the provisioner
    // must reproduce the exact shape.
    if ("variantId" in out) out.variantId = null;
    if ("materialId" in out) out.materialId = null;
    if ("bomComponentId" in out) {
      if (n.bomComponentId != null) {
        const key = compKeyById.get(n.bomComponentId);
        if (!key) throw new Error(`design ${designCode}: node ${n.id} bomComponentId ${n.bomComponentId} not found`);
        const [dc, pos] = key.split("|");
        if (dc !== designCode) throw new Error(`design ${designCode}: node ${n.id} bomComponent belongs to ${dc}`);
        out.bomComponent = { positionOrder: Number(pos) };
      }
      out.bomComponentId = null;
    }
    return out;
  };

  // Primary construction method per design (from its primary BOM component).
  const methodCodeByDesign = new Map<string, string>();
  for (const c of compsRaw) {
    if (APPROVED_DESIGNS.includes(c.design_code) && c.is_primary_method) {
      methodCodeByDesign.set(c.design_code, methodById.get(c.construction_method_id));
    }
  }

  const designs = designsRaw.map((d: any) => {
    const cfg = d.assembly_config ?? null;
    let assemblyConfig = cfg;
    if (cfg?.assemblyStructure) {
      const asm = cfg.assemblyStructure;
      const nodes = (asm.nodes ?? []).map((n: any) => sanitizeNode(n, d.design_code));
      assemblyConfig = {
        ...cfg,
        assemblyStructure: {
          ...asm,
          id: `asm-${d.design_code}`,
          constructionMethodCode: methodById.get(asm.constructionMethodId) ?? (asm.constructionMethodId ?? null),
          nodes,
        },
      };
      delete assemblyConfig.assemblyStructure.constructionMethodId;
    }
    return {
      designCode: d.design_code,
      methodCode: methodCodeByDesign.get(d.design_code) ?? null,
      designName: d.design_name,
      description: d.description,
      additionalBaseCharge: d.additional_base_charge == null ? null : Number(d.additional_base_charge),
      basePriceOverride: d.base_price_override == null ? null : Number(d.base_price_override),
      isActive: d.is_active,
      assemblyConfig,
    };
  });

  // ---- components --------------------------------------------------------
  const components = compsRaw
    .filter((c: any) => APPROVED_DESIGNS.includes(c.design_code))
    .map((c: any) => ({
      designCode: c.design_code,
      methodCode: methodById.get(c.construction_method_id),
      variantSku: c.variant_sku,
      requiredQuantity: Number(c.required_quantity),
      unitCode: unitById.get(c.unit_id),
      isPrimaryMethod: c.is_primary_method,
      positionOrder: c.position_order,
    }));

  // ---- Jelly Beads -------------------------------------------------------
  const jellyMat = (await q(`SELECT * FROM studio_materials WHERE material_code='MAT-JELLY-01'`))[0];
  if (!jellyMat) throw new Error("MAT-JELLY-01 not found on staging");
  const jellyVars = await q(`
    SELECT v.variant_sku, v.variant_name, v.variant_attributes, v.selling_rate_modifier,
           v.is_active, v.low_stock_threshold, i.on_hand_quantity, i.unit_id
    FROM studio_material_variants v
    LEFT JOIN studio_variant_inventory i ON i.variant_id = v.id AND i.unit_id = $1
    WHERE v.material_id = $2 ORDER BY v.variant_sku`,
    [jellyMat.base_unit_id, jellyMat.id]);
  const jelly = {
    material: {
      materialCode: jellyMat.material_code,
      materialName: jellyMat.material_name,
      description: jellyMat.description,
      materialTypeCode: typeById.get(jellyMat.material_type_id),
      baseUnitCode: unitById.get(jellyMat.base_unit_id),
      baseSellingRate: Number(jellyMat.base_selling_rate),
      purchaseCost: jellyMat.purchase_cost == null ? null : Number(jellyMat.purchase_cost),
      isActive: jellyMat.is_active,
    },
    variants: jellyVars.map((v: any) => ({
      variantSku: v.variant_sku,
      variantName: v.variant_name,
      variantAttributes: v.variant_attributes,
      sellingRateModifier: Number(v.selling_rate_modifier),
      isActive: v.is_active,
      lowStockThreshold: v.low_stock_threshold == null ? null : Number(v.low_stock_threshold),
      openingStock: v.on_hand_quantity == null ? 80 : Number(v.on_hand_quantity),
      stockUnitCode: unitById.get(v.unit_id) ?? "piece",
    })),
  };

  // ---- pricing -----------------------------------------------------------
  const chargeBehById = new Map((await q(`SELECT id, behavior_code FROM pricing_charge_behaviors`)).map((b: any) => [b.id, b.behavior_code]));
  const ruleBehById = new Map((await q(`SELECT id, behavior_code FROM pricing_rule_behaviors`)).map((b: any) => [b.id, b.behavior_code]));
  const scopeById = new Map((await q(`SELECT id, scope_type FROM pricing_scope_types`)).map((b: any) => [b.id, b.scope_type]));
  const charges = (await q(`SELECT * FROM studio_pricing_charges WHERE charge_code NOT LIKE 'STG-TEST-%'`)).map((c: any) => ({
    chargeCode: c.charge_code, chargeName: c.charge_name, description: c.description,
    behaviorCode: chargeBehById.get(c.behavior_id), chargeValue: Number(c.charge_value), isTaxable: c.is_taxable, isActive: c.is_active,
  }));
  const rules = (await q(`SELECT * FROM studio_pricing_rules WHERE rule_code NOT LIKE 'STG-TEST-%'`)).map((r: any) => ({
    ruleCode: r.rule_code, ruleName: r.rule_name, description: r.description,
    behaviorCode: ruleBehById.get(r.behavior_id), scopeType: scopeById.get(r.scope_type_id), priority: r.priority, isActive: r.is_active,
  }));
  const ruleChargesRaw = await q(`
    SELECT rc.pricing_rule_id, rc.charge_id, ru.rule_code, ch.charge_code
    FROM studio_pricing_rule_charges rc
    JOIN studio_pricing_rules ru ON ru.id = rc.pricing_rule_id
    JOIN studio_pricing_charges ch ON ch.id = rc.charge_id
    WHERE ru.rule_code NOT LIKE 'STG-TEST-%' AND ch.charge_code NOT LIKE 'STG-TEST-%'`);
  const conditionsRaw = await q(`
    SELECT pc.condition_type, pc.condition_value, pc.material_id, m.material_code, ru.rule_code
    FROM studio_pricing_rule_conditions pc
    JOIN studio_pricing_rules ru ON ru.id = pc.pricing_rule_id
    LEFT JOIN studio_materials m ON m.id = pc.material_id
    WHERE ru.rule_code NOT LIKE 'STG-TEST-%'`);

  const pricing = {
    charges, rules,
    ruleCharges: ruleChargesRaw.map((r: any) => ({ ruleCode: r.rule_code, chargeCode: r.charge_code })),
    ruleConditions: conditionsRaw.map((r: any) => ({
      ruleCode: r.rule_code, conditionType: r.condition_type,
      conditionValue: r.condition_value, materialCode: r.material_code ?? null,
    })),
  };

  // ---- compatibility -----------------------------------------------------
  // Staging's compat links reference legacy TEST materials that are not part of
  // the production catalogue. The production port links the approved MAT-*
  // equivalents so the rules keep their intent:
  //   BEADS-CHARMS-OK (allow): all 15 customer-selectable decor materials.
  //   NO-ELASTIC-WIRE (deny):  the two BOM hardware materials.
  const compatBehById = new Map((await q(`SELECT id, behavior_code FROM compatibility_rule_behaviors`)).map((b: any) => [b.id, b.behavior_code]));
  const compatRulesRaw = await q(`SELECT * FROM studio_compatibility_rules WHERE rule_code NOT LIKE 'STG-TEST-%'`);
  const compat = compatRulesRaw.map((r: any) => ({
    ruleCode: r.rule_code,
    ruleName: r.rule_name,
    description: r.description,
    behaviorCode: compatBehById.get(r.behavior_id) ?? r.behavior_id,
    priority: r.priority,
    isActive: r.is_active,
  }));

  const decorCodes = requirements.filter((r: any) => r.isOptional).map((r: any) => r.materialCode);
  const uniqueDecor = [...new Set(decorCodes)];
  const compatMaterials: Record<string, string[]> = {
    "BEADS-CHARMS-OK": uniqueDecor,
    "NO-ELASTIC-WIRE": ["MAT-ELASTIC-THREAD-01", "MAT-MEMORY-WIRE-01"],
  };
  for (const c of compat) (c as any).materialCodes = compatMaterials[(c as any).ruleCode] ?? [];

  const manifest = {
    generatedAt: new Date().toISOString(),
    source: "staging",
    methods, requirements, designs, components, jelly, pricing,
    compatibility: compat,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2));
  console.log(`manifest written: ${OUT}`);
  console.log(`methods=${methods.length} reqs=${requirements.length} designs=${designs.length} components=${components.length} jellyVars=${jelly.variants.length} charges=${charges.length} rules=${rules.length} compat=${compat.length}`);
  await pool.end();
}

main().catch((e) => { console.error("FATAL", e); process.exit(1); });
