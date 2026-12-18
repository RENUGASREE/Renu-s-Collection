import { useEffect, useMemo, useState } from "react";
import { useSessionState } from "@/hooks/useSessionState";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import AdminNav from "@/components/AdminNav";
import StudioAdminNav from "@/components/StudioAdminNav";
import { useToast } from "@/hooks/use-toast";
import { formatApiErrorMessage } from "@/lib/queryClient";
import { adminStudioApi, type StudioCategory, type StudioLookups, type StudioMaterial } from "@/lib/studioApi";
import { Plus, Pencil, Loader2, IndianRupee, Link2, Filter, Trash2, ChevronDown } from "lucide-react";

const EMPTY_RULE = {
  ruleCode: "",
  ruleName: "",
  description: "",
  behaviorId: "",
  scopeTypeId: "",
  priority: 0,
  isActive: true,
};

const EMPTY_CHARGE = {
  chargeCode: "",
  chargeName: "",
  description: "",
  behaviorId: "",
  chargeValue: 0,
  isTaxable: false,
  isActive: true,
};

const EMPTY_CONDITION = {
  pricingRuleId: "",
  materialId: "",
  conditionType: "",
  conditionValue: "",
};

export default function AdminStudioPricing() {
  const { toast } = useToast();
  const [rules, setRules] = useState<any[]>([]);
  const [charges, setCharges] = useState<any[]>([]);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [categories, setCategories] = useState<StudioCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useSessionState<"rules" | "charges">("studio-pricing:tab", "rules");

  const [ruleDialog, setRuleDialog] = useSessionState("studio-pricing:ruleDialog", false);
  const [editingRule, setEditingRule] = useSessionState<any>("studio-pricing:editingRule", null);
  const [ruleForm, setRuleForm] = useSessionState<any>("studio-pricing:ruleForm", EMPTY_RULE);
  const [savingRule, setSavingRule] = useState(false);

  const [chargeDialog, setChargeDialog] = useSessionState("studio-pricing:chargeDialog", false);
  const [editingCharge, setEditingCharge] = useSessionState<any>("studio-pricing:editingCharge", null);
  const [chargeForm, setChargeForm] = useSessionState<any>("studio-pricing:chargeForm", EMPTY_CHARGE);
  const [savingCharge, setSavingCharge] = useState(false);

  const [linkDialog, setLinkDialog] = useSessionState("studio-pricing:linkDialog", false);
  const [linkForm, setLinkForm] = useSessionState("studio-pricing:linkForm", { pricingRuleId: "", chargeId: "" });
  const [savingLink, setSavingLink] = useState(false);

  const [condDialog, setCondDialog] = useSessionState("studio-pricing:condDialog", false);
  const [condForm, setCondForm] = useSessionState<any>("studio-pricing:condForm", EMPTY_CONDITION);
  const [savingCond, setSavingCond] = useState(false);

  // Expanded rule row in Advanced view — shows its conditions & charge links.
  const [openRuleId, setOpenRuleId] = useSessionState<string | null>("studio-pricing:openRuleId", null);

  // ---- Simplified "Making charge" view -------------------------------------
  // ruleId -> { conditions, linked charge records } so each charge card can
  // show which designs it applies to without extra clicks.
  const [ruleDetails, setRuleDetails] = useState<Record<string, { conditions: any[]; charges: any[] }>>({});
  const [mcDialog, setMcDialog] = useSessionState("studio-pricing:mcDialog", false);
  const [mcForm, setMcForm] = useSessionState("studio-pricing:mcForm", {
    chargeId: "", chargeName: "", chargeValue: 0, appliesTo: "all", isTaxable: false, isActive: true,
  });
  const [savingMc, setSavingMc] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const [r, c, l, mats, cats] = await Promise.all([
        adminStudioApi.listPricingRules(undefined, true),
        adminStudioApi.listPricingCharges(),
        adminStudioApi.getLookups(),
        adminStudioApi.listMaterials(),
        adminStudioApi.listCategories().catch(() => [] as StudioCategory[]),
      ]);
      const ruleList = Array.isArray(r) ? r : [];
      setRules(ruleList);
      setCharges(Array.isArray(c) ? c : []);
      setLookups(l);
      setMaterials(Array.isArray(mats) ? mats : []);
      setCategories(Array.isArray(cats) ? cats : []);
      const details: Record<string, { conditions: any[]; charges: any[] }> = {};
      for (const rule of ruleList) {
        details[rule.id] = {
          conditions: Array.isArray(rule.conditions) ? rule.conditions : [],
          charges: Array.isArray(rule.charges) ? rule.charges : [],
        };
      }
      setRuleDetails(details);
    } catch (err: any) {
      toast({ title: "Failed to load pricing", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nameOf = (list: any[], id: string, keys: string[]) => {
    const item = list.find((x) => x.id === id);
    if (!item) return "—";
    for (const k of keys) if (item[k]) return item[k];
    return id.slice(0, 8);
  };

  const saveRule = async () => {
    setSavingRule(true);
    try {
      const body = {
        ruleCode: ruleForm.ruleCode,
        ruleName: ruleForm.ruleName,
        description: ruleForm.description || null,
        behaviorId: ruleForm.behaviorId,
        scopeTypeId: ruleForm.scopeTypeId,
        priority: Number(ruleForm.priority) || 0,
        isActive: ruleForm.isActive,
      };
      if (editingRule) {
        await adminStudioApi.updatePricingRule(editingRule.id, body);
      } else {
        await adminStudioApi.createPricingRule(body);
      }
      toast({ title: editingRule ? "Rule updated" : "Rule created" });
      setRuleDialog(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingRule(false);
    }
  };

  const saveCharge = async () => {
    setSavingCharge(true);
    try {
      const body = {
        chargeCode: chargeForm.chargeCode,
        chargeName: chargeForm.chargeName,
        description: chargeForm.description || null,
        behaviorId: chargeForm.behaviorId,
        chargeValue: Number(chargeForm.chargeValue) || 0,
        isTaxable: chargeForm.isTaxable,
        isActive: chargeForm.isActive,
      };
      if (editingCharge) {
        await adminStudioApi.updatePricingCharge(editingCharge.id, body);
      } else {
        await adminStudioApi.createPricingCharge(body);
      }
      toast({ title: editingCharge ? "Charge updated" : "Charge created" });
      setChargeDialog(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingCharge(false);
    }
  };

  const saveLink = async () => {
    setSavingLink(true);
    try {
      await adminStudioApi.linkRuleCharge(linkForm);
      toast({ title: "Charge linked to rule" });
      setLinkDialog(false);
      setLinkForm({ pricingRuleId: "", chargeId: "" });
    } catch (err: any) {
      toast({ title: "Link failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingLink(false);
    }
  };

  const saveCondition = async () => {
    setSavingCond(true);
    try {
      let value: any = condForm.conditionValue;
      if (typeof value === "string" && value.trim() !== "") {
        try { value = JSON.parse(value); } catch { /* keep as string */ }
      } else if (value === "") {
        value = null;
      }
      await adminStudioApi.addRuleCondition({
        pricingRuleId: condForm.pricingRuleId,
        materialId: condForm.materialId || null,
        conditionType: condForm.conditionType,
        conditionValue: value,
      });
      toast({ title: "Condition added" });
      setCondDialog(false);
      setCondForm(EMPTY_CONDITION);
    } catch (err: any) {
      toast({ title: "Failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingCond(false);
    }
  };

  const deleteCharge = async (c: any) => {
    if (!window.confirm(`Delete charge "${c.chargeName}"? This also removes it from all pricing rules.`)) return;
    try {
      await adminStudioApi.deletePricingCharge(c.id);
      toast({ title: "Charge deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const deleteRule = async (r: any) => {
    if (!window.confirm(`Delete pricing rule "${r.ruleName}"? This removes the rule, its conditions and charge links permanently.`)) return;
    try {
      await adminStudioApi.deletePricingRule(r.id);
      toast({ title: "Rule deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const removeCondition = async (condId: string) => {
    try {
      await adminStudioApi.deletePricingRuleCondition(condId);
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const removeRuleCharge = async (ruleId: string, chargeId: string) => {
    try {
      await adminStudioApi.unlinkRuleCharge(ruleId, chargeId);
      load();
    } catch (err: any) {
      toast({ title: "Unlink failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const behaviorName = (id: string) => nameOf(lookups?.ruleBehaviors ?? [], id, ["behaviorName", "behaviorCode"]);
  const chargeBehaviorName = (id: string) => nameOf(lookups?.chargeBehaviors ?? [], id, ["behaviorName", "behaviorCode"]);
  const scopeName = (id: string) => nameOf(lookups?.scopeTypes ?? [], id, ["scopeName", "scopeType", "scopeCode"]);

  // ---- Making-charge helpers ------------------------------------------------
  // Supports both studio category/subcategory UUIDs AND legacy design-code
  // tokens (MW, EL, NOHANG, SINGLE, DOUBLE) so existing rules keep working
  // while newly added product categories are immediately selectable.
  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const APPLIES_OPTIONS = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [{ value: "all", label: "All designs" }];
    const roots = categories.filter((c) => !c.parentId);
    for (const root of roots) {
      opts.push({ value: `catid:${root.id}`, label: root.name });
      for (const sub of categories.filter((c) => c.parentId === root.id)) {
        opts.push({ value: `subid:${root.id}:${sub.id}`, label: `${root.name} · ${sub.name}` });
      }
    }
    const legacy = [
      { value: "cat-MW", label: "Code: MW (Memory Wire)" },
      { value: "cat-EL", label: "Code: EL (Elastic Thread)" },
      { value: "sub-MW-NOHANG", label: "Code: MW · No Hanging" },
      { value: "sub-MW-SINGLE", label: "Code: MW · Single Hanging" },
      { value: "sub-MW-DOUBLE", label: "Code: MW · Double Hanging" },
      { value: "sub-EL-NOHANG", label: "Code: EL · No Hanging" },
      { value: "sub-EL-SINGLE", label: "Code: EL · Single Hanging" },
    ];
    return [...opts, ...legacy];
  }, [categories]);

  const appliesToConditions = (appliesTo: string) => {
    if (appliesTo === "all") return [];
    if (appliesTo.startsWith("catid:")) {
      return [{ conditionType: "design_category", conditionValue: appliesTo.slice(6) }];
    }
    if (appliesTo.startsWith("subid:")) {
      const [, catId, subId] = appliesTo.split(":");
      return [
        { conditionType: "design_category", conditionValue: catId },
        { conditionType: "design_subcategory", conditionValue: subId },
      ];
    }
    if (appliesTo.startsWith("cat-")) return [{ conditionType: "design_category", conditionValue: appliesTo.slice(4) }];
    const [, cat, sub] = appliesTo.split("-"); // sub-MW-NOHANG -> cat=MW sub=NOHANG
    return [
      { conditionType: "design_category", conditionValue: cat },
      { conditionType: "design_subcategory", conditionValue: sub },
    ];
  };

  const condSig = (conds: any[]) =>
    conds
      .filter((c) => c.conditionType && c.conditionType !== "always")
      .map((c) => `${c.conditionType}:${typeof c.conditionValue === "string" ? c.conditionValue : JSON.stringify(c.conditionValue)}`)
      .sort()
      .join("|");

  const desiredSig = (appliesTo: string) =>
    appliesToConditions(appliesTo)
      .map((c) => `${c.conditionType}:${c.conditionValue}`)
      .sort()
      .join("|");

  // Rules linked to a charge, with their conditions.
  const rulesForCharge = (chargeId: string) =>
    rules.filter((r) => (ruleDetails[r.id]?.charges ?? []).some((l: any) => l.chargeId === chargeId));

  const appliesLabelForCharge = (chargeId: string) => {
    const linked = rulesForCharge(chargeId).filter((r) => r.isActive !== false);
    const sigs = linked.map((r) => condSig(ruleDetails[r.id]?.conditions ?? []));
    const uniq = [...new Set(sigs)];
    if (uniq.length === 0) return "All designs";
    if (uniq.length > 1) return `${uniq.length} different scopes`;
    const sig = uniq[0];
    if (!sig) return "All designs";
    const parts = sig.split("|");
    const cat = parts.find((p) => p.startsWith("design_category:"))?.split(":")[1];
    const sub = parts.find((p) => p.startsWith("design_subcategory:"))?.split(":")[1];
    const catLabel =
      (cat && categoryById.get(cat)?.name) ||
      (cat === "MW" ? "Memory Wire" : cat === "EL" ? "Elastic Thread" : cat);
    const subLabel =
      (sub && categoryById.get(sub)?.name) ||
      (sub ? ({ NOHANG: "No Hanging", SINGLE: "Single Hanging", DOUBLE: "Double Hanging" } as any)[sub] ?? sub : null);
    if (cat && sub) return `${catLabel} · ${subLabel}`;
    if (cat) return catLabel ?? "Category rule";
    if (sub) return `Subcategory: ${subLabel ?? sub}`;
    return parts.join(", ");
  };

  const appliesValueForCharge = (chargeId: string) => {
    const linked = rulesForCharge(chargeId).filter((r) => r.isActive !== false);
    const sigs = [...new Set(linked.map((r) => condSig(ruleDetails[r.id]?.conditions ?? [])))];
    if (sigs.length !== 1) return "all";
    const sig = sigs[0];
    if (!sig) return "all";
    const cat = sig.split("|").find((p) => p.startsWith("design_category:"))?.split(":")[1];
    const sub = sig.split("|").find((p) => p.startsWith("design_subcategory:"))?.split(":")[1];
    if (cat && sub && categoryById.has(sub)) return `subid:${cat}:${sub}`;
    if (cat && categoryById.has(cat)) return `catid:${cat}`;
    if (cat && sub) return `sub-${cat}-${sub}`;
    if (cat) return `cat-${cat}`;
    return "all";
  };

  const openMcDialog = (charge?: any) => {
    if (charge) {
      setMcForm({
        chargeId: charge.id,
        chargeName: charge.chargeName ?? "",
        chargeValue: Number(charge.chargeValue) || 0,
        appliesTo: appliesValueForCharge(charge.id),
        isTaxable: charge.isTaxable ?? false,
        isActive: charge.isActive ?? true,
      });
    } else {
      setMcForm({ chargeId: "", chargeName: "", chargeValue: 0, appliesTo: "all", isTaxable: false, isActive: true });
    }
    setMcDialog(true);
  };

  const saveMakingCharge = async () => {
    setSavingMc(true);
    try {
      const existing = mcForm.chargeId ? charges.find((c) => c.id === mcForm.chargeId) : null;
      let chargeId = mcForm.chargeId;
      if (existing) {
        await adminStudioApi.updatePricingCharge(existing.id, {
          chargeCode: existing.chargeCode,
          chargeName: mcForm.chargeName,
          description: existing.description ?? null,
          behaviorId: existing.behaviorId,
          chargeValue: Number(mcForm.chargeValue) || 0,
          isTaxable: mcForm.isTaxable,
          isActive: mcForm.isActive,
        });
      } else {
        const fixedBehavior = (lookups?.chargeBehaviors ?? []).find((b: any) => b.behaviorCode === "fixed");
        const code = `MK-${Date.now().toString(36).toUpperCase()}`;
        const created = await adminStudioApi.createPricingCharge({
          chargeCode: code,
          chargeName: mcForm.chargeName,
          description: null,
          behaviorId: fixedBehavior?.id,
          chargeValue: Number(mcForm.chargeValue) || 0,
          isTaxable: mcForm.isTaxable,
          isActive: mcForm.isActive,
        });
        chargeId = created?.id;
      }
      if (!chargeId) throw new Error("Charge could not be created");

      // Reconcile applies-to: deactivate linked rules whose conditions differ,
      // then create a fresh rule+conditions+link when nothing matches.
      const desired = desiredSig(mcForm.appliesTo);
      const linkedRules = rulesForCharge(chargeId);
      const matching = linkedRules.find((r) => r.isActive !== false && condSig(ruleDetails[r.id]?.conditions ?? []) === desired);
      for (const r of linkedRules) {
        if (r.id !== matching?.id && r.isActive !== false) {
          await adminStudioApi.updatePricingRule(r.id, {
            ruleCode: r.ruleCode, ruleName: r.ruleName, description: r.description ?? null,
            behaviorId: r.behaviorId, scopeTypeId: r.scopeTypeId,
            priority: r.priority ?? 0, isActive: false,
          });
        }
      }
      if (!matching) {
        const addCharge = (lookups?.ruleBehaviors ?? []).find((b: any) => b.behaviorCode === "add_charge");
        const globalScope = (lookups?.scopeTypes ?? []).find((s: any) => s.scopeType === "global");
        const rule = await adminStudioApi.createPricingRule({
          ruleCode: `MK-${mcForm.chargeName.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 24)}-${Date.now().toString(36).toUpperCase()}`,
          ruleName: `${mcForm.chargeName} — applies-to rule`,
          description: null,
          behaviorId: addCharge?.id,
          scopeTypeId: globalScope?.id,
          priority: 10,
          isActive: true,
        });
        const ruleId = rule?.id;
        if (!ruleId) throw new Error("Rule could not be created");
        await adminStudioApi.linkRuleCharge({ pricingRuleId: ruleId, chargeId });
        for (const cond of appliesToConditions(mcForm.appliesTo)) {
          await adminStudioApi.addRuleCondition({
            pricingRuleId: ruleId,
            conditionType: cond.conditionType,
            conditionValue: cond.conditionValue,
          });
        }
      }
      toast({ title: "Making charge saved" });
      setMcDialog(false);
      await load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingMc(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Pricing Rules | Studio Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 mb-6">
          <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Pricing Rules & Charges</h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
            Making charges and pricing rules applied during server-side price calculation.
          </p>
        </div>

        {/* Making charges — the simple, everyday view */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-serif text-lg text-[#3E2F2A] dark:text-foreground">Making charges</h2>
              <p className="text-xs text-[#756861] dark:text-muted-foreground">
                Flat fees added to every matching design — limit one to a bracelet category or style if needed.
              </p>
            </div>
            <Button size="sm" onClick={() => openMcDialog()} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              <Plus className="w-3.5 h-3.5 mr-1" /> New making charge
            </Button>
          </div>
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>
          ) : charges.length === 0 ? (
            <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No making charges yet — create one to start charging for craftsmanship.</CardContent></Card>
          ) : (
            <div className="space-y-2">
              {charges.map((c) => (
                <Card key={c.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-[#3E2F2A] dark:text-foreground">{c.chargeName}</span>
                        <Badge variant="secondary" className="text-[10px] bg-[#B66F72]/10 text-[#B66F72] border-0">
                          ₹{Number(c.chargeValue).toLocaleString("en-IN")}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">
                          {appliesLabelForCharge(c.id)}
                        </Badge>
                        {c.isTaxable && <Badge className="text-[10px] bg-[#B66F72]/10 text-[#B66F72] border-0">Taxable</Badge>}
                        {!c.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                      </div>
                      <p className="text-xs text-[#756861] mt-0.5">
                        {chargeBehaviorName(c.behaviorId)}{c.description ? ` · ${c.description}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Switch
                        checked={c.isActive}
                        onCheckedChange={async (v) => {
                          try {
                            await adminStudioApi.updatePricingCharge(c.id, {
                              chargeCode: c.chargeCode, chargeName: c.chargeName, description: c.description ?? null,
                              behaviorId: c.behaviorId, chargeValue: c.chargeValue, isTaxable: c.isTaxable ?? false, isActive: v,
                            });
                            load();
                          } catch (err: any) {
                            toast({ title: "Update failed", description: formatApiErrorMessage(err), variant: "destructive" });
                          }
                        }}
                      />
                      <Button variant="outline" size="sm" onClick={() => openMcDialog(c)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" title="Delete charge" onClick={() => deleteCharge(c)}>
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <details className="mb-4 rounded-lg border border-[#E6D8D0] dark:border-border bg-white/60 dark:bg-card/40">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-[#756861] dark:text-muted-foreground select-none">
            Advanced — raw pricing rules, conditions and charge links
          </summary>
          <div className="px-4 pb-4">
        <div className="flex gap-2 mb-4">
          <Button variant={tab === "rules" ? "default" : "outline"} size="sm" onClick={() => setTab("rules")} className={tab === "rules" ? "bg-[#B66F72] hover:bg-[#A05A5D] text-white" : ""}>
            Pricing Rules ({rules.length})
          </Button>
          <Button variant={tab === "charges" ? "default" : "outline"} size="sm" onClick={() => setTab("charges")} className={tab === "charges" ? "bg-[#B66F72] hover:bg-[#A05A5D] text-white" : ""}>
            Charges ({charges.length})
          </Button>
          <div className="flex-1" />
          {tab === "rules" ? (
            <>
              <Button variant="outline" size="sm" onClick={() => { setLinkForm({ pricingRuleId: "", chargeId: "" }); setLinkDialog(true); }} disabled={rules.length === 0 || charges.length === 0}>
                <Link2 className="w-3.5 h-3.5 mr-1" /> Link charge
              </Button>
              <Button variant="outline" size="sm" onClick={() => { setCondForm(EMPTY_CONDITION); setCondDialog(true); }} disabled={rules.length === 0}>
                <Filter className="w-3.5 h-3.5 mr-1" /> Add condition
              </Button>
              <Button size="sm" onClick={() => { setEditingRule(null); setRuleForm(EMPTY_RULE); setRuleDialog(true); }} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
                <Plus className="w-3.5 h-3.5 mr-1" /> New rule
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => { setEditingCharge(null); setChargeForm(EMPTY_CHARGE); setChargeDialog(true); }} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              <Plus className="w-3.5 h-3.5 mr-1" /> New charge
            </Button>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>
        ) : tab === "rules" ? (
          rules.length === 0 ? (
            <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No pricing rules yet.</CardContent></Card>
          ) : (
            <div className="space-y-2">
              {rules.map((r) => {
                const det = ruleDetails[r.id] ?? { conditions: [], charges: [] };
                const isOpen = openRuleId === r.id;
                return (
                <Card key={r.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => setOpenRuleId(isOpen ? null : r.id)}
                        title="Show conditions and linked charges"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-[#3E2F2A] dark:text-foreground">{r.ruleName}</span>
                          <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{r.ruleCode}</Badge>
                          {!r.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                        </div>
                        <p className="text-xs text-[#756861] mt-0.5">
                          {behaviorName(r.behaviorId)} · {scopeName(r.scopeTypeId)} · priority {r.priority ?? 0}
                          {r.description ? ` · ${r.description}` : ""}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          title={isOpen ? "Hide details" : "Conditions & linked charges"}
                          onClick={() => setOpenRuleId(isOpen ? null : r.id)}
                        >
                          <ChevronDown className={`w-4 h-4 text-[#756861] transition-transform ${isOpen ? "rotate-180" : ""}`} />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => { setEditingRule(r); setRuleForm({ ruleCode: r.ruleCode, ruleName: r.ruleName, description: r.description ?? "", behaviorId: r.behaviorId, scopeTypeId: r.scopeTypeId, priority: r.priority ?? 0, isActive: r.isActive }); setRuleDialog(true); }}>
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button variant="ghost" size="sm" title="Delete rule" onClick={() => deleteRule(r)}>
                          <Trash2 className="w-3.5 h-3.5 text-red-500" />
                        </Button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="mt-3 pt-3 border-t border-[#F1E6DF] dark:border-border space-y-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#756861] mb-1.5">Conditions</p>
                          {det.conditions.length === 0 ? (
                            <p className="text-xs text-[#756861]">No conditions — applies everywhere.</p>
                          ) : (
                            <div className="space-y-1">
                              {det.conditions.map((cond: any) => (
                                <div key={cond.id} className="flex items-center justify-between rounded-lg border border-[#F1E6DF] dark:border-border px-3 py-1.5">
                                  <span className="text-xs text-[#3E2F2A] dark:text-foreground">
                                    {cond.conditionType}
                                    {cond.conditionValue != null && ` = ${typeof cond.conditionValue === "string" ? cond.conditionValue : JSON.stringify(cond.conditionValue)}`}
                                    {cond.materialId && ` · ${nameOf(materials, cond.materialId, ["materialName", "materialCode"])}`}
                                  </span>
                                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" title="Remove condition" onClick={() => removeCondition(cond.id)}>
                                    <Trash2 className="w-3 h-3 text-red-500" />
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#756861] mb-1.5">Linked charges</p>
                          {det.charges.length === 0 ? (
                            <p className="text-xs text-[#756861]">No charges linked.</p>
                          ) : (
                            <div className="space-y-1">
                              {det.charges.map((link: any) => (
                                <div key={link.id ?? link.chargeId} className="flex items-center justify-between rounded-lg border border-[#F1E6DF] dark:border-border px-3 py-1.5">
                                  <span className="text-xs text-[#3E2F2A] dark:text-foreground">
                                    {link.charge?.chargeName ?? nameOf(charges, link.chargeId, ["chargeName", "chargeCode"])}
                                    {link.charge?.chargeValue != null && ` · ₹${Number(link.charge.chargeValue).toLocaleString("en-IN")}`}
                                  </span>
                                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" title="Unlink charge" onClick={() => removeRuleCharge(r.id, link.chargeId)}>
                                    <Trash2 className="w-3 h-3 text-red-500" />
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
                );
              })}
            </div>
          )
        ) : charges.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No pricing charges yet.</CardContent></Card>
        ) : (
          <div className="space-y-2">
            {charges.map((c) => (
              <Card key={c.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-[#3E2F2A] dark:text-foreground">{c.chargeName}</span>
                      <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{c.chargeCode}</Badge>
                      {c.isTaxable && <Badge className="text-[10px] bg-[#B66F72]/10 text-[#B66F72] border-0">Taxable</Badge>}
                      {!c.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                    </div>
                    <p className="text-xs text-[#756861] mt-0.5">
                      {chargeBehaviorName(c.behaviorId)} · ₹{Number(c.chargeValue).toLocaleString("en-IN")}
                      {c.description ? ` · ${c.description}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => { setEditingCharge(c); setChargeForm({ chargeCode: c.chargeCode, chargeName: c.chargeName, description: c.description ?? "", behaviorId: c.behaviorId, chargeValue: c.chargeValue, isTaxable: c.isTaxable ?? false, isActive: c.isActive }); setChargeDialog(true); }}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" title="Delete charge" onClick={() => deleteCharge(c)}>
                      <Trash2 className="w-3.5 h-3.5 text-red-500" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
              ))}
            </div>
          )
        }
          </div>
        </details>
      </div>

      {/* Making-charge dialog */}
      <Dialog open={mcDialog} onOpenChange={setMcDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{mcForm.chargeId ? "Edit making charge" : "New making charge"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Charge name *</Label><Input value={mcForm.chargeName} onChange={(e) => setMcForm({ ...mcForm, chargeName: e.target.value })} placeholder="e.g. Bracelet Making Charge" /></div>
              <div><Label>Amount (₹) *</Label><Input type="number" value={mcForm.chargeValue} onChange={(e) => setMcForm({ ...mcForm, chargeValue: Number(e.target.value) || 0 })} /></div>
            </div>
            <div>
              <Label>Applies to</Label>
              <Select value={mcForm.appliesTo} onValueChange={(v) => setMcForm({ ...mcForm, appliesTo: v })}>
                <SelectTrigger><SelectValue placeholder="Select scope" /></SelectTrigger>
                <SelectContent>
                  {APPLIES_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-[#756861] mt-1">Category/style filters use the design code (MW/EL family, NOHANG/SINGLE/DOUBLE style).</p>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2"><Switch checked={mcForm.isTaxable} onCheckedChange={(v) => setMcForm({ ...mcForm, isTaxable: v })} /><Label>Taxable</Label></div>
              <div className="flex items-center gap-2"><Switch checked={mcForm.isActive} onCheckedChange={(v) => setMcForm({ ...mcForm, isActive: v })} /><Label>Active</Label></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMcDialog(false)}>Cancel</Button>
            <Button onClick={saveMakingCharge} disabled={savingMc || !mcForm.chargeName} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingMc && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {mcForm.chargeId ? "Save changes" : "Create charge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rule dialog */}
      <Dialog open={ruleDialog} onOpenChange={setRuleDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingRule ? "Edit Pricing Rule" : "New Pricing Rule"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Rule code *</Label><Input value={ruleForm.ruleCode} onChange={(e) => setRuleForm({ ...ruleForm, ruleCode: e.target.value })} /></div>
              <div><Label>Rule name *</Label><Input value={ruleForm.ruleName} onChange={(e) => setRuleForm({ ...ruleForm, ruleName: e.target.value })} /></div>
            </div>
            <div>
              <Label>Behavior *</Label>
              <Select value={ruleForm.behaviorId} onValueChange={(v) => setRuleForm({ ...ruleForm, behaviorId: v })}>
                <SelectTrigger><SelectValue placeholder="Select behavior" /></SelectTrigger>
                <SelectContent>
                  {(lookups?.ruleBehaviors ?? []).map((b: any) => (
                    <SelectItem key={b.id} value={b.id}>{b.behaviorName || b.behaviorCode}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Scope *</Label>
                <Select value={ruleForm.scopeTypeId} onValueChange={(v) => setRuleForm({ ...ruleForm, scopeTypeId: v })}>
                  <SelectTrigger><SelectValue placeholder="Select scope" /></SelectTrigger>
                  <SelectContent>
                    {(lookups?.scopeTypes ?? []).map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>{s.scopeName || s.scopeType || s.scopeCode}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Priority</Label><Input type="number" value={ruleForm.priority} onChange={(e) => setRuleForm({ ...ruleForm, priority: e.target.value })} /></div>
            </div>
            <div><Label>Description</Label><Textarea value={ruleForm.description} onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })} rows={2} /></div>
            <div className="flex items-center gap-2"><Switch checked={ruleForm.isActive} onCheckedChange={(v) => setRuleForm({ ...ruleForm, isActive: v })} /><Label>Active</Label></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRuleDialog(false)}>Cancel</Button>
            <Button onClick={saveRule} disabled={savingRule || !ruleForm.ruleCode || !ruleForm.ruleName || !ruleForm.behaviorId || !ruleForm.scopeTypeId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingRule && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingRule ? "Save changes" : "Create rule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Charge dialog */}
      <Dialog open={chargeDialog} onOpenChange={setChargeDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingCharge ? "Edit Charge" : "New Charge"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Charge code *</Label><Input value={chargeForm.chargeCode} onChange={(e) => setChargeForm({ ...chargeForm, chargeCode: e.target.value })} /></div>
              <div><Label>Charge name *</Label><Input value={chargeForm.chargeName} onChange={(e) => setChargeForm({ ...chargeForm, chargeName: e.target.value })} /></div>
            </div>
            <div>
              <Label>Behavior *</Label>
              <Select value={chargeForm.behaviorId} onValueChange={(v) => setChargeForm({ ...chargeForm, behaviorId: v })}>
                <SelectTrigger><SelectValue placeholder="Select behavior" /></SelectTrigger>
                <SelectContent>
                  {(lookups?.chargeBehaviors ?? []).map((b: any) => (
                    <SelectItem key={b.id} value={b.id}>{b.behaviorName || b.behaviorCode}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Charge value (₹) *</Label><Input type="number" value={chargeForm.chargeValue} onChange={(e) => setChargeForm({ ...chargeForm, chargeValue: e.target.value })} /></div>
              <div className="flex items-end pb-2"><div className="flex items-center gap-2"><Switch checked={chargeForm.isTaxable} onCheckedChange={(v) => setChargeForm({ ...chargeForm, isTaxable: v })} /><Label>Taxable</Label></div></div>
            </div>
            <div><Label>Description</Label><Textarea value={chargeForm.description} onChange={(e) => setChargeForm({ ...chargeForm, description: e.target.value })} rows={2} /></div>
            <div className="flex items-center gap-2"><Switch checked={chargeForm.isActive} onCheckedChange={(v) => setChargeForm({ ...chargeForm, isActive: v })} /><Label>Active</Label></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setChargeDialog(false)}>Cancel</Button>
            <Button onClick={saveCharge} disabled={savingCharge || !chargeForm.chargeCode || !chargeForm.chargeName || !chargeForm.behaviorId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingCharge && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingCharge ? "Save changes" : "Create charge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link dialog */}
      <Dialog open={linkDialog} onOpenChange={setLinkDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Link charge to rule</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Pricing rule *</Label>
              <Select value={linkForm.pricingRuleId} onValueChange={(v) => setLinkForm({ ...linkForm, pricingRuleId: v })}>
                <SelectTrigger><SelectValue placeholder="Select rule" /></SelectTrigger>
                <SelectContent>
                  {rules.map((r) => <SelectItem key={r.id} value={r.id}>{r.ruleName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Charge *</Label>
              <Select value={linkForm.chargeId} onValueChange={(v) => setLinkForm({ ...linkForm, chargeId: v })}>
                <SelectTrigger><SelectValue placeholder="Select charge" /></SelectTrigger>
                <SelectContent>
                  {charges.map((c) => <SelectItem key={c.id} value={c.id}>{c.chargeName} (₹{Number(c.chargeValue).toLocaleString("en-IN")})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkDialog(false)}>Cancel</Button>
            <Button onClick={saveLink} disabled={savingLink || !linkForm.pricingRuleId || !linkForm.chargeId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingLink && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Condition dialog */}
      <Dialog open={condDialog} onOpenChange={setCondDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add rule condition</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Pricing rule *</Label>
              <Select value={condForm.pricingRuleId} onValueChange={(v) => setCondForm({ ...condForm, pricingRuleId: v })}>
                <SelectTrigger><SelectValue placeholder="Select rule" /></SelectTrigger>
                <SelectContent>
                  {rules.map((r) => <SelectItem key={r.id} value={r.id}>{r.ruleName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Material (optional)</Label>
              <Select value={condForm.materialId} onValueChange={(v) => setCondForm({ ...condForm, materialId: v })}>
                <SelectTrigger><SelectValue placeholder="Any material" /></SelectTrigger>
                <SelectContent>
                  {materials.map((m) => <SelectItem key={m.id} value={m.id}>{m.materialName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Condition type *</Label>
              <Select value={condForm.conditionType} onValueChange={(v) => setCondForm({ ...condForm, conditionType: v })}>
                <SelectTrigger><SelectValue placeholder="Select condition type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="always">Always applies</SelectItem>
                  <SelectItem value="material">Material selected</SelectItem>
                  <SelectItem value="min_quantity">Minimum quantity</SelectItem>
                  <SelectItem value="variant_attribute">Variant attribute match</SelectItem>
                  <SelectItem value="design_category">Design category (e.g. MW, EL)</SelectItem>
                  <SelectItem value="design_subcategory">Design subcategory (e.g. NOHANG, SINGLE, DOUBLE)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Condition value{condForm.conditionType === "design_category" || condForm.conditionType === "design_subcategory" ? ` (${condForm.conditionType === "design_category" ? "category code" : "subcategory code"})` : condForm.conditionType ? " (JSON, optional)" : ""}</Label>
              <Input
                value={condForm.conditionValue}
                onChange={(e) => setCondForm({ ...condForm, conditionValue: e.target.value })}
                placeholder={
                  condForm.conditionType === "design_category" ? '"MW" or "EL"'
                  : condForm.conditionType === "design_subcategory" ? '"NOHANG", "SINGLE" or "DOUBLE"'
                  : condForm.conditionType === "min_quantity" ? '{"min": 2}'
                  : condForm.conditionType === "variant_attribute" ? '{"key":"color","value":"Gold"}'
                  : '{"type":"gold"}'
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCondDialog(false)}>Cancel</Button>
            <Button onClick={saveCondition} disabled={savingCond || !condForm.pricingRuleId || !condForm.conditionType} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingCond && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Add condition
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
